"""Colour the mosaic, paint the water and fade the edges."""
import sys, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt as edt, label, binary_opening
b=np.load('bands.npy').astype(np.float32)/10000; ok=np.load('valid.npy'); H,W=ok.shape; BB=(33.6,28.9,36.4,33.8)
R,G,B,N=b
earth=Image.open(sys.argv[1]).convert('RGB')
px=lambda lo,la:((lo+180)/360*4096,(90-la)/180*2048)
x0,y0=px(BB[0],BB[3]);x1,y1=px(BB[2],BB[1])
base=np.asarray(earth.resize((W,H),Image.BICUBIC,box=(x0,y0,x1,y1))).astype(np.float32)/255
w=ok&(N<.10)&(((G-N)/(G+N+1e-6)>.0)|(N<.05)); w=binary_opening(w,iterations=1)
L,n=label(w); c=np.bincount(L.ravel()); keep=np.isin(L,[i for i in range(1,n+1) if c[i]>700])
LL,nn=label(~keep); cc=np.bincount(LL.ravel()); 
land=np.isin(LL,[i for i in range(1,nn+1) if cc[i]>60000]); 
sea=~land|keep   # holes in water (ships, glint, clouds) become water
rgb=np.dstack([R,G,B]); f=lambda x:1-np.exp(-x*2.35)
t=f(np.clip(rgb-np.array([.012,.018,.03],np.float32),0,1)); t=np.clip(t,0,1)**1.12*1.12
g=t.mean(2,keepdims=True); t=g+(t-g)*1.05
veg=np.clip((N-R)/(N+R+1e-6)-.18,0,.5)[...,None]; t=t*(1-veg*np.array([.55,.0,.35],np.float32))
# Eilat gulf shadow side
yy0,xx0=np.mgrid[0:H,0:W]; lon=BB[0]+xx0/W*(BB[2]-BB[0]); lat=BB[3]-yy0/H*(BB[3]-BB[1]); sea|=(lat<29.4)&(lon>34.6)&(lon<35.0)&(np.maximum(R,G)<.075)
# gentle local contrast
lo=gf(g[...,0],12)[...,None]; t=t+(g-lo)*.35
d=edt(sea); sh=np.exp(-d/16)[...,None]
sc=np.array([.035,.11,.27],np.float32)*(1-sh)+np.array([.08,.27,.40],np.float32)*sh
m=gf(sea.astype(np.float32),.7)[...,None]; im=t*(1-m)+sc*m
q=np.clip(edt(ok)/60,0,1)[...,None]; mean=t[ok&~sea&(np.mgrid[0:H,0:W][1]>1700)].mean(0)
bb=base/base[:, -500:].mean((0,1))*mean; im=im*q+bb*(1-q)
yy,xx=np.mgrid[0:H,0:W]; e=np.minimum(np.minimum(xx,(W-1-xx))/260,np.minimum(yy,H-1-yy)/260); a=np.clip(e,0,1); a=a*a*(3-2*a)
p=(np.clip(np.dstack([im,a]),0,1)*255+.5).astype(np.uint8)
Image.fromarray(p,'RGBA').save('israel.webp',quality=80,method=4)
earth.save('earth.webp',quality=78); print(os.path.getsize('israel.webp'),sea.mean())
