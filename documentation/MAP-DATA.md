# Greater Manchester map and routing data

Contains **© OpenStreetMap contributors** data, licensed under the Open Data Commons Open Database Licence 1.0. The regional road database, gazetteer and boundary extract in this package are available under that licence. The generated map tiles are produced from the same database and display attribution in the map control.

- [OpenStreetMap attribution and licensing](https://www.openstreetmap.org/copyright)
- [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- [Geofabrik Greater Manchester extracts](https://download.geofabrik.de/europe/united-kingdom/england/greater-manchester.html)
- [Tameside Council's town directory](https://www.tameside.gov.uk/towns)

The build downloaded the Greater Manchester extract dated **4 December 2026**. Borough polygons come from the ten OSM administrative relations with GSS codes E08000001 through E08000010. These operational polygons are a snapshot of mapped boundaries. Licensing decisions require the operator's own verified information.

| File | Contents |
|---|---|
| database/network.json.gz | Motor-vehicle road graph, coordinates, one-way flags, street names and node-based turn restrictions |
| database/places.json | 36,225 featured locations and representative named-road points with pickup boroughs |
| public/data/boroughs.json | Ten simplified administrative polygons with names and GSS codes |
| public/regional-tiles | 1,440 offline raster tiles. Greater Manchester at zooms 10–14 and additional Tameside coverage at zoom 15 |

Routing uses a directed road graph and road-class speed estimates. Public entrances are snapped to connected streets. The ETA excludes live traffic. Vehicle-specific height, weight, time-dependent restrictions, all via-way restrictions, temporary road closures and terminal-specific access arrangements require a supported routing provider. The route is intended for demonstration. Navigation links open an external navigation app.

A named-road search returns a representative point, so two similar road names in one borough may share a search entry. Private pins allow a more precise entrance. Town-centre and station stops can be some distance from a particular entrance. Taxi ranks, stands and licensed pickup authorisations are separate from this map data.

## Rebuild the included data

Run these from the root on a machine with Python, the DejaVu Sans fonts and enough memory for the regional extract. The road and place scripts use pyosmium and Shapely. The tile renderer uses Pillow. All three accept the same package layout.

```sh
python -m pip install osmium shapely pillow
python scripts/build-region.py /path/to/greater-manchester.osm.pbf
python scripts/build-places.py
python scripts/render-region.py
npm test
npm run build
```

The first script writes the intermediate visual feature set to the OS temporary directory. Run the renderer on the same machine. Test route connectivity and the number of valid borough polygons when refreshing data. Private pins and historical quote geometry remain in the database.
