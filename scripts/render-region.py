"""Render regional offline tiles from build-region.py outputs. Needs Pillow."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
from collections import defaultdict
import json,gzip,math,tempfile
root=Path(__file__).resolve().parents[1]
with gzip.open(Path(tempfile.gettempdir())/'gm-map.json.gz','rt') as f:features=json.load(f)
@lru_cache(maxsize=200000)
def merc(lat):return (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2
def xy(c):return ((c[1]+180)/360,merc(c[0]))
roads='service living_street residential unclassified tertiary_link tertiary secondary_link secondary primary_link primary trunk_link trunk motorway_link motorway'.split()
order=['green','water','building','rail']+roads
features.sort(key=lambda v:order.index(v[0]))
world=[(k,[xy(c) for c in cs],n) for k,cs,n in features];del features
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',11)
bold=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',12)
places=[('Ashton-under-Lyne',53.49,-2.098),('Stalybridge',53.483,-2.057),('Hyde',53.451,-2.079),('Denton',53.455,-2.114),('Droylsden',53.481,-2.147),('Mossley',53.516,-2.040),('Dukinfield',53.475,-2.084),('Audenshaw',53.474,-2.133),('Mottram',53.457,-2.010),('Manchester',53.48,-2.244),('Stockport',53.409,-2.157),('Oldham',53.541,-2.114),('Bury',53.593,-2.299),('Bolton',53.579,-2.434),('Salford',53.488,-2.29),('Rochdale',53.617,-2.158),('Wigan',53.546,-2.632),('Trafford',53.446,-2.319)]
for z in range(10,16):
    k=2**z*256; groups=defaultdict(list)
    bounds=[53.69,-2.735,53.318,-1.895] if z<15 else [53.54,-2.169,53.419,-1.94]
    left,top=xy(bounds[:2]);right,bottom=xy(bounds[2:])
    for kind,coords,name in world:
        major=kind.startswith(('motorway','trunk','primary','secondary'))
        if kind=='building' and z<15:continue
        if kind in roads and not major and z<12:continue
        ps=[(round(x*k),round(y*k)) for x,y in coords]
        x1=min(p[0] for p in ps);x2=max(p[0] for p in ps);y1=min(p[1] for p in ps);y2=max(p[1] for p in ps)
        if x2<left*k or x1>right*k or y2<top*k or y1>bottom*k:continue
        if max(x2-x1,y2-y1)<3:continue
        for x in range(max(int(left*k//256),(x1-5)//256),min(int(right*k//256),(x2+5)//256)+1):
            for y in range(max(int(top*k//256),(y1-5)//256),min(int(bottom*k//256),(y2+5)//256)+1):
                groups[x,y].append((kind,ps,name))
    # Position labels in world pixels, then paint them into every tile they touch.
    # This keeps street names readable across tile boundaries.
    labeltiles=defaultdict(list);occupied={};namedcells=set()
    pending=[]
    if z>=13:
        for kind,coords,name in world:
            major=kind.startswith(('motorway','trunk','primary','secondary'))
            if not name or len(name)>29 or kind not in roads or not (major or z==15):continue
            cx,cy=coords[len(coords)//2];a,b=round(cx*k),round(cy*k)
            if not (left*k<a<right*k and top*k<b<bottom*k):continue
            width=len(name)*6
            if max(abs(coords[0][0]-coords[-1][0]),abs(coords[0][1]-coords[-1][1]))*k<width*.55:continue
            pending.append((major,len(coords),a,b,name,width))
    def addlabel(a,b,name,f,colour,priority=False):
        width=len(name)*(7 if priority else 6)
        box=(a-width/2-5,b-8,a+width/2+5,b+8)
        cells=[(gx,gy) for gx in range(int(box[0]//30),int(box[2]//30)+1) for gy in range(int(box[1]//16),int(box[3]//16)+1)]
        if not priority and any(any(other[0]<box[2] and other[2]>box[0] and other[1]<box[3] and other[3]>box[1] for other in occupied.get(cell,[])) for cell in cells):return
        for cell in cells:occupied.setdefault(cell,[]).append(box)
        for tx in range(int(box[0]//256),int(box[2]//256)+1):
            for ty in range(int(box[1]//256),int(box[3]//256)+1):labeltiles[tx,ty].append((a-tx*256,b-ty*256,name,f,colour))
    for name,lat,lon in places:
        if z<12 and name not in ['Manchester','Oldham','Bolton','Wigan','Stockport','Ashton-under-Lyne','Bury','Rochdale']:continue
        px,py=xy((lat,lon));addlabel(round(px*k),round(py*k),name,bold,'#566c60',True)
    for _,__,a,b,name,width in sorted(pending,reverse=True):
        key=(name,a//210,b//100)
        if key in namedcells:continue
        namedcells.add(key);addlabel(a,b,name,font,'#758176')
    for (x,y),items in groups.items():
        im=Image.new('RGB',(256,256),'#e9ede5');d=ImageDraw.Draw(im);labels=[];occupied=set()
        for kind,pts,name in items:
            ps=[(a-x*256,b-y*256) for a,b in pts]
            if kind in ['green','water','building']:
                colour={'green':'#c1d6b5','water':'#b4ced2','building':'#dce0d6'}[kind]
                if len(ps)>2 and ps[0]==ps[-1]:d.polygon(ps,fill=colour)
                elif kind=='water':d.line(ps,fill=colour,width=2)
            elif kind=='rail':d.line(ps,fill='#a6b8ae',width=1)
            else:
                major=kind.startswith(('motorway','trunk','primary','secondary'))
                width=max(1,round((2**((z-14)/2))*(3 if major else 1.6)))
                if major:d.line(ps,fill='#cec8b5',width=width+2,joint='curve')
                d.line(ps,fill='#fff7de' if major else '#ffffff',width=width,joint='curve')
        for ax,by,label,f,colour in labeltiles[x,y]:
            d.text((ax,by),label,anchor='mm',font=f,fill=colour,stroke_width=1,stroke_fill='#edf0e8')
        out=root/f'public/regional-tiles/{z}/{x}';out.mkdir(parents=True,exist_ok=True);im.save(out/f'{y}.webp',quality=82,method=3)
    print('Rendered zoom',z,len(groups),flush=True)
