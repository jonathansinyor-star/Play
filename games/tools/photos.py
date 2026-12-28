"""Makes the photo game's files from tools/photos.json and a folder of cropped originals.

Usage: python3 tools/photos.py FOLDER   (needs Pillow; the folder holds KEY.jpg for every photo in the list)

Writes public/photos, src/photo/photos.json, src/photo/days.json and supabase/photos.json. Run
`node tools/room-data.mjs` afterwards. Each photo says where it is used: "day" is the number of a
daily game, and photos without one are kept for the rooms.
"""
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).parent.parent
OUT = ROOT / 'public' / 'photos'
FIELDS = ('year', 'lat', 'lon', 'ratio', 'place', 'caption', 'credit', 'license', 'licenseUrl', 'source')

photos = json.loads((ROOT / 'tools' / 'photos.json').read_text())
OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob('*.webp'):
    old.unlink()

days, daily, rooms = {}, [], []
for photo in photos:
    # The file name must not give the answer away.
    code = hashlib.sha256(photo['source'].encode()).hexdigest()[:10]
    image = Image.open(Path(sys.argv[1]) / f"{photo['key']}.jpg").convert('RGB')
    image.thumbnail((1800, 1500))
    image.save(OUT / f'{code}.webp', quality=80, method=6)
    photo['ratio'] = round(image.width / image.height, 3)
    entry = {'id': code, **{field: photo[field] for field in FIELDS}}
    if 'day' in photo:
        days.setdefault(photo['day'], []).append(code)
        daily.append(entry)
    else:
        rooms.append(entry)

assert sorted(days) == list(range(1, len(days) + 1)) and all(len(day) == 5 for day in days.values()), days
assert len({entry['id'] for entry in daily + rooms}) == len(photos)


def write(path, data):
    (ROOT / path).write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n')


write('src/photo/photos.json', daily)
write('src/photo/days.json', [days[n] for n in sorted(days)])
write('supabase/photos.json', rooms)
print(len(days), 'days,', len(rooms), 'for rooms,', sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, 'KB')
