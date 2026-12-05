"""Build searchable entrances and named roads, assigning their pickup borough."""
import json,gzip,pathlib,collections
from shapely.geometry import Point,shape
from shapely.prepared import prep
root=pathlib.Path(__file__).resolve().parents[1]
areas=[(f['properties']['id'],prep(shape(f['geometry']))) for f in json.loads((root/'public/data/boroughs.json').read_text())['features']]
with gzip.open(root/'database/network.json.gz','rt') as f:net=json.load(f)
landmarks=[
 ('ashton','Ashton-under-Lyne Interchange',53.490343,-2.097191),('stalybridge','Stalybridge Station',53.484139,-2.064223),('market','Ashton Indoor Market',53.489623,-2.093022),('hospital','Tameside General Hospital',53.493215,-2.069980),('hyde','Hyde Central Station',53.451342,-2.085130),('denton','Denton town centre',53.454775,-2.115341),('dukinfield','Dukinfield town centre',53.475775,-2.093031),('droylsden','Droylsden tram stop',53.479537,-2.144988),('mossley','Mossley Station',53.515039,-2.041538),('mottram','Mottram in Longdendale',53.457690,-2.014376),('audenshaw','Audenshaw tram stop',53.478185,-2.130973),('ashton-west','Ashton West tram stop',53.490231,-2.109706),('piccadilly','Manchester Piccadilly Station',53.477220,-2.230140),('airport','Manchester Airport, The Station',53.365681,-2.271637),('oldham','Oldham Mumps Interchange',53.542644,-2.103283),('salford','Eccles Interchange',53.482897,-2.336650),('trafford','Trafford Centre Bus Station',53.467457,-2.351636),('stockport','Stockport Station',53.40544,-2.16313),('rochdale','Rochdale Interchange',53.616904,-2.154878),('bolton','Bolton Interchange',53.575585,-2.428226),('wigan','Wigan Wallgate Station',53.5449,-2.6331),('bury','Bury Interchange',53.59072,-2.29750)]
def borough(lat,lon):
 p=Point(lon,lat)
 return next((name for name,geom in areas if geom.covers(p)),None)
out=[]
for id,name,lat,lon in landmarks:
 area=borough(lat,lon);assert area,(id,lat,lon)
 out.append(dict(id=id,name=name,coord=[lat,lon],area=area))
seen=set()
for wid,name,kind,d,ns in net['roads']:
 if not name or kind not in ['residential','primary','secondary','tertiary','unclassified']:continue
 n=ns[len(ns)//2];lat,lon=net['nodes'][n];area=borough(lat,lon)
 if not area or (area,name) in seen:continue
 seen.add((area,name));out.append(dict(id='osm-'+wid,name=name,coord=[lat,lon],area=area))
(root/'database/places.json').write_text(json.dumps(out,separators=(',',':')))
print(len(out),'places across',len(set(p['area'] for p in out)),'boroughs')
