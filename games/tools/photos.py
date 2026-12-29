"""Makes the photo game's files from tools/photos.json and a folder of cropped originals.

Usage: python3 tools/photos.py FOLDER   (needs Pillow; the folder holds KEY.jpg for every new photo in the list)

Writes public/photos, public/photo-days, src/photo/days.json, supabase/photos.json, and the English in
english/photo-days and english/rooms.json. Run `node tools/room-data.mjs` afterwards. Each photo says where it
is used: "day" is the number of a daily game, and photos without one are kept for the rooms.
"""
import hashlib
import json
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).parent.parent
OUT = ROOT / 'public' / 'photos'
FIELDS = ('year', 'lat', 'lon', 'ratio', 'place', 'caption', 'credit', 'license', 'licenseUrl', 'source')

photos = json.loads((ROOT / 'tools' / 'photos.json').read_text())
OUT.mkdir(parents=True, exist_ok=True)


def save(photo):
    """Makes the photo's file, unless it is there already, and returns its name and shape."""
    # The file name must not give the answer away.
    code = hashlib.sha256(photo['source'].encode()).hexdigest()[:10]
    file = OUT / f'{code}.webp'
    if not file.exists():
        image = ImageOps.exif_transpose(Image.open(Path(sys.argv[1]) / f"{photo['key']}.jpg")).convert('RGB')
        image.thumbnail((1200, 1000))
        part = file.with_suffix('.part')
        image.save(part, 'WEBP', quality=68, method=5)
        part.replace(file)
    image = Image.open(file)
    return code, round(image.width / image.height, 3)


with ProcessPoolExecutor() as pool:
    saved = list(pool.map(save, photos, chunksize=8))

days, english_days, daily, rooms, english_rooms = {}, {}, [], [], {}
for photo, (code, photo['ratio']) in zip(photos, saved):
    entry = {'id': code, **{field: photo[field] for field in FIELDS}}
    if 'day' in photo:
        days.setdefault(photo['day'], []).append(entry)
        daily.append(entry)
        english_days.setdefault(photo['day'], []).append({**entry, **photo['en']})
    else:
        rooms.append(entry)
        english_rooms[code] = {'name' if key == 'place' else key: text for key, text in photo['en'].items()}

assert sorted(days) == list(range(1, len(days) + 1)) and all(len(day) == 5 for day in days.values()), days
assert len({entry['id'] for entry in daily + rooms}) == len(photos)
for file in OUT.glob('*.webp'):
    if file.stem not in {entry['id'] for entry in daily + rooms}:
        file.unlink()


def write(path, data):
    (ROOT / path).write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n')


write('src/photo/days.json', {'count': len(days)})
for folder, all_days in (('public/photo-days', days), ('english/photo-days', english_days)):
    shutil.rmtree(ROOT / folder, ignore_errors=True)
    (ROOT / folder).mkdir()
    for n, day in all_days.items():
        write(f'{folder}/{n}.json', day)
write('supabase/photos.json', rooms)
names = json.loads((ROOT / 'english' / 'rooms.json').read_text())
write('english/rooms.json', {**names, 'photos': english_rooms})
print(len(days), 'days,', len(rooms), 'for rooms,', sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, 'KB')
