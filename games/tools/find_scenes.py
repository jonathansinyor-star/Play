"""Pick clear summer Sentinel-2 scenes for every tile, from different orbits."""
import re,urllib.request,json,concurrent.futures as cf
B="https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
def ls(p):
    t=urllib.request.urlopen(B+"?list-type=2&delimiter=/&prefix="+p,timeout=30).read().decode()
    return re.findall(r"<CommonPrefixes><Prefix>([^<]+)",t)
tiles=[]
for band,rows in(('R','TUV'),('S','ABCD')):
    for c in 'WXY':
        for r in rows: tiles.append((band,c+r))
from datetime import date
def pick(o):
    g={}
    for c,n,d,p in o:
        k=date.fromisoformat(d).toordinal()%5
        if c<3: g.setdefault(k,[]).append((c+.02*abs(int(d[5:7])-8),n,d,p))
    r=sorted((min(v) for v in g.values()),key=lambda z:z[1]+4*z[0]); return r[:3]
def best(t):
    out=[]
    for y in(2026,2025):
      for m in(5,6,7,8,9):
        for p in ls(f"sentinel-s2-l2a-cogs/36/{t[0]}/{t[1]}/{y}/{m}/"):
            n=p.rstrip('/').split('/')[-1]
            try: j=json.load(urllib.request.urlopen(B+p+n+'.json',timeout=30))['properties']
            except Exception: continue
            out.append((j.get('eo:cloud_cover',99),j.get('s2:nodata_pixel_percentage',0),j['datetime'][:10],p))
    return t,pick(out)
with cf.ThreadPoolExecutor(21) as e: res=list(e.map(best,tiles))
json.dump(res,open('scenes.json','w'))


for t,o in res: print(t,[(round(c,2),round(n),d) for c,n,d,p in o])
