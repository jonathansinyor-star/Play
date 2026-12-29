"""Makes public/map/israel.pmtiles: the street map of the photo game.

The data is OpenStreetMap's, taken from the Overture Maps release on Amazon's open data store.
Usage: python map_tiles.py CACHE_FOLDER [en]   (needs the Python packages pyarrow, shapely and tippecanoe)
With "en" the names are in English and the file is english/map/israel.pmtiles, for the English games.

Ubuntu's own tippecanoe 2.49 drops nearly every feature that has a minzoom, so use the one from pip.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
from shapely import STRtree, union_all, wkb
from shapely.geometry import Point, box, mapping

RELEASE = 'overturemaps-us-west-2/release/2026-12-16.0/'
BOUNDS = (34.0, 29.3, 36.0, 33.6)
ENGLISH = sys.argv[2:] == ['en']
OUT = Path(__file__).parent.parent / ('english/map' if ENGLISH else 'public/map') / 'israel.pmtiles'
CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
field = pc.field
store = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY'))


def rows(path, columns, extra=None):
    west, south, east, north = BOUNDS
    keep = (
        (field('bbox', 'xmin') < east)
        & (field('bbox', 'xmax') > west)
        & (field('bbox', 'ymin') < north)
        & (field('bbox', 'ymax') > south)
    )
    if extra is not None:
        keep &= extra
    data = ds.dataset(RELEASE + path, filesystem=store, format='parquet')
    for batch in data.scanner(columns=[*columns, 'geometry'], filter=keep).to_batches():
        for row in batch.to_pylist():
            row['geometry'] = wkb.loads(row['geometry'])
            yield row


def shown(names):
    """The name in the language of the map, or the local one when it is already in that language."""
    if not names:
        return None
    name = dict(names['common'] or []).get('en' if ENGLISH else 'he') or names['primary']
    name = re.split(r'\s*[|/]\s*', name or '')[0].strip()
    return name if re.match(r'^[A-Za-z]' if ENGLISH else r'^[א-ת]', name) else None


layers = {}


def add(layer, geometry, minzoom, **properties):
    if layer not in layers:
        layers[layer] = (CACHE / f'{layer}.geojsonl').open('w')
    feature = {
        'type': 'Feature',
        'tippecanoe': {'minzoom': minzoom},
        'properties': {k: v for k, v in properties.items() if v is not None},
        'geometry': mapping(geometry),
    }
    layers[layer].write(json.dumps(feature, ensure_ascii=False) + '\n')


# Small streets are kept only where the game takes place, to keep the file small.
home = [
    r['geometry']
    for r in rows('theme=divisions/type=division_area/', ['subtype', 'country'], field('subtype') == 'country')
    if r['country'] in ('IL', 'PS')
]
near = union_all(home).simplify(0.002).buffer(0.01)
near_index = STRtree(list(near.geoms) if hasattr(near, 'geoms') else [near])

ROADS = {'motorway': 6, 'trunk': 7, 'primary': 8, 'secondary': 9, 'tertiary': 10}
STREETS = ['residential', 'unclassified', 'living_street', 'pedestrian']
wanted = (field('subtype') == 'road') & field('class').isin([*ROADS, *STREETS])
for r in rows('theme=transportation/type=segment/', ['names', 'class', 'subtype'], wanted):
    local = len(near_index.query(r['geometry'], predicate='intersects')) > 0
    zoom = ROADS.get(r['class'], 12)
    if local or zoom <= 8:
        add('road', r['geometry'], zoom, kind=r['class'] if zoom < 12 else 'street',
            name=shown(r['names']) if zoom >= 9 else None)

for r in rows('theme=base/type=water/', ['names', 'class', 'subtype']):
    shape, kind = r['geometry'], r['subtype']
    if shape.geom_type.endswith('Polygon'):
        if kind == 'human_made' and r['class'] != 'salt_pond':
            continue
        size = shape.area
        if kind == 'ocean':
            shape = shape.intersection(box(33.5, 28.9, 36.5, 34))
        add('water', shape, 5 if size > 1e-3 else 9 if size > 1e-5 else 12, name=shown(r['names']))
    elif kind == 'river':
        add('river', shape, 9)

GREEN = {'park', 'protected'}
for r in rows('theme=base/type=land_use/', ['class', 'subtype'], field('subtype').isin([*GREEN, 'residential'])):
    if r['geometry'].geom_type.endswith('Polygon') and r['class'] != 'dog_park':
        size = r['geometry'].area
        kind = 'green' if r['subtype'] in GREEN else 'built'
        add('ground', r['geometry'], 7 if size > 3e-4 else 9 if size > 2e-5 else 12, kind=kind)
for r in rows('theme=base/type=land_cover/', ['subtype'], field('subtype') == 'forest'):
    if r['geometry'].area > 2e-6:
        add('ground', r['geometry'], 8 if r['geometry'].area > 5e-5 else 10, kind='green')

for r in rows('theme=divisions/type=division_boundary/', ['subtype', 'class'], field('subtype') == 'country'):
    if r['class'] == 'land':
        add('border', r['geometry'], 4)

RANK = {'city': 0, 'town': 1, 'village': 3, 'hamlet': 4}
places = []
for r in rows('theme=divisions/type=division/', ['names', 'subtype', 'class', 'population']):
    name = shown(r['names'])
    if not name or r['subtype'] not in ('locality', 'macrohood', 'neighborhood'):
        continue
    people = r['population'] or 0
    rank = RANK.get(r['class'], 5) if r['subtype'] == 'locality' else 6
    if rank == 1:
        rank = 0 if people > 150_000 else 1 if people > 40_000 else 2
    places.append((rank, -people, name, r['geometry']))
taken = []
for rank, people, name, at in sorted(places, key=lambda p: p[:3]):
    plain = re.sub(r'[^א-תa-z]', '', name.lower())
    if any(plain == other and at.distance(spot) < 0.06 for other, spot in taken):
        continue
    taken.append((plain, at))
    add('town', Point(at.x, at.y), [5, 7, 9, 10, 11, 11, 13][rank], name=name, rank=rank, people=-people)

for out in layers.values():
    out.close()
OUT.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(
    [str(Path(sys.executable).parent / 'tippecanoe'), '-o', str(OUT), '--force', '-Z5', '-z13', '--clip-bounding-box=33.6,29.2,36.1,33.7',
     '--drop-densest-as-needed', '--coalesce', '--reorder', '--simplification=6', '--no-tile-stats', '-r1',
     '--attribution=© OpenStreetMap contributors, Overture Maps Foundation',
     *[part for name in layers for part in ('-L', f'{name}:{CACHE / name}.geojsonl')]],
    check=True,
)
print({name: (CACHE / f'{name}.geojsonl').stat().st_size for name in layers}, OUT.stat().st_size)
