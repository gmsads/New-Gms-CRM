import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// A small Leaflet map (OpenStreetMap tiles) driven by plain data:
//   markers: [{ lat, lng, label, color, title, onClick }]
//   lines:   [{ points: [[lat,lng],...], color, dashed }]
// The view fits everything shown whenever the data changes.
export default function LeafletMap({ markers = [], lines = [], className = '', height = 420, fitKey }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    if (!el.current || map.current) return undefined;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView([17.385, 78.4867], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    // Enable wheel zoom only after a click, so the page still scrolls past the map.
    map.current.on('click', () => map.current.scrollWheelZoom.enable());
    map.current.on('mouseout', () => map.current.scrollWheelZoom.disable());
    return () => { map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!map.current) return;
    layer.current.clearLayers();
    const bounds = [];
    lines.forEach((ln) => {
      if (!ln.points?.length) return;
      L.polyline(ln.points, { color: ln.color || '#2559A7', weight: ln.dashed ? 2 : 4, opacity: ln.dashed ? 0.6 : 0.85, dashArray: ln.dashed ? '6 8' : null }).addTo(layer.current);
      bounds.push(...ln.points);
    });
    markers.forEach((m) => {
      const icon = L.divIcon({
        className: '',
        html: `<div style="background:${m.color || '#2559A7'};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);border-radius:999px;min-width:26px;height:26px;padding:0 6px;display:flex;align-items:center;justify-content:center;font:600 11px/1 system-ui,sans-serif;white-space:nowrap">${m.label ?? ''}</div>`,
        iconSize: null,
        iconAnchor: [13, 13],
      });
      const mk = L.marker([m.lat, m.lng], { icon, title: m.title || '', keyboard: true }).addTo(layer.current);
      if (m.title) mk.bindTooltip(m.title, { direction: 'top', offset: [0, -12] });
      if (m.onClick) mk.on('click', m.onClick);
      bounds.push([m.lat, m.lng]);
    });
    if (bounds.length === 1) map.current.setView(bounds[0], 15);
    else if (bounds.length > 1) map.current.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
  }, [fitKey, markers, lines]);

  return <div ref={el} className={`w-full rounded-2xl overflow-hidden ring-1 ring-paper-200 z-0 ${className}`} style={{ height }} role="region" aria-label="Map" />;
}
