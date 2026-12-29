"""Blend the chosen scenes into one longitude/latitude grid."""
import json,numpy as np,rasterio,concurrent.futures as cf
from rasterio.vrt import WarpedVRT
from rasterio.transform import from_bounds
from scipy.ndimage import distance_transform_edt as edt, zoom
W,H=2048,4096; BB=(33.6,28.9,36.4,33.8); T=from_bounds(*BB,W,H)
S="https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
sc=[p for t,o in json.load(open('scenes.json')) for c,n,d,p in o]
def rd(j):
    p,b=j
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY=3):
        with rasterio.open(S+p+b+'.tif',overview_level=2) as o:
            with WarpedVRT(o,crs='EPSG:4326',transform=T,width=W,height=H,resampling=rasterio.enums.Resampling.bilinear) as v: return v.read(1)
jobs=[(p,b) for p in sc for b in('B04','B03','B02','B08')]
num=np.zeros((4,H,W),np.float32);den=np.zeros((H,W),np.float32)
with cf.ThreadPoolExecutor(16) as e:
    it=e.map(rd,jobs)
    for p in sc:
        a=np.stack([next(it) for _ in range(4)]); v=(a.min(0)>0)
        s=v[::8,::8]; d=edt(np.pad(s,1))[1:-1,1:-1]
        w=(np.clip(zoom(d,8,order=1)/60,0,1)[:H,:W]*v).astype(np.float32)**2+1e-4*v
        num+=a*w; den+=w
np.save('bands.npy',(num/np.maximum(den,1e-9)).astype(np.uint16)); np.save('valid.npy',den>0)
print((den>0).mean(),[np.percentile(num[c][den>0]/den[den>0],[2,50,98]).round() for c in range(4)])
