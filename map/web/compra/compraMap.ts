/**
 * Mapa de compra: o mesmo mapa do Modo Maracanã (MapLibre, mesmo terreno, mesmo estádio), sem nada
 * de serviço, com as áreas de venda por cima. Fala o protocolo do mapa de compra
 * (seatmap/web/protocol.ts), o mesmo que a tela de compra já usa.
 *
 * - Abre de cima, centralizado, com o eixo maior do campo na vertical da tela; voltar ao estádio
 *   cai sempre no mesmo enquadramento.
 * - Um dedo arrasta; dois dedos aproximam, inclinam e giram (gestos do MapLibre).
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
import { StadiumLayout } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import type { CompraMapInit, FromScene, NavTarget, SectorSaleState } from '../../../seatmap/web/protocol';
import { applyStyleImages } from '../images';

type Theme = 'light' | 'dark';
type Feature = import('geojson').Feature;
type FC = import('geojson').FeatureCollection;

/** Zoom em que cada nível começa e termina (com folga para não piscar na fronteira). */
const ZOOM = { setorIn: 17.05, setorOut: 16.8, blocoIn: 18.6, blocoOut: 18.3, setor: 17.55, bloco: 19.1, max: 20.5, min: 15.3 };
const ease = (t: number) => 1 - (1 - t) ** 3;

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

  constructor(private readonly o: CompraMapOptions) {
    const t0 = performance.now();
    this.theme = o.theme;
    this.data = o.init.data as StadiumData;
    this.styles = o.init.styles as Record<Theme, StyleSpecification>;
    this.states = o.sectorStates;
    this.reduced = !!o.reducedMotion || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    this.areas = saleAreas(o.spec, new StadiumLayout(o.spec)) as unknown as FC;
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
  }
  private applyNav() {
    const s = this.state;
    this.map.setGlobalStateProperty('nav', s.level);
    this.map.setGlobalStateProperty('focus', s.level === 'estadio' ? '' : (s.sectorId ?? ''));
    const block = s.blockId ? this.o.spec.blocks.find((b) => b.id === s.blockId) : undefined;
    this.map.setGlobalStateProperty('block', block?.label ?? '');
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
      const zoom = Math.log2((40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * mpp));
      const center = geo.toLngLat((u0 + u1) / 2, (v0 + v1) / 2);
      this.homeCam = {
        center,
        zoom,
        pitch: 0,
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
    return { center: [at[0] * 0.78 + c[0] * 0.22, at[1] * 0.78 + c[1] * 0.22], zoom: ZOOM.setor, pitch: 42, bearing: bearingTo(at, c) };
  }
  private blockCamera(blockId: string): maplibregl.CameraOptions | null {
    const f = this.areas.features.find((x) => x.properties!.kind === 'block' && x.properties!.block === blockId);
    if (!f) return null;
    const at = centerOf([f] as never);
    return { center: at, zoom: ZOOM.bloco, pitch: 32, bearing: bearingTo(at, this.data.venue.center as [number, number]) };
  }

  // ───────────────────────────── níveis
  private setState(target: NavTarget) {
    const prev = this.state;
    this.state = target;
    this.applyNav();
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
      { layers: ['compra-blocks'] }
    );
    // o mais perto do dedo (blocos de anéis diferentes podem se sobrepor na tela inclinada)
    return hits[0] ?? null;
  }

  /** Zoom contínuo: o nível acompanha a câmera; vale o que está no meio da parte visível. */
  private track() {
    const z = this.map.getZoom();
    const s = this.state;
    const p = this.map.project(this.map.getCenter());
    const hit = this.hitAt(p, 4);
    const sec = hit ? String(hit.properties.sector) : '';
    const kind = hit ? String(hit.properties.kind) : '';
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
  }

  clearSelection() {
    this.map.setGlobalStateProperty('selectedSector', '');
  }
  /** Camarote escolhido: o setor dele fica em destaque. */
  selectBox(boxId: string | null) {
    const bx = boxId ? this.o.spec.boxes.find((b) => b.id === boxId) : undefined;
    this.map.setGlobalStateProperty('selectedSector', bx?.sectorId ?? '');
  }

  resize() {
    this.map.resize();
  }
}
