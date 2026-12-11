/**
 * Mapa de compra: o mesmo mapa do Modo Maracanã (MapLibre, mesmo terreno, mesmo estádio), sem nada
 * de serviço, com as áreas de venda por cima. Fala o protocolo do mapa de compra
 * (seatmap/web/protocol.ts), o mesmo que a tela de compra já usa.
 *
 * - Abre com o estádio em 3D (arquibancada em degraus, como no Modo Maracanã), centralizado, com o
 *   eixo maior do campo na vertical da tela; voltar ao estádio cai sempre no mesmo enquadramento.
 * - Um dedo arrasta; dois dedos aproximam, inclinam e giram (gestos do MapLibre).
 * - Setor de lugar marcado (ou camarotes): a câmera vai para cima, a arquibancada achata e aparecem
 *   blocos, contornos e cadeiras; giro e inclinação ficam travados até voltar pela seta.
 * - Toque: setor (voa até ele, de frente para o campo), depois bloco (aproxima mais).
 * - Zoom contínuo: o nível acompanha a câmera; o setor e o bloco no meio da parte visível da tela
 *   viram os atuais, sem voo.
 * - Áreas de venda e contornos vêm da especificação (src/services/seatmap/geo.ts), no mesmo
 *   referencial do estádio.
 *
 * Genérico: nada aqui conhece um estádio específico.
 */
import maplibregl, { type GeoJSONSource, type Map as MlMap, type StyleSpecification } from 'maplibre-gl';

import type { StadiumData } from '../../../src/services/stadium/types';
import { centerOf, geoFrame, saleAreas } from '../../../src/services/seatmap/geo';
import { StadiumLayout, polar, spanAt } from '../../../src/services/seatmap/layout';
import { applyTaken, generateAvailability, nearestGroup, type Availability } from '../../../src/services/seatmap/occupancy';
import type { SeatPlace, StadiumSpec } from '../../../src/services/seatmap/types';
import type { CompraMapInit, FromScene, NavTarget, OccupancyParams, SectorSaleState } from '../../../seatmap/web/protocol';
import { applyStyleImages } from '../images';

type Theme = 'light' | 'dark';
type Feature = import('geojson').Feature;
type FC = import('geojson').FeatureCollection;

/** Zoom em que cada nível começa e termina (com folga para não piscar na fronteira). */
const ZOOM = { setorIn: 17.05, setorOut: 16.8, blocoIn: 19.6, blocoOut: 19.3, setor: 17.55, max: 23, min: 15.3 };
/** Área de toque de uma cadeira: 44 pt em volta do dedo (mais, se a cadeira está grande na tela). */
const SEAT_RADIUS = 22;
const EARTH = 40_075_016.686;
const ease = (t: number) => 1 - (1 - t) ** 3;
/** Inclinação da visão do estádio em 3D. */
const HOME_PITCH = 38;
const FLAT_MS = 520;

function bearingTo(a: [number, number], b: [number, number]) {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI;
}

export interface CompraMapOptions {
  container: HTMLElement;
  spec: StadiumSpec;
  init: CompraMapInit;
  theme: Theme;
  sectorStates: Record<string, SectorSaleState>;
  occupancy: OccupancyParams;
  reducedMotion?: boolean;
  emit: (msg: FromScene) => void;
}

export class CompraMap {
  readonly map: MlMap;
  state: NavTarget = { level: 'estadio' };
  private theme: Theme;
  private readonly data: StadiumData;
  private readonly styles: Record<Theme, StyleSpecification>;
  private readonly areas: FC;
  private states: Record<string, SectorSaleState>;
  private insets = { top: 0, bottom: 0 };
  private insetsKnown = false;
  private homeCam?: maplibregl.CameraOptions & { padding?: maplibregl.PaddingOptions };
  /** Gesto do usuário em curso: só aí o nível acompanha a câmera. */
  private userMove = false;
  private lastTrack = 0;
  private reduced: boolean;
  private readonly layout: StadiumLayout;
  /** Visão plana ligada (e a animação da altura). */
  private flatMode = false;
  private heightNow = 1;
  private anim = 0;
  private readonly geo: ReturnType<typeof geoFrame>;
  private av: Availability;
  private quantity = 1;
  /** Cadeiras escolhidas (o grupo inteiro) e as desenhadas agora (bloco e vizinhos). */
  private mine: string[] = [];
  private shown: { blockIds: string[]; seats: SeatPlace[] } = { blockIds: [], seats: [] };

  constructor(private readonly o: CompraMapOptions) {
    const t0 = performance.now();
    this.theme = o.theme;
    this.data = o.init.data as StadiumData;
    this.styles = o.init.styles as Record<Theme, StyleSpecification>;
    this.states = o.sectorStates;
    this.reduced = !!o.reducedMotion || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    this.layout = new StadiumLayout(o.spec);
    this.geo = geoFrame(o.spec);
    this.av = this.availability(o.occupancy);
    this.areas = saleAreas(o.spec, this.layout) as unknown as FC;
    const style = this.withData(this.styles[o.theme]);
    o.container.style.background = (style.metadata as Record<string, string>)['fla:background']!;
    this.map = new maplibregl.Map({
      container: o.container,
      style,
      center: this.data.venue.center,
      zoom: 16.3,
      bearing: this.data.venue.pitchBearing,
      pitch: 0,
      minZoom: ZOOM.min,
      maxZoom: ZOOM.max,
      maxPitch: 70,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    });
    this.map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right');
    this.map.on('style.load', () => applyStyleImages(this.map, this.styles[this.theme]));
    this.map.once('load', () => {
      this.applyStates();
      this.home(false);
      this.o.emit({ type: 'ready', ms: Math.round(performance.now() - t0) });
    });
    this.map.on('click', (e) => this.onTap(e.point));
    // zoom contínuo: só gesto do usuário (voos do código não trocam de nível)
    this.map.on('movestart', (e) => (this.userMove = !!(e as { originalEvent?: unknown }).originalEvent));
    this.map.on('move', () => {
      const now = performance.now();
      if (!this.userMove || now - this.lastTrack < 120) return;
      this.lastTrack = now;
      this.track();
    });
    this.map.on('moveend', () => {
      if (this.userMove) this.track();
      this.userMove = false;
      // entrou num setor de lugar marcado pela pinça: a câmera termina de cima, de frente para o campo
      if (this.flatMode && this.map.getPitch() > 1) {
        const at = this.map.getCenter();
        this.map.easeTo({ pitch: 0, bearing: bearingTo([at.lng, at.lat], this.data.venue.center as [number, number]), duration: this.reduced ? 0 : 450 });
      }
    });
    this.map.on('error', (e) => {
      if ((e as { sourceId?: string }).sourceId === 'openmaptiles' || /openfreemap|tiles/i.test(String(e.error?.message))) return;
      this.o.emit({ type: 'error', message: String(e.error?.message ?? e.error) });
    });
  }

  // ───────────────────────────── dados e estado
  private withData(style: StyleSpecification): StyleSpecification {
    const sources = { ...style.sources } as Record<string, any>;
    sources.stadium = { ...sources.stadium, data: this.data.stadium };
    sources.gates = { ...sources.gates, data: this.data.gates };
    sources.compra = { ...sources.compra, data: this.areas };
    sources['compra-labels'] = { ...sources['compra-labels'], data: this.labelPoints() };
    return { ...style, sources };
  }

  /**
   * Um ponto por nome de área: o número do bloco do meio da área, no anel mais baixo dela (o centro
   * de um arco cai fora dele, dentro do campo).
   */
  private labelPoints(): FC {
    const features: Feature[] = [];
    for (const g of this.o.init.areaLabels) {
      const pts = this.areas.features.filter((f) => f.properties!.kind === 'label' && g.sectorIds.includes(String(f.properties!.sector)));
      if (!pts.length) continue;
      const lowest = Math.min(...pts.map((f) => Number(f.properties!.level) || 1));
      const ring = pts.filter((f) => (Number(f.properties!.level) || 1) === lowest);
      const xy = ring.map((f) => (f.geometry as import('geojson').Point).coordinates as [number, number]);
      const mean: [number, number] = [xy.reduce((a, c) => a + c[0], 0) / xy.length, xy.reduce((a, c) => a + c[1], 0) / xy.length];
      const best = xy.reduce((a, c) => (Math.hypot(c[0] - mean[0], c[1] - mean[1]) < Math.hypot(a[0] - mean[0], a[1] - mean[1]) ? c : a));
      features.push({ type: 'Feature', properties: { text: g.text }, geometry: { type: 'Point', coordinates: best } });
    }
    return { type: 'FeatureCollection', features };
  }

  private sector(id?: string) {
    return this.o.spec.sectors.find((s) => s.id === id);
  }
  private sellable(id: string) {
    return (this.states[id] ?? 0) === 0 && !!this.sector(id)?.purchasable && !this.o.init.visitorSectors.includes(id);
  }

  setSectorStates(states: Record<string, SectorSaleState>) {
    this.states = states;
    this.applyStates();
  }
  private applyStates() {
    const ids = this.o.spec.sectors.map((s) => s.id);
    this.map.setGlobalStateProperty('onSale', ids.filter((id) => this.sellable(id)));
    this.map.setGlobalStateProperty('soldOut', ids.filter((id) => this.states[id] === 2));
    this.map.setGlobalStateProperty('visitor', this.o.init.visitorSectors);
    this.map.setGlobalStateProperty(
      'soldBoxes',
      Object.entries(this.av.boxesSold ?? {})
        .filter(([, sold]) => sold)
        .map(([id]) => id)
    );
  }
  private applyNav() {
    const s = this.state;
    this.map.setGlobalStateProperty('nav', s.level);
    this.map.setGlobalStateProperty('focus', s.level === 'estadio' ? '' : (s.sectorId ?? ''));
    const block = s.blockId ? this.o.spec.blocks.find((b) => b.id === s.blockId) : undefined;
    this.map.setGlobalStateProperty('block', block?.label ?? '');
    // números de bloco só onde o lugar é marcado; camarotes mostram os números deles
    const sec = this.sector(s.sectorId);
    this.map.setGlobalStateProperty('blockNumbers', !!sec && (sec.seatingRule === 'assentoMarcado' || sec.kind === 'camarote'));
  }

  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    const style = this.withData(this.styles[theme]);
    this.o.container.style.background = (style.metadata as Record<string, string>)['fla:background']!;
    this.map.setStyle(style, { diff: true });
    applyStyleImages(this.map, style);
    this.map.once('styledata', () => {
      this.applyStates();
      this.applyNav();
    });
  }

  /** Faixas da tela cobertas pela interface (frações da altura). O estádio usa as da primeira vez. */
  setInsets(top: number, bottom: number) {
    const h = this.o.container.clientHeight || window.innerHeight;
    this.insets = { top: top * h, bottom: bottom * h };
    const apply = () => this.map.setPadding({ top: this.insets.top, bottom: this.insets.bottom, left: 0, right: 0 });
    if (this.map.isMoving()) this.map.once('moveend', apply);
    else apply();
    // primeira medida da interface: o enquadramento do estádio passa a valer com ela (e não muda mais)
    if (!this.insetsKnown && bottom > 0) {
      this.insetsKnown = true;
      this.homeCam = undefined;
      if (this.state.level === 'estadio' && this.map.loaded()) this.home(false);
    }
  }
  setReducedMotion(on: boolean) {
    this.reduced = on;
  }

  // ───────────────────────────── ocupação e cadeiras
  private availability(occ: OccupancyParams) {
    return applyTaken(this.o.spec, this.layout, generateAvailability(this.o.spec, this.layout, occ), occ.taken ?? []);
  }
  setOccupancy(occ: OccupancyParams, states: Record<string, SectorSaleState>) {
    this.av = this.availability(occ);
    this.setSectorStates(states);
    if (this.shown.blockIds.length) this.showSeats(this.shown.blockIds[0]!, true);
  }
  setQuantity(n: number) {
    this.quantity = Math.max(1, Math.min(4, Math.round(n)));
  }

  /** Blocos vizinhos no mesmo anel (as cadeiras deles aparecem junto). */
  private neighbors(blockId: string) {
    const b = this.o.spec.blocks.find((x) => x.id === blockId);
    if (!b) return [];
    const near = (a: number, c: number) => Math.abs(((a - c + 540) % 360) - 180) < 0.6;
    return this.o.spec.blocks
      .filter((x) => x.tierId === b.tierId && x.id !== b.id && (near(x.span.from, b.span.to) || near(x.span.to, b.span.from)))
      .map((x) => x.id);
  }

  /** Estado (0 livre) de cada cadeira de um bloco, na ordem do layout. */
  private states0(blockId: string) {
    return this.av.blocks[blockId] ?? [];
  }

  /**
   * Desenha as cadeiras do bloco e dos vizinhos: um retângulo por cadeira, na posição exata, com a
   * frente virada para o campo.
   */
  private showSeats(blockId: string, force = false) {
    const ids = [blockId, ...this.neighbors(blockId)].filter((id) => {
      const b = this.o.spec.blocks.find((x) => x.id === id);
      return b && this.sector(b.sectorId)?.seatingRule === 'assentoMarcado';
    });
    if (!force && ids.join() === this.shown.blockIds.join()) return this.paintSeats();
    const seats: SeatPlace[] = [];
    for (const id of ids) {
      const b = this.o.spec.blocks.find((x) => x.id === id)!;
      seats.push(...this.layout.seats(b));
    }
    this.shown = { blockIds: ids, seats };
    this.paintSeats();
  }
  private hideSeats() {
    this.shown = { blockIds: [], seats: [] };
    (this.map.getSource('compra-seats') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] });
    (this.map.getSource('compra-seat-points') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] });
  }
  private paintSeats() {
    const w = this.o.spec.seat.width * 0.84,
      d = this.o.spec.seat.depth * 0.62;
    const mine = new Set(this.mine);
    const polys: Feature[] = [],
      pts: Feature[] = [];
    const center = this.data.venue.center as [number, number];
    let k = 0;
    for (const id of this.shown.blockIds) {
      const st = this.states0(id);
      const b = this.o.spec.blocks.find((x) => x.id === id)!;
      this.layout.seats(b).forEach((seat, i) => {
        const r = polar(seat.phi, 1),
          t = { u: -r.v, v: r.u };
        const corner = (a: number, c: number) => this.geo.toLngLat(seat.u + t.u * a + r.u * c, seat.v + t.v * a + r.v * c);
        const ring = [corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2)];
        const props = { id: seat.id, state: st[i] ?? 1, mine: mine.has(seat.id) ? 1 : 0, special: seat.kind };
        polys.push({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]!]] } });
        const at = this.geo.toLngLat(seat.u, seat.v);
        pts.push({ type: 'Feature', properties: { n: String(seat.number), rot: bearingTo(at, center) }, geometry: { type: 'Point', coordinates: at } });
        k++;
      });
    }
    void k;
    (this.map.getSource('compra-seats') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: polys });
    (this.map.getSource('compra-seat-points') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: pts });
  }

  /** Cadeira livre mais perto do dedo (e a mais perto de todas, para avisar "ocupada"). */
  private tapSeat(point: { x: number; y: number }) {
    if (this.state.level !== 'bloco' || !this.shown.seats.length) return false;
    const z = this.map.getZoom();
    const mpp = (EARTH * Math.cos((this.o.spec.latitude * Math.PI) / 180)) / (512 * 2 ** z);
    const seatPx = this.o.spec.seat.width / mpp;
    const radius = Math.max(SEAT_RADIUS, seatPx * 0.7);
    let any: { seat: SeatPlace; state: number; dist: number } | null = null,
      free: { seat: SeatPlace; dist: number } | null = null;
    for (const id of this.shown.blockIds) {
      const st = this.states0(id);
      const b = this.o.spec.blocks.find((x) => x.id === id)!;
      this.layout.seats(b).forEach((seat, i) => {
        const q = this.map.project(this.geo.toLngLat(seat.u, seat.v));
        const dist = Math.hypot(q.x - point.x, q.y - point.y);
        if (!any || dist < any.dist) any = { seat, state: st[i] ?? 1, dist };
        if ((st[i] ?? 1) === 0 && dist <= radius && (!free || dist < free.dist)) free = { seat, dist };
      });
    }
    const a = any as { seat: SeatPlace; state: number; dist: number } | null;
    const f = free as { seat: SeatPlace; dist: number } | null;
    if (!a || a.dist > radius * 2) return false;
    const occ = Math.max(10, radius * 0.45);
    if (!f || (a.state !== 0 && a.dist < occ && f.dist > occ * 2)) {
      if (a.state !== 0) this.o.emit({ type: 'seatUnavailableTapped', seatId: a.seat.id, x: point.x, y: point.y });
      return true;
    }
    const group = nearestGroup(this.layout, this.av, this.o.spec, f.seat.id, this.quantity) ?? [f.seat];
    this.mine = group.map((x) => x.id);
    // cadeira num bloco vizinho: ele passa a ser o bloco atual (sem mexer a câmera)
    if (f.seat.blockId !== this.state.blockId) {
      const b = this.o.spec.blocks.find((x) => x.id === f.seat.blockId)!;
      this.setState({ level: 'bloco', sectorId: b.sectorId, blockId: b.id });
    }
    this.paintSeats();
    this.o.emit({ type: 'seatTapped', seatId: f.seat.id, seatIds: this.mine, partial: group.length < this.quantity });
    return true;
  }

  // ───────────────────────────── câmera
  private fly(cam: maplibregl.CameraOptions & { padding?: maplibregl.PaddingOptions }, animate = true) {
    if (!animate || this.reduced) this.map.jumpTo(cam);
    else this.map.flyTo({ ...cam, duration: 900, essential: false, easing: ease });
  }

  /**
   * O estádio inteiro, de cima, centralizado entre o topo e a folha: sempre o mesmo. O zoom sai
   * do tamanho do estádio em metros (blocos e camarotes mais a borda), com o eixo maior do campo
   * na vertical da tela.
   */
  private home(animate = true) {
    if (!this.homeCam) {
      const geo = geoFrame(this.o.spec);
      let u0 = Infinity,
        u1 = -Infinity,
        v0 = Infinity,
        v1 = -Infinity;
      for (const f of this.areas.features)
        if (f.geometry.type === 'Polygon')
          for (const c of f.geometry.coordinates[0]!) {
            const [u, v] = geo.toUV(c as [number, number]);
            u0 = Math.min(u0, u);
            u1 = Math.max(u1, u);
            v0 = Math.min(v0, v);
            v1 = Math.max(v1, v);
          }
      const W = this.o.container.clientWidth || window.innerWidth;
      const H = (this.o.container.clientHeight || window.innerHeight) - this.insets.top - this.insets.bottom;
      // folga para a borda do prédio e os portões
      const across = (v1 - v0) * 1.18,
        along = (u1 - u0) * 1.12;
      const mpp = Math.max(across / Math.max(200, W - 24), along / Math.max(200, H - 24));
      const lat = this.o.spec.latitude;
      // com a inclinação, um pouco mais perto (o estádio "deita" na vertical da tela)
      const zoom = Math.log2((40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * mpp)) + 0.12;
      const center = geo.toLngLat((u0 + u1) / 2, (v0 + v1) / 2);
      this.homeCam = {
        center,
        zoom,
        pitch: HOME_PITCH,
        bearing: this.o.spec.bearing,
        padding: { top: this.insets.top, bottom: this.insets.bottom, left: 0, right: 0 },
      };
    }
    this.fly(this.homeCam, animate);
  }

  /** De frente para o campo, a partir do setor: o setor embaixo, o gramado em cima. */
  private sectorCamera(sectorId: string): maplibregl.CameraOptions | null {
    const shapes = this.areas.features.filter((f) => f.properties!.kind === 'sector' && f.properties!.sector === sectorId);
    const boxes = this.areas.features.filter((f) => f.properties!.kind === 'box' && f.properties!.sector === sectorId);
    const use = shapes.length ? shapes : boxes;
    if (!use.length) return null;
    const at = centerOf(use as never);
    const c = this.data.venue.center as [number, number];
    // camarotes têm 2 a 3 m de largura: a câmera chega bem mais perto, de cima
    if (!shapes.length) return { center: at, zoom: 20.7, pitch: 0, bearing: bearingTo(at, c) };
    // lugar marcado: de cima, o setor inteiro na tela, de frente para o campo (setor embaixo)
    if (this.sector(sectorId)?.seatingRule === 'assentoMarcado') {
      // centro no número do bloco do meio (o centro de um arco cai dentro do campo)
      const pts = this.areas.features
        .filter((f) => f.properties!.kind === 'label' && f.properties!.sector === sectorId)
        .map((f) => (f.geometry as import('geojson').Point).coordinates as [number, number]);
      const mean: [number, number] = pts.length ? [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length] : at;
      const mid = pts.length ? pts.reduce((a, q) => (Math.hypot(q[0] - mean[0], q[1] - mean[1]) < Math.hypot(a[0] - mean[0], a[1] - mean[1]) ? q : a)) : at;
      const bearing = bearingTo(mid, c);
      const b = new maplibregl.LngLatBounds(mid, mid);
      for (const f of use) for (const q of (f.geometry as import('geojson').Polygon).coordinates[0]!) b.extend(q as [number, number]);
      const fit = this.map.cameraForBounds(b, { bearing, padding: { top: 16, bottom: 16, left: 12, right: 12 } });
      return { center: mid, zoom: Math.min(ZOOM.blocoIn - 0.2, (fit?.zoom as number | undefined) ?? ZOOM.setor + 0.6), pitch: 0, bearing };
    }
    return { center: [at[0] * 0.78 + c[0] * 0.22, at[1] * 0.78 + c[1] * 0.22], zoom: ZOOM.setor, pitch: 42, bearing: bearingTo(at, c) };
  }
  /** O bloco inteiro na largura da tela, de frente para o campo, quase de cima (cadeiras legíveis). */
  private blockCamera(blockId: string): maplibregl.CameraOptions | null {
    const b = this.o.spec.blocks.find((x) => x.id === blockId);
    if (!b) return null;
    const t = this.layout.tier(b.tierId);
    const mid = spanAt(b.span, 0.5);
    const r = this.layout.front(t.id, mid) + this.layout.depth(t) * 0.5;
    const p = polar(mid, r);
    const at = this.geo.toLngLat(p.u, p.v);
    const width = Math.abs(((b.span.to - b.span.from + 540) % 360) - 180) * (Math.PI / 180) * r + 6;
    const W = this.o.container.clientWidth || window.innerWidth;
    const mpp = width / Math.max(240, W - 32);
    const zoom = Math.min(ZOOM.max - 0.6, Math.log2((EARTH * Math.cos((this.o.spec.latitude * Math.PI) / 180)) / (512 * mpp)));
    return { center: at, zoom, pitch: 0, bearing: bearingTo(at, this.data.venue.center as [number, number]) };
  }

  // ───────────────────────────── 3D × plano
  /** Plano só onde se escolhe o lugar exato: setor de lugar marcado e camarotes. */
  private needsFlat(t: NavTarget) {
    if (t.level === 'estadio') return false;
    const sec = this.sector(t.sectorId);
    return !!sec && (sec.seatingRule === 'assentoMarcado' || sec.kind === 'camarote');
  }

  /** Achata (ou levanta) a arquibancada com uma animação curta e trava (ou solta) giro e inclinação. */
  private setFlat(on: boolean, animate = true) {
    if (on === this.flatMode) return;
    this.flatMode = on;
    cancelAnimationFrame(this.anim);
    const m = this.map;
    if (on) {
      m.dragRotate.disable();
      m.touchZoomRotate.disableRotation();
      m.touchPitch.disable();
    } else {
      m.dragRotate.enable();
      m.touchZoomRotate.enableRotation();
      m.touchPitch.enable();
      m.setGlobalStateProperty('flat', false);
    }
    const from = this.heightNow,
      to = on ? 0 : 1;
    const finish = () => {
      this.heightNow = to;
      m.setGlobalStateProperty('height', to);
      if (on) m.setGlobalStateProperty('flat', true);
    };
    if (!animate || this.reduced) return finish();
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / FLAT_MS);
      this.heightNow = from + (to - from) * ease(k);
      m.setGlobalStateProperty('height', this.heightNow);
      if (k < 1) this.anim = requestAnimationFrame(step);
      else finish();
    };
    this.anim = requestAnimationFrame(step);
  }

  // ───────────────────────────── níveis
  private setState(target: NavTarget) {
    const prev = this.state;
    this.state = target;
    this.applyNav();
    this.setFlat(this.needsFlat(target));
    if (target.level === 'bloco' && target.blockId) this.showSeats(target.blockId);
    else if (prev.level === 'bloco') this.hideSeats();
    if (target.level !== 'bloco' || target.sectorId !== prev.sectorId) {
      if (target.level !== 'bloco') this.mine = [];
    }
    if (prev.level !== target.level || prev.sectorId !== target.sectorId || prev.blockId !== target.blockId)
      this.o.emit({ type: 'levelChanged', target });
  }

  goTo(target: NavTarget, animate = true) {
    const cam =
      target.level === 'estadio' ? null : target.level === 'setor' ? this.sectorCamera(target.sectorId!) : this.blockCamera(target.blockId!);
    if (target.level !== 'estadio' && !cam) return;
    this.userMove = false;
    this.setState(target);
    if (target.level === 'estadio') this.home(animate);
    else this.fly(cam!, animate);
  }

  back() {
    const s = this.state;
    if (s.level === 'bloco') this.goTo({ level: 'setor', sectorId: s.sectorId });
    else if (s.level === 'setor') this.goTo({ level: 'estadio' });
    else return false;
    return true;
  }

  /** Bloco ou camarote no ponto da tela (área de toque generosa). */
  private hitAt(point: { x: number; y: number }, pad = 10) {
    const hits = this.map.queryRenderedFeatures(
      [
        [point.x - pad, point.y - pad],
        [point.x + pad, point.y + pad],
      ],
      { layers: [this.flatMode ? 'compra-blocks' : 'compra-steps'] }
    );
    // o setor em foco primeiro (blocos e camarotes de anéis diferentes se sobrepõem na tela)
    const focus = this.state.level === 'estadio' ? '' : this.state.sectorId;
    return hits.find((h) => focus && h.properties.sector === focus) ?? hits[0] ?? null;
  }

  /** Zoom contínuo: o nível acompanha a câmera; vale o que está no meio da parte visível. */
  private track() {
    const z = this.map.getZoom();
    const s = this.state;
    const p = this.map.project(this.map.getCenter());
    const hit = this.hitAt(p, 4);
    const sec = hit ? String(hit.properties.sector) : '';
    const kind = hit ? (String(hit.properties.kind) === 'step' ? 'block' : String(hit.properties.kind)) : '';
    const marked = (id: string) => this.sector(id)?.seatingRule === 'assentoMarcado';
    if (s.level === 'estadio') {
      if (z >= ZOOM.setorIn && sec && this.sellable(sec)) this.setState({ level: 'setor', sectorId: sec });
      return;
    }
    if (s.level === 'setor') {
      if (z < ZOOM.setorOut) return this.setState({ level: 'estadio' });
      if (z >= ZOOM.blocoIn && kind === 'block' && this.sellable(sec) && marked(sec))
        return this.setState({ level: 'bloco', sectorId: sec, blockId: String(hit!.properties.block) });
      if (sec && sec !== s.sectorId && this.sellable(sec)) this.setState({ level: 'setor', sectorId: sec });
      return;
    }
    if (z < ZOOM.blocoOut) return this.setState({ level: 'setor', sectorId: s.sectorId });
    if (kind === 'block' && String(hit!.properties.block) !== s.blockId && this.sellable(sec) && marked(sec))
      this.setState({ level: 'bloco', sectorId: sec, blockId: String(hit!.properties.block) });
  }

  private onTap(point: { x: number; y: number }) {
    if (this.tapSeat(point)) return;
    const hit = this.hitAt(point);
    if (!hit) return;
    const sec = String(hit.properties.sector);
    const s = this.state;
    const available = this.sellable(sec);
    if (s.level === 'estadio' || sec !== s.sectorId) {
      if (hit.properties.kind === 'box') this.o.emit({ type: 'boxTapped', boxId: String(hit.properties.box), sectorId: sec });
      this.o.emit({ type: 'sectorTapped', sectorId: sec, available });
      if (available) this.goTo({ level: 'setor', sectorId: sec });
      return;
    }
    if (hit.properties.kind === 'box') {
      this.selectBox(String(hit.properties.box));
      this.o.emit({ type: 'boxTapped', boxId: String(hit.properties.box), sectorId: sec });
      return;
    }
    if (this.sector(sec)?.seatingRule !== 'assentoMarcado') return;
    const blockId = String(hit.properties.block);
    this.o.emit({ type: 'blockTapped', blockId, sectorId: sec });
    if (!(s.level === 'bloco' && s.blockId === blockId)) this.goTo({ level: 'bloco', sectorId: sec, blockId });
  }

  /** Lugares escolhidos pelo app ("Escolher para mim", upgrade): leva até o bloco deles. */
  selectSeats(ids: string[]) {
    const blockId = ids[0]?.slice(0, ids[0].indexOf(':'));
    const block = this.o.spec.blocks.find((b) => b.id === blockId);
    if (!block) return;
    if (this.state.level !== 'bloco' || this.state.blockId !== block.id) this.goTo({ level: 'bloco', sectorId: block.sectorId, blockId: block.id });
    this.mine = ids;
    this.paintSeats();
  }

  clearSelection() {
    this.mine = [];
    this.paintSeats();
    this.map.setGlobalStateProperty('selectedSector', '');
    this.map.setGlobalStateProperty('selectedBox', '');
  }
  /** Camarote escolhido: o setor dele fica em destaque. */
  selectBox(boxId: string | null) {
    this.map.setGlobalStateProperty('selectedBox', boxId ?? '');
  }

  resize() {
    this.map.resize();
  }
}
