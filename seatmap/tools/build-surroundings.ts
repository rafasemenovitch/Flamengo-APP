/**
 * Entorno do estádio para o mapa de compra: ruas, caminhos, áreas verdes, água, trilhos,
 * prédios (volumes) e árvores, em metros no referencial do gramado.
 *
 * Fonte: OpenStreetMap (Overpass), © OpenStreetMap contributors, licença ODbL. A consulta
 * bruta fica em seatmap/tools/sources/osm-entorno-<estádio>.json para o build ser reproduzível.
 *
 * Uso: npx tsx seatmap/tools/build-surroundings.ts [--fetch]
 *   --fetch baixa de novo do Overpass (só quando quiser atualizar o entorno).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const ID = 'maracana';
const RAW = path.join(__dirname, 'sources', `osm-entorno-${ID}.json`);
/** Picos com altitude (relevo distante, ex.: maciço da Tijuca), numa caixa de ~15 km. */
const PEAKS = path.join(__dirname, 'sources', `osm-relevo-${ID}.json`);
const PEAK_RADIUS = 15000;
const OUT = path.join(ROOT, 'assets/stadiums', ID, 'seatmap', 'surroundings.json');
const venue = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/stadiums', ID, 'venue.json'), 'utf8'));

/** Raio (m) do entorno a partir do centro do gramado; o estádio em si fica de fora (< STADIUM_R). */
const RADIUS = 650;
const STADIUM_R = 150;

const [lng0, lat0] = venue.center as [number, number];
const KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
const KY = 110540;
const Br = (venue.pitchBearing * Math.PI) / 180;
const toUV = (lng: number, lat: number): [number, number] => {
  const x = (lng - lng0) * KX,
    y = (lat - lat0) * KY;
  return [Math.round((x * Math.sin(Br) + y * Math.cos(Br)) * 10) / 10, Math.round((x * Math.cos(Br) - y * Math.sin(Br)) * 10) / 10];
};

async function fetchRaw() {
  const d = 0.0095;
  const bb = `${lat0 - d},${lng0 - d * 1.1},${lat0 + d},${lng0 + d * 1.1}`;
  const q = `[out:json][timeout:90];(
    way["highway"](${bb});way["building"](${bb});way["landuse"](${bb});way["leisure"](${bb});
    way["natural"](${bb});node["natural"="tree"](${bb});way["railway"](${bb});way["amenity"="parking"](${bb});
    way["area:highway"](${bb});way["waterway"](${bb}););out geom;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'flamengo-app-seatmap/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(q),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const json = (await res.json()) as { elements: any[] };
  // guarda só o que o build usa
  const KEEP = ['highway', 'building', 'building:levels', 'height', 'landuse', 'leisure', 'natural', 'railway', 'amenity', 'name', 'lanes', 'water', 'layer', 'bridge', 'tunnel', 'area:highway', 'waterway', 'surface'];
  const slim = json.elements.map((e) => ({
    type: e.type,
    id: e.id,
    tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => KEEP.includes(k))),
    ...(e.type === 'node'
      ? { lat: e.lat, lon: e.lon }
      : { geometry: (e.geometry ?? []).map((p: any) => [Math.round(p.lon * 1e7) / 1e7, Math.round(p.lat * 1e7) / 1e7]) }),
  }));
  fs.writeFileSync(RAW, JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), license: 'ODbL, © OpenStreetMap contributors', elements: slim }));
}

type Poly = [number, number][];
const ROAD_WIDTH: Record<string, number> = {
  motorway: 14, trunk: 14, primary: 12, primary_link: 7, secondary: 10, secondary_link: 6, tertiary: 8,
  tertiary_link: 5, residential: 6.5, living_street: 5, unclassified: 6, service: 4, pedestrian: 5,
  footway: 2.4, path: 2, cycleway: 2.2, steps: 2.4,
};
const PATH_CLASSES = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'corridor']);
const GREEN = { grass: 'grama', park: 'parque', garden: 'parque', wood: 'mata', scrub: 'mata', forest: 'mata', flowerbed: 'canteiro', pitch: 'quadra', recreation_ground: 'parque', village_green: 'grama' } as Record<string, string>;

function buildingHeight(t: Record<string, string>) {
  const h = parseFloat(t.height ?? '');
  if (Number.isFinite(h)) return h;
  const lv = parseFloat(t['building:levels'] ?? '');
  if (Number.isFinite(lv)) return lv * 3.2 + 1;
  switch (t.building) {
    case 'house': return 7;
    case 'residential': return 12;
    case 'apartments': return 30;
    case 'university': case 'school': return 16;
    case 'stadium': case 'sports_hall': case 'sports_centre': return 26;
    case 'roof': return 6;
    case 'train_station': case 'transportation': return 10;
    default: return 10;
  }
}
const near = (p: Poly) => p.some(([u, v]) => Math.hypot(u, v) < RADIUS);
const inside = (p: Poly) => p.every(([u, v]) => Math.hypot(u, v) < STADIUM_R);

async function fetchPeaks() {
  const d = 0.13;
  const q = `[out:json][timeout:60];node["natural"="peak"]["ele"](${lat0 - d},${lng0 - d * 1.1},${lat0 + d},${lng0 + d * 1.1});out;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'flamengo-app-seatmap/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(q),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const json = (await res.json()) as { elements: any[] };
  const slim = json.elements.map((e) => ({ id: e.id, lat: e.lat, lon: e.lon, tags: { name: e.tags?.name, ele: e.tags?.ele, natural: 'peak' } }));
  fs.writeFileSync(PEAKS, JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), license: 'ODbL, © OpenStreetMap contributors', elements: slim }));
}

async function main() {
  if (process.argv.includes('--fetch') || !fs.existsSync(RAW)) await fetchRaw();
  if (process.argv.includes('--fetch') || !fs.existsSync(PEAKS)) await fetchPeaks();
  const raw = JSON.parse(fs.readFileSync(RAW, 'utf8'));
  const roads: { kind: string; width: number; pts: Poly; bridge?: boolean }[] = [];
  const paths: { width: number; pts: Poly }[] = [];
  const areas: { kind: string; pts: Poly }[] = [];
  const buildings: { h: number; kind: string; pts: Poly; name?: string }[] = [];
  const rails: Poly[] = [];
  const trees: [number, number][] = [];

  for (const e of raw.elements) {
    const t = e.tags as Record<string, string>;
    if (e.type === 'node') {
      if (t.natural === 'tree') {
        const p = toUV(e.lon, e.lat);
        if (Math.hypot(p[0], p[1]) < RADIUS && Math.hypot(p[0], p[1]) > STADIUM_R) trees.push(p);
      }
      continue;
    }
    const pts: Poly = (e.geometry as [number, number][]).map(([lng, lat]) => toUV(lng, lat));
    if (pts.length < 2 || !near(pts)) continue;
    if (t.tunnel && t.tunnel !== 'no') continue;
    if (t.building) {
      if (inside(pts) || t.building === 'stadium') continue; // o estádio é gerado pela especificação
      buildings.push({ h: buildingHeight(t), kind: t.building, pts, ...(t.name ? { name: t.name } : {}) });
    } else if (t.highway && !t['area:highway']) {
      if (PATH_CLASSES.has(t.highway)) paths.push({ width: ROAD_WIDTH[t.highway] ?? 2, pts });
      else if (ROAD_WIDTH[t.highway]) roads.push({ kind: t.highway, width: ROAD_WIDTH[t.highway]!, pts, ...(t.bridge === 'yes' ? { bridge: true } : {}) });
    } else if (t.railway === 'rail' || t.railway === 'subway' || t.railway === 'light_rail') {
      rails.push(pts);
    } else if (t.railway === 'platform') {
      areas.push({ kind: 'plataforma', pts });
    } else if (t.natural === 'water' || t.leisure === 'swimming_pool' || t.waterway) {
      if (t.waterway) continue;
      areas.push({ kind: 'agua', pts });
    } else if (t.amenity === 'parking') {
      areas.push({ kind: 'estacionamento', pts });
    } else if (t['area:highway'] || t.highway === 'pedestrian') {
      areas.push({ kind: 'calcada', pts });
    } else {
      const k = GREEN[t.leisure ?? ''] ?? GREEN[t.landuse ?? ''] ?? GREEN[t.natural ?? ''];
      if (k && !inside(pts)) areas.push({ kind: k, pts });
    }
  }
  // relevo: picos com altitude (m), longe o bastante para não cair no entorno detalhado
  const peaks: [number, number, number][] = [];
  for (const e of JSON.parse(fs.readFileSync(PEAKS, 'utf8')).elements) {
    const ele = parseFloat(String(e.tags.ele).replace(',', '.'));
    if (!Number.isFinite(ele) || ele < 60) continue;
    const [u, v] = toUV(e.lon, e.lat);
    const d = Math.hypot(u, v);
    if (d < RADIUS + 400 || d > PEAK_RADIUS) continue;
    peaks.push([Math.round(u), Math.round(v), Math.round(ele)]);
  }
  const out = {
    source: 'OpenStreetMap (Overpass), © OpenStreetMap contributors, ODbL',
    fetched: raw.fetched,
    radius: RADIUS,
    roads,
    paths,
    areas,
    buildings,
    rails,
    trees,
    peaks,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(
    `ok surroundings.json (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB): ${roads.length} ruas, ${paths.length} caminhos, ` +
      `${areas.length} áreas, ${buildings.length} prédios, ${rails.length} trilhos, ${trees.length} árvores, ${peaks.length} picos`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
