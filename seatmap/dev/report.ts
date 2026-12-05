/**
 * Relatório visual da especificação (fase 1): planta 2D desenhada só a partir do
 * stadium.spec.json, com cada cadeira gerada pelo layout, lado a lado com a Fig. 12 do manual.
 * Uso: npm run seat:report (abre em http://localhost:8790/seatmap/dev/report.html?stadium=maracana)
 */
import { StadiumLayout, inSpan, polar, spanAt, spanLength, shapeRadius } from '../../src/services/seatmap/layout';
import type { Block, StadiumSpec } from '../../src/services/seatmap/types';

const params = new URLSearchParams(location.search);
const stadiumId = params.get('stadium') ?? 'maracana';

const COLORS = {
  assentoMarcado: '#C8102E',
  setorLivre: '#3B6FB6',
  visitante: '#B9A878',
  naoVendavel: '#55555C',
  camarote: '#E0A526',
  pitch: '#2F7D3A',
  line: 'rgba(255,255,255,0.85)',
  ink: '#151518',
  faint: '#A6A6AD',
};

async function main() {
  const spec = (await (await fetch(`/assets/stadiums/${stadiumId}/seatmap/stadium.spec.json`)).json()) as StadiumSpec;
  const layout = new StadiumLayout(spec);
  const visitor = new Set(spec.visitorPresets[spec.defaultVisitorPreset]?.sectorIds ?? []);
  const sectorOf = new Map(spec.sectors.map((s) => [s.id, s]));
  const colorOf = (sectorId: string) => {
    const s = sectorOf.get(sectorId)!;
    if (visitor.has(sectorId)) return COLORS.visitante;
    if (!s.purchasable) return COLORS.naoVendavel;
    if (s.kind === 'camarote') return COLORS.camarote;
    return s.seatingRule === 'assentoMarcado' ? COLORS.assentoMarcado : COLORS.setorLivre;
  };

  document.title = `Planta · ${spec.name}`;
  (document.getElementById('title') as HTMLElement).textContent = spec.name;
  const fig = document.getElementById('fig') as HTMLImageElement | null;
  if (fig && stadiumId !== 'maracana') fig.parentElement!.remove();

  // ─────────────── planta inteira
  const canvas = document.getElementById('plan') as HTMLCanvasElement;
  const S = 1100;
  canvas.width = S * 2;
  canvas.height = S * 2;
  canvas.style.width = canvas.style.height = `${S}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const maxR = Math.max(...Array.from({ length: 360 }, (_, d) => shapeRadius(spec.facade.shape, d)));
  const k = (S / 2 - 30) / maxR;
  // Orientação da Fig. 12 do manual: Leste no alto, Norte à esquerda (rotação, sem espelhar).
  const X = (u: number, v: number) => S / 2 - u * k;
  const Y = (u: number, v: number) => S / 2 - v * k;
  const at = (phi: number, r: number) => {
    const p = polar(phi, r);
    return [X(p.u, p.v), Y(p.u, p.v)] as const;
  };
  const loop = (rFn: (phi: number) => number) => {
    ctx.beginPath();
    for (let d = 0; d <= 360; d += 0.5) {
      const [x, y] = at(d, rFn(d));
      if (d === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, S, S);
  // fachada e cobertura
  loop((d) => shapeRadius(spec.facade.shape, d));
  ctx.fillStyle = '#E4E4E1';
  ctx.fill();
  const roof = spec.roof;
  if (roof) {
    loop((d) => shapeRadius(roof.inner, d));
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = COLORS.faint;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // fosso e gramado
  loop((d) => shapeRadius(spec.bowlFront.shape, d));
  ctx.fillStyle = '#3B8C45';
  ctx.fill();
  const L = spec.pitch.length / 2,
    W = spec.pitch.width / 2;
  ctx.fillStyle = COLORS.pitch;
  for (let i = 0; i < spec.pitch.stripes; i++) {
    const u0 = -L + (2 * L * i) / spec.pitch.stripes,
      u1 = -L + (2 * L * (i + 1)) / spec.pitch.stripes;
    ctx.fillStyle = i % 2 ? '#2E7A38' : '#348A3F';
    ctx.fillRect(Math.min(X(u0, 0), X(u1, 0)), Y(0, W), Math.abs(X(u1, 0) - X(u0, 0)), Y(0, -W) - Y(0, W));
  }
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(X(L, 0), Y(0, W), X(-L, 0) - X(L, 0), Y(0, -W) - Y(0, W));
  ctx.beginPath();
  ctx.moveTo(X(0, W), Y(0, W));
  ctx.lineTo(X(0, -W), Y(0, -W));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(X(0, 0), Y(0, 0), 9.15 * k, 0, Math.PI * 2);
  ctx.stroke();
  for (const s of [1, -1]) {
    ctx.strokeRect(Math.min(X(s * L, 0), X(s * (L - 16.5), 0)), Y(0, 20.16), 16.5 * k, 40.32 * k);
    ctx.strokeRect(Math.min(X(s * L, 0), X(s * (L - 5.5), 0)), Y(0, 9.16), 5.5 * k, 18.32 * k);
  }

  // blocos (contorno) e cadeiras (pontos)
  const counts = new Map<string, number>();
  const blockShape = (b: Block) => {
    const tier = layout.tier(b.tierId);
    const n = Math.max(2, Math.ceil(spanLength(b.span) / 0.5));
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const phi = spanAt(b.span, i / n);
      const [x, y] = at(phi, layout.front(tier.id, phi));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const phi = spanAt(b.span, i / n);
      const [x, y] = at(phi, layout.back(tier.id, phi));
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  // anéis de cima por último, para ficarem visíveis onde há balanço
  const order = [...spec.tiers].sort((a, b) => a.frontHeight - b.frontHeight).map((t) => t.id);
  for (const tierId of order)
    for (const b of spec.blocks.filter((x) => x.tierId === tierId)) {
      const color = colorOf(b.sectorId);
      blockShape(b);
      ctx.fillStyle = color + '33';
      ctx.fill();
      const seats = layout.seats(b);
      counts.set(b.sectorId, (counts.get(b.sectorId) ?? 0) + seats.length);
      ctx.fillStyle = color;
      for (const s of seats) ctx.fillRect(X(s.u, s.v) - 0.45, Y(s.u, s.v) - 0.45, 0.9, 0.9);
      blockShape(b);
      ctx.strokeStyle = 'rgba(21,21,24,0.55)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  // camarotes
  for (const bx of spec.boxes) {
    const r0 = (phi: number) => layout.front(bx.ring.tierId, phi) + bx.ring.offset;
    const n = 6;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const phi = spanAt(bx.span, i / n);
      const [x, y] = at(phi, r0(phi));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const phi = spanAt(bx.span, i / n);
      const [x, y] = at(phi, r0(phi) + bx.ring.depth * (bx.level === '3' ? 0.55 : 1));
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = bx.capacity ? COLORS.camarote : '#C9C9C4';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    counts.set(bx.sectorId, (counts.get(bx.sectorId) ?? 0) + bx.capacity);
  }
  // rótulos dos blocos (sem repetir as partes de um mesmo bloco)
  ctx.font = '600 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const seen = new Set<string>();
  for (const b of [...spec.blocks].sort((a, z) => z.seats - a.seats)) {
    const key = `${b.tierId}:${b.label}`;
    if (seen.has(key) || b.seats < 120) continue;
    seen.add(key);
    const phi = spanAt(b.span, 0.5);
    const r = (layout.front(b.tierId, phi) + layout.back(b.tierId, phi)) / 2;
    const [x, y] = at(phi, r);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x - 9, y - 5.5, 18, 11);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(b.label, x, y + 0.5);
  }
  // portões
  ctx.font = '700 13px system-ui, sans-serif';
  for (const g of spec.gates) {
    const r = shapeRadius(spec.facade.shape, g.angle) + 16;
    const [x, y] = at(g.angle, r);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(g.id, x, y);
  }
  // nomes dos lados
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = COLORS.faint;
  for (const s of spec.sides) {
    const mid = (s.from + s.to) / 2;
    const [x, y] = at(mid, shapeRadius(spec.bowlFront.shape, mid) - 9);
    ctx.fillText(s.name.toUpperCase(), x, y);
  }

  // ─────────────── tabela
  const tbody = document.getElementById('rows')!;
  const ruleName = { assentoMarcado: 'Assento marcado', setorLivre: 'Setor livre' };
  let total = 0;
  for (const s of spec.sectors) {
    const n = counts.get(s.id) ?? 0;
    total += n;
    const blocks = spec.blocks.filter((b) => b.sectorId === s.id);
    const boxes = spec.boxes.filter((b) => b.sectorId === s.id);
    const tr = document.createElement('tr');
    const status = visitor.has(s.id) ? 'Visitante (padrão)' : s.purchasable ? 'Vendável' : 'Fora da venda';
    tr.innerHTML = `<td><i style="background:${colorOf(s.id)}"></i>${s.name}</td><td>${s.level}</td><td>${
      s.kind === 'camarote' ? 'Camarote' : ruleName[s.seatingRule]
    }</td><td>${status}</td><td>${s.gates.join(', ')}</td><td class="n">${
      boxes.length ? `${boxes.filter((b) => b.capacity).length} camarotes` : new Set(blocks.map((b) => b.label)).size
    }</td><td class="n">${n.toLocaleString('pt-BR')}</td><td>${s.confidence.replace('_', ' ')}</td>`;
    tbody.appendChild(tr);
  }
  document.getElementById('total')!.textContent = total.toLocaleString('pt-BR');
  document.getElementById('capacity')!.textContent = spec.capacity.toLocaleString('pt-BR');
  document.getElementById('tiers')!.innerHTML = spec.tiers
    .map((t) => {
      const rake = (Math.atan(t.riser / t.rowDepth) * 180) / Math.PI;
      return `<tr><td>${t.label}</td><td class="n">${t.rows}</td><td class="n">${t.rowDepth.toFixed(2)} × ${t.riser.toFixed(2)} m</td><td class="n">${rake.toFixed(
        1
      )}°</td><td class="n">${t.frontHeight.toFixed(1)}–${(t.frontHeight + t.rows * t.riser).toFixed(1)} m</td></tr>`;
    })
    .join('');

  // ─────────────── zoom num bloco (numeração)
  const zoomId = params.get('block') ?? (spec.blocks.find((b) => sectorOf.get(b.sectorId)?.seatingRule === 'assentoMarcado')?.id || spec.blocks[0]!.id);
  const zb = spec.blocks.find((b) => b.id === zoomId)!;
  const seats = layout.seats(zb);
  const zc = document.getElementById('zoom') as HTMLCanvasElement;
  const ZW = 1100,
    ZH = 420;
  zc.width = ZW * 2;
  zc.height = ZH * 2;
  zc.style.width = `${ZW}px`;
  zc.style.height = `${ZH}px`;
  const z = zc.getContext('2d')!;
  z.scale(2, 2);
  z.fillStyle = '#FFFFFF';
  z.fillRect(0, 0, ZW, ZH);
  // vista "de frente": eixo x = ao longo da fileira (φ), eixo y = fileira (A embaixo)
  const phis = seats.map((s) => s.phi);
  const spanDeg = spanLength(zb.span);
  const tf = (phi: number) => {
    const d = ((zb.span.from - phi) % 360 + 360) % 360;
    return zb.span.dir === 'ccw' ? d / spanDeg : 1 - d / spanDeg;
  };
  void phis;
  const tier = layout.tier(zb.tierId);
  const kinds: Record<string, string> = {
    comum: colorOf(zb.sectorId),
    cadeirante: '#0B6E4F',
    acompanhanteCadeirante: '#3CCB7F',
    obeso: '#7A3E9D',
    acompanhanteObeso: '#B88AD6',
  };
  const cw = (ZW - 80) / Math.max(...[...new Set(seats.map((s) => s.rowIndex))].map((r) => seats.filter((s) => s.rowIndex === r).length));
  const rowH = (ZH - 60) / tier.rows;
  z.font = '600 9px system-ui, sans-serif';
  z.textAlign = 'right';
  z.textBaseline = 'middle';
  for (let r = 0; r < tier.rows; r++) {
    const y = ZH - 30 - (r + 0.5) * rowH;
    z.fillStyle = COLORS.faint;
    z.fillText(seats.find((s) => s.rowIndex === r)?.row ?? '', 36, y);
  }
  for (const s of seats) {
    const y = ZH - 30 - (s.rowIndex + 0.5) * rowH;
    const x = 50 + tf(s.phi) * (ZW - 80);
    z.fillStyle = kinds[s.kind]!;
    z.fillRect(x - cw * 0.38, y - rowH * 0.36, cw * 0.76, rowH * 0.72);
  }
  const first = seats.filter((s) => s.rowIndex === 0);
  z.textAlign = 'left';
  z.fillStyle = COLORS.ink;
  z.font = '700 12px system-ui, sans-serif';
  const sec = sectorOf.get(zb.sectorId)!;
  z.fillText(
    `Bloco ${zb.label} · ${sec.name} · ${seats.length} lugares · fileiras ${seats[0]!.row}–${seats[seats.length - 1]!.row} · fileira ${first[0]?.row}: cadeiras ${first[0]?.number}–${first[first.length - 1]?.number}`,
    50,
    14
  );
  void inSpan;
  (document.body as HTMLElement).dataset.ready = '1';
}

main().catch((e) => {
  document.body.textContent = String(e);
  (document.body as HTMLElement).dataset.ready = 'erro';
});
