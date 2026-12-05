import React, { useEffect, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CarFront, Maximize, Plus, Minus, Navigation, MapPin } from 'lucide-react';
import type { Item } from './client.ts';
type Props = {
  trip?: Item | null;
  fleet?: Item[];
  area?: boolean;
  heat?: Item[];
  points?: Item[];
  height?: string;
  caption?: string;
  pick?: (c: [number, number]) => void;
  select?: (id: string) => void;
};
const car = L.divIcon({
  className: 'fleet-pin',
  html: renderToStaticMarkup(<CarFront size={17} />),
  iconSize: [29, 29],
  iconAnchor: [14, 14],
});
const marker = (text: string, dest = false) =>
  L.divIcon({
    className: 'route-pin ' + (dest ? 'end' : ''),
    html: text,
    iconSize: [27, 27],
    iconAnchor: [13, 13],
  });
const fallback: L.LatLngTuple = [53.488, -2.09];
export function StreetMap({
  trip,
  fleet = [],
  area = false,
  heat = [],
  points = [],
  height,
  caption,
  select,
  pick,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layers = useRef<L.LayerGroup | null>(null),
    bounds = useRef<L.LatLngBounds | null>(null),
    framed = useRef('');
  useEffect(() => {
    if (!host.current) return;
    const m = L.map(host.current, {
      zoomControl: false,
      minZoom: 10,
      maxZoom: 17,
      attributionControl: false,
      scrollWheelZoom: false,
      maxBounds: [
        [53.28, -2.79],
        [53.73, -1.86],
      ],
      maxBoundsViscosity: 0.8,
    }).setView(fallback, 14);
    map.current = m;
    const opts = {
      maxZoom: 17,
      minZoom: 10,
      maxNativeZoom: 14,
      keepBuffer: 1,
      bounds: L.latLngBounds([53.318, -2.735], [53.69, -1.895]),
    };
    L.tileLayer('/regional-tiles/{z}/{x}/{y}.webp', opts).addTo(m);
    L.tileLayer('/regional-tiles/{z}/{x}/{y}.webp', {
      ...opts,
      minZoom: 15,
      maxNativeZoom: 15,
      bounds: L.latLngBounds([53.419, -2.169], [53.54, -1.94]),
    }).addTo(m);
    L.control
      .attribution({ prefix: false, position: 'bottomright' })
      .addAttribution(
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      )
      .addTo(m);
    layers.current = L.layerGroup().addTo(m);
    const ob = new ResizeObserver(() => m.invalidateSize());
    ob.observe(host.current);
    return () => {
      ob.disconnect();
      m.remove();
      map.current = null;
      layers.current = null;
      framed.current = '';
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m || !pick) return;
    let marker: L.CircleMarker | undefined;
    const click = (e: L.LeafletMouseEvent) => {
      marker?.remove();
      marker = L.circleMarker(e.latlng, { color: '#E30613', radius: 7, fillOpacity: 1 }).addTo(m);
      pick([e.latlng.lat, e.latlng.lng]);
    };
    m.on('click', click);
    return () => {
      m.off('click', click);
      marker?.remove();
    };
  }, [pick]);
  useEffect(() => {
    let disposed = false;
    let l: L.GeoJSON | undefined;
    const m = map.current;
    if (area && m)
      fetch('/data/boroughs.json')
        .then((r) => r.json())
        .then((data) => {
          if (disposed) return;
          l = L.geoJSON(data, {
            style: (f) => ({
              color: f?.properties.id === 'tameside' ? '#aa101c' : '#696d74',
              weight: 1.5,
              dashArray: '5 5',
              fillOpacity: f?.properties.id === 'tameside' ? 0.08 : 0,
            }),
          }).addTo(m);
          if (!trip?.route) {
            const tm = data.features.find((f: any) => f.properties.id === 'tameside');
            if (tm) m.fitBounds(L.geoJSON(tm).getBounds(), { padding: [12, 12] });
          }
        })
        .catch(() => {});
    return () => {
      disposed = true;
      if (l) l.remove();
    };
  }, [area]);
  useEffect(() => {
    const g = layers.current,
      m = map.current;
    if (!m || !g) return;
    g.clearLayers();
    const path = trip?.route?.points as L.LatLngTuple[] | undefined;
    if (path?.length) {
      L.polyline(path, { color: '#fff', opacity: 0.95, weight: 9 }).addTo(g);
      L.polyline(path, { color: '#E30613', weight: 5, opacity: 1 }).addTo(g);
      L.marker(path[0], { icon: marker('A'), title: 'Pickup', zIndexOffset: 300 }).addTo(g);
      L.marker(path.at(-1)!, {
        icon: marker('B', true),
        title: 'Destination',
        zIndexOffset: 300,
      }).addTo(g);
      bounds.current = L.latLngBounds(path);
      const key = path[0].join(',') + path.at(-1)!.join(',');
      if (framed.current !== key) {
        framed.current = key;
        m.fitBounds(bounds.current, {
          paddingTopLeft: [40, 70],
          paddingBottomRight: [40, 75],
          maxZoom: 15,
          animate: false,
        });
      }
    }
    if (
      trip?.pickup_route?.points &&
      ['accepted', 'approaching', 'arrived', 'waiting'].includes(trip.status)
    )
      L.polyline(trip.pickup_route.points, { color: '#465875', dashArray: '5 6', weight: 4 }).addTo(
        g,
      );
    if (points.length > 1)
      L.polyline(
        points.map((p) => [p.lat, p.lon] as L.LatLngTuple),
        { color: '#632247', weight: 3, dashArray: '3 4' },
      ).addTo(g);
    for (const v of fleet) {
      if (v.location) {
        const icon =
          !v.status || v.status === 'available'
            ? car
            : L.divIcon({ ...car.options, className: 'fleet-pin fleet-busy' });
        const mk = L.marker(v.location, { icon, title: v.name }).addTo(g);
        const label = document.createElement('span');
        label.textContent = v.name + (v.status ? ' · ' + v.status : '');
        mk.bindTooltip(label);
        if (select) mk.on('click', () => select(v.id));
      }
    }
    for (const cell of heat) {
      L.circle(cell.location, {
        radius: 450,
        color: '#a46726',
        weight: 1,
        fillColor: '#e6ab47',
        fillOpacity: Math.min(0.55, 0.14 + cell.requests * 0.022),
      })
        .addTo(g)
        .bindTooltip(cell.requests + ' requests · ' + cell.pending + ' pending');
    }
    if (!path?.length && trip?.location && !framed.current) {
      m.setView(trip.location, 14);
      framed.current = 'driver';
    }
    if (trip?.location)
      L.marker(trip.location, {
        icon: car,
        title: trip.driver_name || 'Assigned driver',
        zIndexOffset: 500,
      }).addTo(g);
  }, [trip, fleet, points, select, heat]);
  return (
    <section
      className="map-shell"
      style={{ height }}
      aria-label="Interactive Greater Manchester map"
    >
      <div ref={host} className="map-base" />
      <span className="map-label">
        <i /> {caption || 'Tameside fleet'}
      </span>
      <div className="map-tools">
        <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>
          <Plus size={16} />
        </button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>
          <Minus size={16} />
        </button>
        <button
          aria-label="Fit route"
          onClick={() => {
            if (bounds.current)
              map.current?.fitBounds(bounds.current, { padding: [48, 60], maxZoom: 15 });
            else map.current?.setView(fallback, 14);
          }}
        >
          <Maximize size={15} />
        </button>
      </div>
      <div className="map-key">
        <span>
          <i className="line" /> Journey route
        </span>
        <span>
          <CarFront size={14} /> Demo vehicle
        </span>
      </div>
    </section>
  );
}
