/**
 * Mapa de compra no mapa do estádio: a especificação (metros) e o mapa (longitude/latitude) usam o
 * mesmo referencial, e as áreas de venda saem dela, uma por bloco.
 */
import fs from 'node:fs';
import path from 'node:path';

import { geoFrame, saleAreas } from '@/services/seatmap/geo';
import { StadiumLayout } from '@/services/seatmap/layout';
import { parseStadiumSpec } from '@/services/seatmap/schema';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const spec = parseStadiumSpec(read('assets/stadiums/maracana/seatmap/stadium.spec.json'));
const venue = read('assets/stadiums/maracana/venue.json');

describe('referencial comum (especificação × mapa do estádio)', () => {
  it('usa o mesmo centro e o mesmo rumo do mapa de orientação', () => {
    expect([spec.longitude, spec.latitude]).toEqual(venue.center);
    expect(spec.bearing).toBe(venue.pitchBearing);
  });

  it('ida e volta metros → longitude/latitude → metros sem erro (< 1 cm)', () => {
    const g = geoFrame(spec);
    for (const [u, v] of [
      [0, 0],
      [52.5, 34],
      [-120, 80],
      [150, -140],
    ] as const) {
      const [u2, v2] = g.toUV(g.toLngLat(u, v));
      expect(Math.abs(u2 - u)).toBeLessThan(0.01);
      expect(Math.abs(v2 - v)).toBeLessThan(0.01);
    }
  });

  it('a cadeira cai no mesmo lugar: a posição em metros volta igual do mapa', () => {
    const g = geoFrame(spec);
    const layout = new StadiumLayout(spec);
    const seat = layout.seats(spec.blocks.find((b) => b.id === '104')!)[200]!;
    const [u, v] = g.toUV(g.toLngLat(seat.u, seat.v));
    expect(Math.hypot(u - seat.u, v - seat.v)).toBeLessThan(0.01);
  });
});

describe('áreas de venda', () => {
  const fc = saleAreas(spec);
  const kinds = (k: string) => fc.features.filter((f) => f.properties.kind === k);

  it('um polígono e um número por bloco, um por camarote', () => {
    expect(kinds('block')).toHaveLength(spec.blocks.length);
    expect(kinds('label')).toHaveLength(spec.blocks.length + spec.boxes.length);
    expect(kinds('box')).toHaveLength(spec.boxes.length);
  });

  it('todo setor com blocos tem contorno', () => {
    const withBlocks = new Set(spec.blocks.map((b) => b.sectorId));
    const outlined = new Set(kinds('sector').map((f) => f.properties.sector));
    for (const id of withBlocks) expect(outlined.has(id)).toBe(true);
  });

  it('tudo fica dentro do estádio (menos de 200 m do centro)', () => {
    const g = geoFrame(spec);
    for (const f of kinds('label')) {
      const [u, v] = g.toUV(f.geometry.coordinates as [number, number]);
      expect(Math.hypot(u, v)).toBeLessThan(200);
    }
  });
});

describe('estilo do mapa de compra', () => {
  for (const theme of ['light', 'dark']) {
    const style = read(`map/styles/compra-${theme}.json`);
    it(`${theme}: só o necessário para comprar (sem banheiros, comida, estações, rota, você no mapa)`, () => {
      const ids: string[] = style.layers.map((l: { id: string }) => l.id);
      expect(ids.some((id) => id.startsWith('poi-'))).toBe(false);
      for (const id of ['transit-labels', 'route-line', 'user-dot']) expect(ids).not.toContain(id);
      expect(Object.keys(style.sources).sort()).toEqual(['compra', 'compra-labels', 'compra-seat-points', 'compra-seats', 'gates', 'openmaptiles', 'stadium']);
      expect(ids).toEqual(expect.arrayContaining(['compra-blocks', 'compra-sector-lines', 'compra-seats', 'compra-area-labels', 'gate-labels']));
    });
  }
});
