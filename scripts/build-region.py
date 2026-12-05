"""Create the regional database from a Geofabrik Greater Manchester OSM PBF."""
import osmium,sys,json,gzip,collections,math,pathlib,tempfile
from shapely.geometry import LineString,shape,mapping,Point
from shapely.ops import polygonize,unary_union
root=pathlib.Path(__file__).resolve().parents[1]
pbf=sys.argv[1]
boroughs={};members=set()
class Borders(osmium.SimpleHandler):
 def relation(self,r):
    code=r.tags.get('ref:gss','')
    if r.tags.get('boundary')=='administrative' and code in {f'E080000{i:02}' for i in range(1,11)}:
        edges=[m.ref for m in r.members if m.type=='w' and m.role in ('','outer')]
        boroughs[r.tags['name']]=(code,edges);members.update(edges)
Borders().apply_file(pbf)
lines={};nodes=[];index={};roads=[];turns=[];features=[];landmarks=[]
def idx(n):
    if n.ref not in index:index[n.ref]=len(nodes);nodes.append([round(n.lat,6),round(n.lon,6)])
    return index[n.ref]
kinds=set('motorway motorway_link trunk trunk_link primary primary_link secondary secondary_link tertiary tertiary_link residential unclassified living_street service'.split())
def asset(kind,coords,name=''):
    if len(coords)<2:return
    if len(coords)>4:
        coords=list(LineString(coords).simplify(.000055,preserve_topology=False).coords)
    features.append([kind,[[round(p[0],5),round(p[1],5)] for p in coords],name])
class Extract(osmium.SimpleHandler):
 def node(self,n):
    t=n.tags
    if t.get('name') and (t.get('railway') in ['station','tram_stop'] or t.get('amenity') in ['bus_station','hospital'] or t.get('place') in ['town','city','village','suburb']): landmarks.append([t['name'],[n.location.lat,n.location.lon]])
 def way(self,w):
    t=w.tags;h=t.get('highway','')
    ns=[n for n in w.nodes if n.location.valid()]
    if len(ns)<2:return
    if w.id in members:lines[w.id]=LineString([(n.lon,n.lat) for n in ns])
    if h in kinds and not any(t.get(k) in ['no','private','bus','delivery','agricultural','forestry'] for k in ['access','vehicle','motorcar','motor_vehicle']) and t.get('service') not in ['driveway','parking_aisle','emergency_access']:
        ow=t.get('oneway','yes' if t.get('junction')=='roundabout' or h=='motorway' else 'no')
        roads.append([str(w.id),t.get('name',''),h,1 if ow in ['yes','1','true'] else -1 if ow=='-1' else 0,[idx(n) for n in ns]])
    k=None
    if h in kinds and h!='service': k=h
    elif t.get('leisure') in ['park','garden','golf_course','recreation_ground'] or t.get('natural') in ['wood','heath'] or t.get('landuse') in ['forest','cemetery','allotments','recreation_ground']: k='green'
    elif t.get('waterway') in ['river','canal'] or t.get('natural')=='water':k='water'
    elif t.get('railway') in ['rail','light_rail']:k='rail'
    elif t.get('building') and -2.13<ns[0].lon<-1.97 and 53.43<ns[0].lat<53.52:k='building'
    if k:asset(k,[(n.lat,n.lon) for n in ns],t.get('name','') if k!='building' else '')
    if t.get('name') and (t.get('amenity') in ['bus_station','hospital','theatre','marketplace'] or t.get('railway')=='station' or t.get('tourism')=='museum'):landmarks.append([t['name'],[ns[0].lat,ns[0].lon]])
 def relation(self,r):
    if r.tags.get('type')!='restriction' or 'motorcar' in r.tags.get('except',''):return
    rule=r.tags.get('restriction','')
    parts={m.role:m.ref for m in r.members if m.role!='via' or m.type=='n'}
    if all(k in parts for k in ['via','from','to']) and parts['via'] in index and rule.startswith(('no_','only_')):turns.append([str(parts['from']),index[parts['via']],str(parts['to']),rule])
Extract().apply_file(pbf,locations=True)
def save(path,value):
    f=gzip.open(path,'wt',compresslevel=5) if str(path).endswith('.gz') else open(path,'w')
    with f:json.dump(value,f,separators=(',',':'))
out=[]
for name,(code,ways) in boroughs.items():
    geom=unary_union(list(polygonize([lines[w] for w in ways if w in lines]))).simplify(.00004)
    assert not geom.is_empty,name
    out.append({'type':'Feature','properties':{'name':name,'id':name.lower(),'gss':code},'geometry':mapping(geom)})
save(root/'public/data/boroughs.json',{'type':'FeatureCollection','features':out})
save(root/'database/network.json.gz',dict(nodes=nodes,roads=roads,turns=turns))
save(pathlib.Path(tempfile.gettempdir())/'gm-map.json.gz',features)
save(pathlib.Path(tempfile.gettempdir())/'gm-places.json',landmarks)
print(len(nodes),'road vertices',len(roads),'road ways',len(turns),'turn restrictions',len(out),'boroughs',flush=True)
