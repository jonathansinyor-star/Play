"""Makes public/textures/region.webp: the countries around Israel, sharper than the world picture.

Colours come from the NASA Blue Marble picture, matched to the Sentinel-2 picture of Israel.
Hills are shaded from open elevation tiles, and coasts are cut with Natural Earth 10m land and lakes.

Usage: python region.py CACHE_FOLDER   (needs numpy, pillow, scipy)
"""
import io
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

WEST, SOUTH, EAST, NORTH = 26.0, 22.0, 45.0, 41.0
SIZE = 2048
ZOOM = 7
ISRAEL = (33.6, 28.9, 36.4, 33.8)
TEXTURES = Path(__file__).parent.parent / 'public' / 'textures'
NATURAL_EARTH = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'
CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)


def fetch(url: str, name: str) -> bytes:
    path = CACHE / name
    if not path.exists():
        path.write_bytes(urllib.request.urlopen(url, timeout=60).read())
    return path.read_bytes()


def mask(name: str) -> np.ndarray:
    """Share of every pixel that the shapes cover, drawn at twice the size."""
    n = SIZE * 2
    image = Image.new('L', (n, n))
    draw = ImageDraw.Draw(image)
    for feature in json.loads(fetch(NATURAL_EARTH + name, name))['features']:
        g = feature['geometry']
        for polygon in [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']:
            for i, ring in enumerate(polygon):
                a = np.asarray(ring)[:, :2]
                if a[:, 0].max() < WEST or a[:, 0].min() > EAST or a[:, 1].max() < SOUTH or a[:, 1].min() > NORTH:
                    continue
                x = (a[:, 0] - WEST) / (EAST - WEST) * n
                y = (NORTH - a[:, 1]) / (NORTH - SOUTH) * n
                draw.polygon(list(zip(x, y)), fill=0 if i else 255)
    return np.asarray(image.resize((SIZE, SIZE), Image.BOX), np.float32) / 255


def sample(image: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    return np.stack([map_coordinates(image[..., c], [y, x], order=1, mode='nearest') for c in range(image.shape[2])], -1)


lon = WEST + (np.arange(SIZE) + 0.5) / SIZE * (EAST - WEST)
lat = NORTH - (np.arange(SIZE) + 0.5) / SIZE * (NORTH - SOUTH)
LON, LAT = np.meshgrid(lon, lat)

land = mask('ne_10m_land.geojson') * (1 - mask('ne_10m_lakes.geojson'))

# Land colour without the blue that bleeds in from the sea.
earth = np.asarray(Image.open(TEXTURES / 'earth.webp').convert('RGB'), np.float32)
h, w = earth.shape[:2]
colour = sample(earth, (LON + 180) / 360 * w - 0.5, (90 - LAT) / 180 * h - 0.5)
inland = (gaussian_filter(land, 9) > 0.97).astype(np.float32)
weight = gaussian_filter(inland, 14) + 1e-4
spread = np.stack([gaussian_filter(colour[..., c] * inland, 14) / weight for c in range(3)], -1)
near = gaussian_filter(inland, 4)[..., None]
colour = colour * near + spread * (1 - near)

# Match it to the picture of Israel, where both show land.
israel = np.asarray(Image.open(TEXTURES / 'israel.webp').convert('RGBA'), np.float32)
ih, iw = israel.shape[:2]
inside = (LON > ISRAEL[0] + 0.3) & (LON < ISRAEL[2] - 0.3) & (LAT > ISRAEL[1] + 0.3) & (LAT < ISRAEL[3] - 0.3)
ix = (LON[inside] - ISRAEL[0]) / (ISRAEL[2] - ISRAEL[0]) * iw
iy = (ISRAEL[3] - LAT[inside]) / (ISRAEL[3] - ISRAEL[1]) * ih
detail = sample(israel[..., :3], ix, iy)
on_land = inland[inside] > 0
a, b = colour[inside][on_land], detail[on_land]
sea = np.median(detail[land[inside] == 0], 0)
colour = (colour - a.mean(0)) * np.clip(b.std(0) / a.std(0), 0.6, 1.1) + b.mean(0)

# Shaded hills.
n = 2**ZOOM
mx = lambda v: (v + 180) / 360 * n
my = lambda v: (1 - np.arcsinh(np.tan(np.radians(v))) / math.pi) / 2 * n
x0, x1, y0, y1 = int(mx(WEST)), int(mx(EAST)), int(my(NORTH)), int(my(SOUTH))
keys = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
with ThreadPoolExecutor(8) as pool:
    tiles = list(pool.map(lambda k: fetch(f'{TILES}{ZOOM}/{k[0]}/{k[1]}.png', f'{ZOOM}-{k[0]}-{k[1]}.png'), keys))
heights = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
for (x, y), data in zip(keys, tiles):
    t = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'), np.float32)
    heights[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = (
        t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    )
hill = sample(np.maximum(heights, -450)[..., None], (mx(LON) - x0) * 256, (my(LAT) - y0) * 256)[..., 0]
metres = (EAST - WEST) / SIZE * 111_320
dy, dx = np.gradient(gaussian_filter(hill, 0.7), metres)
dx = dx / np.cos(np.radians(LAT))
slope = np.clip((dx + dy) * 5, -0.55, 0.55)  # light from the north west
colour = colour * (1 + slope)[..., None]

out = colour * land[..., None] + sea * (1 - land[..., None])
edge = np.minimum.reduce([LON - WEST, EAST - LON, LAT - SOUTH, NORTH - LAT])
alpha = np.clip(edge / 2.5, 0, 1)
alpha = alpha * alpha * (3 - 2 * alpha) * 255
picture = np.dstack([np.clip(out, 0, 255), alpha]).astype(np.uint8)
Image.fromarray(picture).save(TEXTURES / 'region.webp', quality=82, method=5)
