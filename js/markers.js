// js/markers.js: Talon Trace Leaflet markers (image based, works offline)
// Needs Leaflet loaded first (global `L`). Image paths are relative to the HTML page.
const DIR = new URL('../assests/svg/', import.meta.url).href

const icon = (name, size, anchor, popupY) => L.icon({
  iconUrl: `${DIR}${name}.svg`,
  iconSize: size,
  iconAnchor: anchor,          // the exact pixel of the image that sits on the coordinate
  popupAnchor: [0, popupY],
});

export const startIcon        = icon('start',           [36, 48], [18, 43], -40);
export const endIcon          = icon('end',             [36, 48], [18, 43], -40);
export const homeIcon         = icon('home',            [36, 48], [18, 43], -40);
export const userIcon         = icon('user',            [56, 56], [28, 28], -10);
export const userLastKnownIcon= icon('user-last-known', [56, 56], [28, 28], -10);
export const waypointIcon     = icon('waypoint',        [16, 16], [8, 8],   -6);
export const targetIcon       = icon('target',          [36, 36], [18, 18], -12);

// Location + direction beam. degrees = compass heading (0 = north).
export const userHeadingIcon = (degrees = 0) => L.divIcon({
  className: '',               // removes Leaflet's default white box
  iconSize: [56, 56],
  iconAnchor: [28, 28],
  html: `<img src="${DIR}user-heading.svg" width="56" height="56" alt="" style="transform:rotate(${degrees}deg)">`,
});

// Shape styles (hex values, because Leaflet can't read CSS variables)
export const accuracyCircleStyle = { color: '#3FC9A8', weight: 1, opacity: 0.5, fillColor: '#3FC9A8', fillOpacity: 0.1, interactive: false };
export const trailLineStyle      = { color: '#D9922E', weight: 4, opacity: 0.95, lineCap: 'round', lineJoin: 'round' };
export const trailRemainingStyle = { color: '#D9922E', weight: 4, opacity: 0.9, dashArray: '2 9', lineCap: 'round', lineJoin: 'round' };
export const trailDoneStyle      = { color: '#3FC9A8', weight: 4, opacity: 0.85, lineCap: 'round', lineJoin: 'round' };

// Usage:
//   L.marker([lat, lng], { icon: startIcon, zIndexOffset: 500, title: 'Start (A)' }).addTo(map);
//   L.marker([lat, lng], { icon: userIcon,  zIndexOffset: 1000 }).addTo(map);
