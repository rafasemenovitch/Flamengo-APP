/**
 * Ocupação demonstrativa e escolha de lugares do mapa de compra.
 */
import fs from 'node:fs';
import path from 'node:path';

import { StadiumLayout } from '@/services/seatmap/layout';
import { bestSeats, generateAvailability, nearestGroup, seatsAround, seatState } from '@/services/seatmap/occupancy';
import { parseStadiumSpec } from '@/services/seatmap/schema';

const spec = parseStadiumSpec(
  JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assets/stadiums/maracana/seatmap/stadium.spec.json'), 'utf8'))
);
const layout = new StadiumLayout(spec);
const av = generateAvailability(spec, layout, { matchId: 'fla-x-pal' });

const sameRowConsecutive = (seats: { rowIndex: number; number: number; blockId: string }[]) =>
  seats.every((s, i) => i === 0 || (s.blockId === seats[0]!.blockId && s.rowIndex === seats[0]!.rowIndex && Math.abs(s.number - seats[i - 1]!.number) === 1));

describe('ocupação demonstrativa', () => {
  it('é a mesma para a mesma partida e muda entre partidas', () => {
    const again = generateAvailability(spec, layout, { matchId: 'fla-x-pal' });
    const other = generateAvailability(spec, layout, { matchId: 'fla-x-vas' });
    expect(Array.from(again.blocks['102']!)).toEqual(Array.from(av.blocks['102']!));
    expect(Array.from(other.blocks['102']!)).not.toEqual(Array.from(av.blocks['102']!));
  });

  it('respeita os cenários e os setores esgotados', () => {
    const free = (s: 'lotado' | 'normal' | 'metade' | 'vazio') =>
      generateAvailability(spec, layout, { matchId: 'm', scenario: s }).sectors['oeste-inferior']!.free;
    expect(free('lotado')).toBeLessThan(free('normal'));
    expect(free('normal')).toBeLessThan(free('metade'));
    expect(free('metade')).toBeLessThan(free('vazio'));
    const sold = generateAvailability(spec, layout, { matchId: 'm', soldOut: ['sul-inferior'] });
    expect(sold.sectors['sul-inferior']!.free).toBe(0);
  });

  it('conta livres e total de cada setor com a contagem do manual', () => {
    expect(av.sectors['oeste-inferior']!.total).toBe(5267);
    expect(av.sectors['maracana-mais']!.total).toBe(2157);
  });
});

describe('escolha de lugares', () => {
  it('"Escolher para mim" acha lugares livres juntos na mesma fileira', () => {
    for (const q of [1, 2, 4]) {
      const seats = bestSeats(spec, layout, av, 'oeste-inferior', q)!;
      expect(seats).toHaveLength(q);
      expect(sameRowConsecutive(seats)).toBe(true);
      for (const s of seats) {
        expect(seatState(layout, av, spec, s.id)).toBe(0);
        expect(s.kind).not.toBe('cadeirante');
      }
    }
  });

  it('a partir da cadeira tocada, o grupo contém a cadeira quando cabe', () => {
    const block = spec.blocks.find((b) => b.id === '102')!;
    const seats = layout.seats(block);
    const st = av.blocks['102']!;
    const i = seats.findIndex((s, k) => st[k] === 0 && st[k + 1] === 0 && seats[k + 1]?.rowIndex === s.rowIndex);
    const group = seatsAround(layout, av, spec, seats[i]!.id, 2)!;
    expect(group.map((s) => s.id)).toContain(seats[i]!.id);
    expect(sameRowConsecutive(group)).toBe(true);
  });

  it('quando não cabe junto da cadeira, oferece o grupo livre mais perto no bloco', () => {
    const block = spec.blocks.find((b) => b.id === '102')!;
    const seats = layout.seats(block);
    const st = av.blocks['102']!;
    const lone = seats.find((s, k) => st[k] === 0 && st[k - 1] !== 0 && st[k + 1] !== 0)!;
    expect(seatsAround(layout, av, spec, lone.id, 3)).toBeNull();
    const group = nearestGroup(layout, av, spec, lone.id, 3)!;
    expect(group).toHaveLength(3);
    expect(sameRowConsecutive(group)).toBe(true);
    for (const s of group) expect(seatState(layout, av, spec, s.id)).toBe(0);
  });
});
