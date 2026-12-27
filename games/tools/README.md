# Satellite map of Israel

`public/textures/israel.webp` covers longitude 33.6 to 36.4 and latitude 28.9 to 33.8.
It is built from Sentinel-2 L2A scenes in the public `sentinel-cogs` bucket:

```
pip install numpy scipy pillow rasterio
python find_scenes.py      # picks clear summer scenes, writes scenes.json
python mosaic.py           # blends red, green, blue and infrared bands
python tone.py EARTH.jpg   # colours, water and faded edges, writes israel.webp
```

`EARTH.jpg` is NASA's Blue Marble at 4096 x 2048 (the one in the `three-globe` npm package).

`public/textures/region.webp` covers the countries around, longitude 26 to 45 and latitude 22 to 41. Run it last,
because it takes its colours from the other two pictures:

```
python region.py CACHE_FOLDER
```
