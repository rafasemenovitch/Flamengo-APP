/**
 * Especificações do mapa de compra (seatmap): schema, contagens oficiais, ids iguais aos do
 * mapa de orientação, regras de venda e o gerador genérico.
 */
import fs from 'node:fs';
import path from 'node:path';

import { StadiumLayout, rowLabel, shapeRadius } from '@/services/seatmap/layout';
import { parseStadiumSpec } from '@/services/seatmap/schema';

const ROOT = path.resolve(__dirname, '../..');
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const maracana = parseStadiumSpec(readJson('assets/stadiums/maracana/seatmap/stadium.spec.json'));
const teste = parseStadiumSpec(readJson('assets/stadiums/_teste/seatmap/stadium.spec.json'));

describe('especificação do Maracanã', () => {
  const layout = new StadiumLayout(maracana);

  it('gera exatamente a contagem do manual em cada bloco e no estádio (77.638)', () => {
    let total = 0;
    for (const b of maracana.blocks) {
      const seats = layout.seats(b);
      expect(seats).toHaveLength(b.seats);
      total += seats.length;
    }
    total += maracana.boxes.reduce((s, x) => s + x.capacity, 0);
    expect(total).toBe(77638);
    expect(maracana.capacity).toBe(77638);
  });

  it('tem ids de cadeira únicos e numeração contínua em cada fileira', () => {
    const ids = new Set<string>();
    for (const b of maracana.blocks) {
      const seats = layout.seats(b);
      const rows = new Map<string, number[]>();
      for (const s of seats) {
        expect(ids.has(s.id)).toBe(false);
        ids.add(s.id);
        rows.set(s.row, [...(rows.get(s.row) ?? []), s.number]);
      }
      for (const nums of rows.values()) {
        const sorted = [...nums].sort((a, z) => a - z);
        sorted.forEach((n, i) => expect(n).toBe(i + 1));
      }
    }
  });

  it('posiciona os lugares especiais do manual', () => {
    const b104 = maracana.blocks.find((b) => b.id === '104')!;
    const kinds = layout
      .seats(b104)
      .reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.kind]: (acc[s.kind] ?? 0) + 1 }), {});
    expect(kinds).toMatchObject({ obeso: 8, acompanhanteObeso: 8, cadeirante: 4, acompanhanteCadeirante: 4 });
  });

  it('usa os mesmos ids de setor e portão do mapa de orientação', () => {
    const stadium = readJson('assets/stadiums/maracana/stadium.geojson');
    const known = new Set(
      stadium.features.filter((f: any) => f.properties.kind === 'sector').map((f: any) => f.properties.sector)
    );
    // O bloco 506 (imprensa) não é área do torcedor no mapa de orientação.
    const extra = maracana.sectors.filter((s) => !known.has(s.id)).map((s) => s.id);
    expect(extra).toEqual(['imprensa-oeste']);
    const gates = readJson('assets/stadiums/maracana/gates.geojson').features.filter(
      (f: any) => f.properties.kind === 'gate'
    );
    expect(maracana.gates.map((g) => g.id).sort()).toEqual(gates.map((f: any) => f.properties.id).sort());
    for (const s of maracana.sectors)
      for (const g of s.gates) expect(maracana.gates.some((x) => x.id === g)).toBe(true);
  });

  it('segue as regras de venda pesquisadas', () => {
    const rule = (id: string) => maracana.sectors.find((s) => s.id === id)!;
    expect(rule('oeste-inferior').seatingRule).toBe('assentoMarcado');
    expect(rule('maracana-mais').seatingRule).toBe('assentoMarcado');
    for (const id of [
      'norte-inferior',
      'norte-superior-2',
      'norte-superior-5',
      'sul-inferior',
      'leste-inferior',
      'leste-superior',
    ])
      expect(rule(id).seatingRule).toBe('setorLivre');
    for (const id of ['cativas-oeste', 'imprensa-oeste']) expect(rule(id).purchasable).toBe(false);
    expect(rule('oeste-inferior').extras).toContain('espaco-fla-plus');
    expect(rule('leste-inferior').extras).toContain('espaco-fla-plus');
    // setor com assento marcado sempre tem blocos (é onde se escolhe a cadeira)
    for (const s of maracana.sectors.filter(
      (x) => x.seatingRule === 'assentoMarcado' && x.kind !== 'camarote'
    ))
      expect(maracana.blocks.some((b) => b.sectorId === s.id)).toBe(true);
  });

  it('marca como demonstrativo o que não tem fonte (fileiras e numeração)', () => {
    for (const t of maracana.tiers) expect(t.confidence).toBe('estimado');
    for (const b of maracana.blocks) expect(b.note).toMatch(/demonstrativ/);
  });

  it('mantém as arquibancadas dentro da fachada e abaixo da cobertura', () => {
    // a cobertura real continua na especificação (opcional), desligada na cena de compra
    expect(maracana.scene).toEqual({ roof: false, surroundings: false });
    const roofHeight = maracana.roof!.outerHeight;
    for (const t of maracana.tiers) {
      expect(t.frontHeight + t.rows * t.riser).toBeLessThanOrEqual(roofHeight - 1);
      expect(t.rows).toBeLessThanOrEqual(52); // A–Z e AA–ZZ
      for (let phi = 0; phi < 360; phi += 5)
        expect(layout.back(t.id, phi)).toBeLessThan(shapeRadius(maracana.facade.shape, phi));
    }
  });
});

describe('estádio de teste (outro formato)', () => {
  it('gera a contagem de cada bloco com o mesmo layout', () => {
    const layout = new StadiumLayout(teste);
    expect(teste.bowlFront.shape.kind).toBe('roundedRect');
    for (const b of teste.blocks) expect(layout.seats(b)).toHaveLength(b.seats);
  });
});

describe('gerador genérico', () => {
  it('não cita nenhum estádio no código', () => {
    const dirs = ['src/services/seatmap', 'seatmap/web'];
    for (const d of dirs) {
      const dir = path.join(ROOT, d);
      if (!fs.existsSync(dir)) continue;
      const files: string[] = [];
      const walk = (p: string) =>
        fs
          .readdirSync(p, { withFileTypes: true })
          // seatmap/web/arquivo: material arquivado do Modo Maracanã, fora da cena e do gerador
          .forEach((e) =>
            e.isDirectory()
              ? e.name !== 'arquivo' && walk(path.join(p, e.name))
              : files.push(path.join(p, e.name))
          );
      walk(dir);
      for (const f of files.filter((x) => /\.(ts|tsx)$/.test(x)))
        expect(fs.readFileSync(f, 'utf8')).not.toMatch(/maracan|morumb/i);
    }
  });

  it('nomeia as fileiras como nas placas: A–Z e depois AA–ZZ', () => {
    expect(rowLabel(0)).toBe('A');
    expect(rowLabel(25)).toBe('Z');
    expect(rowLabel(26)).toBe('AA');
    expect(rowLabel(28)).toBe('CC');
    expect(rowLabel(4, 'numeros')).toBe('5');
  });
});
