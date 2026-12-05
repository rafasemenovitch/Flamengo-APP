/**
 * Navegação do mapa de compra: níveis (estádio → setor → bloco), câmera cinematográfica e gestos.
 *
 * - Um dedo gira, pinça aproxima, dois dedos arrastam; cada nível tem limites (nunca por baixo do
 *   gramado, nunca de cabeça para baixo, nunca para fora do estádio).
 * - Voo entre níveis: 1,0 a 1,6 s, trajetória em arco (sobe um pouco e desce, como um drone),
 *   aceleração e frenagem suaves (easeInOutCubic). Com "reduzir movimento", troca por esmaecimento.
 * - Toque × arraste: só é toque se o dedo andou menos de 8 px e durou menos de 300 ms. Girar a
 *   câmera nunca seleciona nada.
 * - Toque longo (450 ms parado): etiqueta sem navegar. Toque duplo fora de alvo: aproxima um passo.
 * - A pinça também anda entre os níveis: aproximar além do limite entra no setor (ou no bloco) que
 *   está entre os dedos; afastar além do limite volta um nível. A passagem é um voo curto, sem salto.
 *
 * Só a cena: a interface (breadcrumb, folhas, etiquetas) é de quem hospeda, pelas mensagens.
 */
import CameraControls from 'camera-controls';
import * as THREE from 'three';

import { nearestGroup, type Availability } from '../../src/services/seatmap/occupancy';
import type { FromScene, Level, NavTarget, SectorSaleState } from './protocol';
import type { Stage } from './stage';
import { RAD, toWorld } from './world';

CameraControls.install({ THREE });

const TAP_MOVE = 8;
const TAP_TIME = 300;
const LONG_PRESS = 450;
const DOUBLE_TAP = 300;
/** Área de toque de uma cadeira: 44 pt de diâmetro em volta do dedo (mais, se a cadeira está grande na tela). */
const SEAT_RADIUS = 22;
/** Largura de uma cadeira (m), para saber o tamanho dela na tela. */
const SEAT_WIDTH = 0.5;
/**
 * Pinça entre níveis, em frações da distância de chegada de cada nível: abaixo de IN entra no
 * nível de baixo; acima de OUT volta um nível. Os limites dos controles ficam um pouco além,
 * para o gesto "empurrar" até a troca.
 */
const ZOOM = {
  estadio: { in: 0.8, min: 0.72, max: 1.25 },
  setor: { in: 0.66, out: 1.3, min: 0.55, max: 1.4 },
  /** No bloco a pinça chega até as cadeiras (distância mínima em metros). */
  bloco: { out: 1.75, minMeters: 3.2, max: 1.85 },
};
/** Uma ocupada só "responde" ao toque se o dedo caiu praticamente em cima dela. */
const OCCUPIED_RADIUS = 10;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Pose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  /** Lente (graus); ausente = a lente padrão da cena. */
  fov?: number;
}

const BASE_FOV = 34;
const SEAT_FOV = 62;

export interface ControllerOptions {
  emit: (msg: FromScene) => void;
  reducedMotion?: boolean;
  sectorStates?: Record<string, SectorSaleState>;
  availability?: Availability;
}

export class SeatMapController {
  readonly controls: CameraControls;
  state: NavTarget = { level: 'estadio' };
  private states: Record<string, SectorSaleState>;
  private av?: Availability;
  private quantity = 1;
  private selected: string[] = [];
  /** Vista do lugar aberta (cadeira ou camarote) e a pose do bloco para voltar. */
  private view?: { seatId?: string; boxId?: string; back: Pose };
  private selectedBox: string | null = null;
  private insets = { top: 0, bottom: 0 };
  private flight?: { from: Pose; to: Pose; ctrl: THREE.Vector3; start: number; duration: number; done: () => void };
  private last = performance.now();
  private moving = false;
  private settleTimer = 0;
  private raf = 0;
  private disposed = false;
  // gestos
  private pointers = new Map<number, { x: number; y: number; t: number }>();
  private multi = false;
  private longTimer = 0;
  private longFired = false;
  private lastTap?: { x: number; y: number; t: number };
  /** Pinça ou roda em curso: onde (tela) e até quando conta como gesto de zoom. */
  private zoomAt = { x: 0, y: 0 };
  private zoomUntil = 0;
  /** Depois de uma troca de nível pela pinça, só um gesto novo troca de novo. */
  private zoomLock = false;
  /** Distância de chegada do nível atual (base dos limites da pinça). */
  private levelDist = 1;

  constructor(
    private stage: Stage,
    private canvas: HTMLCanvasElement,
    private o: ControllerOptions
  ) {
    this.states = o.sectorStates ?? {};
    this.av = o.availability;
    stage.setSectorStates(this.states);
    const c = new CameraControls(stage.camera, canvas);
    c.smoothTime = 0.18;
    c.draggingSmoothTime = 0.08;
    c.dollyToCursor = true;
    // pinça mais responsiva: um gesto de dedos leva de um nível ao outro
    c.dollySpeed = 1.6;
    c.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
    c.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    c.touches.three = CameraControls.ACTION.NONE;
    c.mouseButtons.left = CameraControls.ACTION.ROTATE;
    c.mouseButtons.right = CameraControls.ACTION.TRUCK;
    c.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    this.controls = c;

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // sem o "clique" sintético que o navegador gera no fim do toque: ele cairia na interface que
    // acabou de aparecer embaixo do dedo (o card da cadeira, por exemplo)
    canvas.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });

    this.goTo({ level: 'estadio' }, false);
    this.loop();
  }

  // ─────────────────────────────────────────────── estado de venda e insets
  setSectorStates(states: Record<string, SectorSaleState>) {
    this.states = states;
    this.stage.setSectorStates(states);
  }
  setAvailability(av: Availability) {
    this.av = av;
    this.stage.parts?.seats.setAvailability(av);
    this.stage.requestRender();
  }
  setQuantity(n: number) {
    this.quantity = Math.max(1, Math.min(4, Math.round(n)));
  }
  /** Seleção vinda do app ("Escolher para mim", upgrade): voa até o bloco e acende as cadeiras. */
  selectSeats(ids: string[]) {
    const blockId = ids[0]?.slice(0, ids[0].indexOf(':'));
    const block = this.stage.spec?.blocks.find((b) => b.id === blockId);
    if (!block) return;
    this.selected = ids;
    if (this.state.level !== 'bloco' || this.state.blockId !== block.id) this.goTo({ level: 'bloco', sectorId: block.sectorId, blockId: block.id });
    else {
      this.stage.parts?.seats.setSelected(ids);
      this.reveal(ids);
    }
  }
  clearSelection() {
    this.selected = [];
    this.stage.parts?.seats.setSelected([]);
    this.selectBox(null);
  }
  selectBox(boxId: string | null) {
    this.selectedBox = boxId;
    this.stage.parts?.structure.highlightBox(boxId);
    this.stage.requestRender();
  }
  setInsets(top: number, bottom: number) {
    this.insets = { top, bottom };
    if (this.state.level === 'estadio' && !this.flight) this.goTo(this.state, false);
  }
  setReducedMotion(on: boolean) {
    this.o.reducedMotion = on;
  }

  // ─────────────────────────────────────────────── níveis
  private poseFor(t: NavTarget): Pose | null {
    const st = this.stage;
    const cam = st.camera;
    const hHalf = Math.atan(Math.tan((cam.fov / 2) * RAD) * cam.aspect);
    if (t.level === 'estadio') {
      return st.frame({ elevation: 62, phi: 180, margin: 0.02, topInset: this.insets.top, bottomInset: this.insets.bottom }, false);
    }
    if (t.level === 'setor' && t.sectorId) {
      const a = st.sectorAnchor(t.sectorId);
      if (!a) return null;
      const width = st.sectorWidth(t.sectorId);
      // camarotes: baixo e de frente para o vidro (de cima só se vê o teto)
      if (st.spec?.sectors.find((x) => x.id === t.sectorId)?.kind === 'camarote')
        {
        const pose = this.facing(a, THREE.MathUtils.clamp((width / 2 / Math.tan(hHalf)) * 0.2, 40, 80), 20, 0);
        // o alvo fica na altura dos camarotes (não puxado para baixo): a câmera olha para dentro deles
        const lift = a.y - pose.target.y;
        pose.target.y += lift;
        pose.position.y += lift;
        return pose;
      }
      // na tela em pé o setor não cabe inteiro na largura a uma distância confortável: a câmera
      // chega perto e alto, o setor preenche a tela (os blocos ficam grandes para o dedo) e o giro
      // mostra as pontas
      const dist = THREE.MathUtils.clamp((width / 2 / Math.tan(hHalf)) * 0.42, 85, 170);
      return this.facing(a, dist, 52, -3);
    }
    if (t.level === 'bloco' && t.blockId) {
      const b = st.blockAnchor(t.blockId);
      if (!b) return null;
      // perto: as cadeiras do bloco já aparecem uma a uma; a pinça chega até a cadeira
      const dist = THREE.MathUtils.clamp((b.width / 2 / Math.tan(hHalf)) * 0.45, 26, 48);
      return this.facing(b.point, dist, 30, 2);
    }
    return null;
  }

  /**
   * Câmera do lado do campo, de frente para o ponto, na inclinação pedida (graus). `toPitch`
   * (m) puxa o alvo para o campo: a arquibancada fica no alto da tela e a borda do campo embaixo.
   */
  private facing(point: THREE.Vector3, dist: number, elevation: number, toPitch = 0): Pose {
    const toCenter = new THREE.Vector3(-point.x, 0, -point.z).normalize();
    const e = elevation * RAD;
    const dir = toCenter.clone().multiplyScalar(Math.cos(e)).add(new THREE.Vector3(0, Math.sin(e), 0));
    const target = point.clone().addScaledVector(toCenter, toPitch);
    target.y = Math.max(0, target.y * 0.8);
    return { position: target.clone().addScaledVector(dir, dist), target };
  }

  /** Limites de cada nível (distância, inclinação, giro e área do alvo). */
  private applyLimits(level: Level, pose: Pose) {
    const c = this.controls;
    const dist = pose.position.distanceTo(pose.target);
    this.levelDist = dist;
    const box = new THREE.Box3();
    if (level === 'estadio') {
      c.minDistance = dist * ZOOM.estadio.min;
      c.maxDistance = dist * ZOOM.estadio.max;
      c.minPolarAngle = 6 * RAD;
      c.maxPolarAngle = 55 * RAD;
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
      box.setFromCenterAndSize(pose.target, new THREE.Vector3(140, 40, 160));
    } else {
      c.minDistance = level === 'bloco' ? ZOOM.bloco.minMeters : dist * ZOOM.setor.min;
      c.maxDistance = dist * (level === 'bloco' ? ZOOM.bloco.max : ZOOM.setor.max);
      c.minPolarAngle = (level === 'bloco' ? 40 : 30) * RAD;
      c.maxPolarAngle = 84 * RAD;
      // gira até ~55° para cada lado da vista de frente: o setor nunca some de vista
      const az = c.azimuthAngle;
      c.minAzimuthAngle = az - 0.95;
      c.maxAzimuthAngle = az + 0.95;
      box.setFromCenterAndSize(pose.target, level === 'bloco' ? new THREE.Vector3(60, 30, 60) : new THREE.Vector3(150, 50, 150));
    }
    box.min.y = Math.max(box.min.y, 0);
    c.setBoundary(box);
  }

  goTo(target: NavTarget, animate = true, gentle = false) {
    const pose = this.poseFor(target);
    if (!pose) return;
    const prev = this.state;
    this.state = target;
    const st = this.stage;
    st.setHighlight(null);
    st.setFocus(target.level === 'estadio' ? null : (target.sectorId ?? null));
    st.setHighlightBlock(target.level === 'bloco' ? (target.blockId ?? null) : null);
    if (this.view) this.leaveSeatView();
    if (target.level !== 'bloco') this.hideSeats();
    if (target.level === 'estadio' || target.sectorId !== prev.sectorId) this.selectBox(null);
    void this.controls.setFocalOffset(0, 0, 0, false);
    const finish = () => {
      // devolve a câmera aos controles, já na pose final
      void this.controls.setLookAt(pose.position.x, pose.position.y, pose.position.z, pose.target.x, pose.target.y, pose.target.z, false);
      this.applyLimits(target.level, pose);
      this.controls.enabled = true;
      // chegou ao bloco: as cadeiras de verdade entram fileira a fileira
      if (target.level === 'bloco' && target.blockId) this.showSeats(target.blockId);
      this.settle();
    };
    if (!animate) {
      st.camera.position.copy(pose.position);
      st.camera.lookAt(pose.target);
      finish();
    } else if (this.o.reducedMotion) {
      this.fadeTo(pose, finish);
    } else {
      this.flyTo(pose, finish, gentle);
    }
    if (prev.level !== target.level || prev.sectorId !== target.sectorId || prev.blockId !== target.blockId)
      this.o.emit({ type: 'levelChanged', target });
  }

  /**
   * Leva as cadeiras escolhidas para o terço de cima da tela (o card do app ocupa a parte de baixo),
   * deslocando a vista sem girar a câmera.
   */
  reveal(seatIds: string[], ndcY = 0.42) {
    const seats = this.stage.parts?.seats;
    if (!seats || !seatIds.length) return;
    const pts = seatIds.map((id) => seats.worldOf(id)).filter((p): p is THREE.Vector3 => !!p);
    if (!pts.length) return;
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const cam = this.stage.camera;
    const y0 = c.clone().project(cam).y;
    const dist = cam.position.distanceTo(c);
    const dy = (ndcY - y0) * Math.tan((cam.fov / 2) * RAD) * dist;
    const off = new THREE.Vector3();
    this.controls.getFocalOffset(off);
    void this.controls.setFocalOffset(off.x, off.y + dy, off.z, true);
  }

  /** Blocos vizinhos no mesmo anel (aparecem com cadeiras junto do escolhido). */
  private neighbors(blockId: string) {
    const spec = this.stage.spec!;
    const b = spec.blocks.find((x) => x.id === blockId);
    if (!b) return [];
    const near = (a: number, c: number) => Math.abs(((a - c + 540) % 360) - 180) < 0.05;
    return spec.blocks.filter((o) => o.tierId === b.tierId && o.id !== b.id && (near(o.span.from, b.span.to) || near(o.span.to, b.span.from))).map((o) => o.id);
  }

  private showSeats(blockId: string) {
    const seats = this.stage.parts?.seats;
    if (!seats || !this.av) return;
    const ids = [blockId, ...this.neighbors(blockId)];
    if (seats.blockIds.join() !== ids.join()) {
      seats.show(ids, this.av, !this.o.reducedMotion);
      this.stage.setHiddenBlocks(ids);
    }
    seats.setSelected(this.selected);
    if (this.selected.length) this.reveal(this.selected);
  }
  private hideSeats() {
    this.stage.parts?.seats.clear();
    this.stage.setHiddenBlocks([]);
  }

  /** Olho de quem está sentado: 1,15 m acima do piso, olhando o centro do campo. */
  private seatEye(seatId: string) {
    const spec = this.stage.spec!,
      layout = this.stage.layout!;
    const blockId = seatId.slice(0, seatId.indexOf(':'));
    const block = spec.blocks.find((b) => b.id === blockId);
    const s = block && layout.seats(block).find((x) => x.id === seatId);
    if (!s) return null;
    const eye = toWorld(s.u, s.v, s.h + 1.15);
    return { eye, target: new THREE.Vector3(0, 0, 0) };
  }

  /** Foto do ponto de vista (cadeira ou camarote), para o card "Sua vista". */
  captureView(kind: 'seat' | 'box', id: string) {
    const v = kind === 'seat' ? this.seatEye(id) : this.stage.parts?.structure.boxEye(id);
    if (!v) return null;
    return this.stage.captureView(v.eye, v.target);
  }

  /** Vista do lugar em tela cheia, em 3D: a câmera vai ao olho do torcedor e dá para olhar em volta. */
  openSeatView(kind: 'seat' | 'box', id: string) {
    const v = kind === 'seat' ? this.seatEye(id) : this.stage.parts?.structure.boxEye(id);
    if (!v) return;
    const back = { ...this.currentPose(), fov: this.stage.camera.fov };
    void this.controls.setFocalOffset(0, 0, 0, false);
    this.view = kind === 'seat' ? { seatId: id, back } : { boxId: id, back };
    const dir = v.target.clone().sub(v.eye).normalize();
    // alvo a 1 m do olho: girar em volta dele é virar a cabeça
    const pose: Pose = { position: v.eye, target: v.eye.clone().addScaledVector(dir, 1), fov: SEAT_FOV };
    this.stage.setSkyVisible(true);
    this.stage.camera.layers.disable(2);
    const done = () => {
      this.stage.setNear(0.25);
      const c = this.controls;
      void c.setLookAt(pose.position.x, pose.position.y, pose.position.z, pose.target.x, pose.target.y, pose.target.z, false);
      c.minDistance = c.maxDistance = 1;
      c.minPolarAngle = 55 * RAD;
      c.maxPolarAngle = 112 * RAD;
      const az = c.azimuthAngle;
      c.minAzimuthAngle = az - 1.2;
      c.maxAzimuthAngle = az + 1.2;
      c.setBoundary();
      // arrastar "pega" a vista (sentido natural de olhar em volta)
      c.azimuthRotateSpeed = -0.35;
      c.polarRotateSpeed = -0.35;
      c.touches.two = CameraControls.ACTION.NONE;
      c.mouseButtons.wheel = CameraControls.ACTION.NONE;
      c.mouseButtons.right = CameraControls.ACTION.NONE;
      c.enabled = true;
      this.settle();
    };
    this.stage.setNear(0.25);
    if (this.o.reducedMotion) this.fadeTo(pose, done);
    else this.flyTo(pose, done);
    this.o.emit({ type: 'seatViewOpened', kind, id });
  }

  /** Sai da vista do lugar sem voar (usado quando outra navegação começa). */
  private leaveSeatView() {
    const c = this.controls;
    c.azimuthRotateSpeed = 1;
    c.polarRotateSpeed = 1;
    c.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    c.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    c.mouseButtons.right = CameraControls.ACTION.TRUCK;
    this.stage.setSkyVisible(false);
    this.stage.setNear(2);
    this.stage.camera.layers.enable(2);
    this.view = undefined;
  }

  /** Fecha a vista do lugar e volta voando para onde estava. */
  closeSeatView() {
    const v = this.view;
    if (!v) return;
    this.leaveSeatView();
    const level = this.state.level;
    const done = () => {
      void this.controls.setLookAt(v.back.position.x, v.back.position.y, v.back.position.z, v.back.target.x, v.back.target.y, v.back.target.z, false);
      const pose = this.poseFor(this.state) ?? v.back;
      this.applyLimits(level, pose);
      this.controls.enabled = true;
      this.settle();
    };
    if (this.o.reducedMotion) this.fadeTo(v.back, done);
    else this.flyTo(v.back, done);
    this.o.emit({ type: 'seatViewClosed' });
  }

  /** Sobe um nível (o voltar do app e do sistema). Devolve false se já está no estádio. */
  back() {
    if (this.view) {
      this.closeSeatView();
      return true;
    }
    const s = this.state;
    if (s.level === 'bloco') this.goTo({ level: 'setor', sectorId: s.sectorId });
    else if (s.level === 'setor') this.goTo({ level: 'estadio' });
    else return false;
    return true;
  }

  // ─────────────────────────────────────────────── voo
  private currentPose(): Pose {
    const target = new THREE.Vector3();
    this.controls.getTarget(target);
    return { position: this.stage.camera.position.clone(), target };
  }

  private flyTo(to: Pose, done: () => void, gentle = false) {
    const from = this.currentPose();
    const d = from.position.distanceTo(to.position);
    // arco de drone: o ponto de controle sobe acima do meio do caminho. Pela pinça, o voo continua
    // o gesto: quase reto e mais curto
    const ctrl = from.position.clone().lerp(to.position, 0.5);
    ctrl.y += gentle ? Math.min(20, 0.05 * d) : Math.min(120, 0.22 * d + 6);
    const duration = gentle ? THREE.MathUtils.clamp(650 + d * 0.8, 650, 1000) : THREE.MathUtils.clamp(1000 + d * 1.1, 1000, 1600);
    this.controls.enabled = false;
    from.fov = this.stage.camera.fov;
    to.fov ??= BASE_FOV;
    this.flight = { from, to, ctrl, start: performance.now(), duration, done };
  }

  private fadeTo(to: Pose, done: () => void) {
    const cv = this.canvas;
    this.stage.camera.fov = to.fov ?? BASE_FOV;
    this.stage.camera.updateProjectionMatrix();
    cv.style.transition = 'opacity 100ms linear';
    cv.style.opacity = '0';
    window.setTimeout(() => {
      this.stage.camera.position.copy(to.position);
      this.stage.camera.lookAt(to.target);
      done();
      this.stage.renderNow();
      cv.style.opacity = '1';
    }, 110);
  }

  private stepFlight(now: number) {
    const f = this.flight!;
    const t = Math.min(1, (now - f.start) / f.duration);
    const k = easeInOutCubic(t);
    // Bézier quadrática na posição; alvo em linha reta, com a mesma curva de tempo
    const a = f.from.position.clone().lerp(f.ctrl, k),
      b = f.ctrl.clone().lerp(f.to.position, k);
    const pos = a.lerp(b, k);
    const tgt = f.from.target.clone().lerp(f.to.target, k);
    this.stage.camera.position.copy(pos);
    this.stage.camera.lookAt(tgt);
    if (f.from.fov !== undefined && f.to.fov !== undefined && f.from.fov !== f.to.fov) {
      this.stage.camera.fov = f.from.fov + (f.to.fov - f.from.fov) * k;
      this.stage.camera.updateProjectionMatrix();
    }
    if (t >= 1) {
      this.flight = undefined;
      f.done();
    }
  }

  // ─────────────────────────────────────────────── laço: desenha só quando algo mexe
  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    let changed = false;
    if (this.flight) {
      this.stepFlight(now);
      changed = true;
    } else {
      changed = this.controls.update(dt);
      if (changed && now < this.zoomUntil) this.zoomAcross();
    }
    if (this.stage.parts?.seats.update(now)) changed = true;
    if (changed) {
      this.moving = true;
      this.stage.renderNow(true);
      this.settle();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  /** Quando a câmera para, um desenho com a qualidade cheia. */
  private settle() {
    window.clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      if (this.flight) return;
      this.moving = false;
      this.stage.renderNow(false);
    }, 140);
  }

  // ─────────────────────────────────────────────── gestos
  private onDown = (e: PointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    // um toque novo apaga o destaque deixado por um toque longo (setor no estádio, bloco no setor)
    if (this.state.level === 'estadio') this.stage.setHighlight(null);
    if (this.state.level === 'setor') this.stage.setHighlightBlock(null);
    if (this.pointers.size > 1) {
      this.multi = true;
      this.cancelLong();
      return;
    }
    this.multi = false;
    this.longFired = false;
    if (this.flight) return;
    this.longTimer = window.setTimeout(() => this.onLongPress(e.clientX, e.clientY), LONG_PRESS);
  };
  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_MOVE) this.cancelLong();
    if (this.pointers.size >= 2) {
      // pinça: o ponto entre os dedos é para onde se aproxima (e qual setor ou bloco entra)
      const now = new Map(this.pointers);
      now.set(e.pointerId, { x: e.clientX, y: e.clientY, t: 0 });
      const pts = [...now.values()].slice(0, 2);
      this.zoomAt = { x: (pts[0]!.x + pts[1]!.x) / 2, y: (pts[0]!.y + pts[1]!.y) / 2 };
      this.zoomUntil = performance.now() + 250;
    }
  };
  private onWheel = (e: WheelEvent) => {
    this.zoomAt = { x: e.clientX, y: e.clientY };
    // a roda não tem "soltar os dedos": um gesto novo é uma pausa de 350 ms
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => (this.zoomLock = false), 350);
    this.zoomUntil = performance.now() + 250;
  };
  private wheelTimer = 0;
  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (!this.pointers.size) this.zoomLock = false;
    this.cancelLong();
  };
  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!this.pointers.size) this.zoomLock = false;
    this.cancelLong();
    if (this.longFired) {
      this.longFired = false;
      this.o.emit({ type: 'longPressEnded' });
      return;
    }
    if (!p || this.multi || this.flight) return;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    const dt = performance.now() - p.t;
    if (moved > TAP_MOVE || dt > TAP_TIME) return;
    this.onTap(e.clientX, e.clientY);
  };
  private cancelLong() {
    window.clearTimeout(this.longTimer);
  }

  private ndc(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 };
  }
  private pickAt(x: number, y: number) {
    const n = this.ndc(x, y);
    return this.stage.pick(n.x, n.y);
  }
  private saleState(sectorId: string): SectorSaleState {
    return this.states[sectorId] ?? 0;
  }

  /**
   * Pinça (ou roda) passou do limite do nível: troca de nível sem parar o movimento. Aproximar entra
   * no setor ou bloco que está entre os dedos; afastar volta um nível.
   */
  private zoomAcross() {
    if (this.zoomLock || this.view || this.flight) return;
    const s = this.state;
    const ratio = this.controls.distance / this.levelDist;
    const go = (t: NavTarget) => {
      this.zoomLock = true;
      this.zoomUntil = 0;
      this.goTo(t, true, true);
    };
    if (s.level === 'estadio' && ratio < ZOOM.estadio.in) {
      const hit = this.pickAt(this.zoomAt.x, this.zoomAt.y);
      const sector = hit && this.stage.spec!.sectors.find((z) => z.id === hit.sectorId);
      if (hit && sector?.purchasable && this.saleState(hit.sectorId) === 0) {
        this.o.emit({ type: 'sectorTapped', sectorId: hit.sectorId, available: true });
        go({ level: 'setor', sectorId: hit.sectorId });
      }
      return;
    }
    if (s.level === 'setor') {
      if (ratio > ZOOM.setor.out) return go({ level: 'estadio' });
      if (ratio < ZOOM.setor.in) {
        const hit = this.pickAt(this.zoomAt.x, this.zoomAt.y);
        const sector = this.stage.spec!.sectors.find((z) => z.id === s.sectorId);
        if (hit?.kind === 'block' && hit.blockId && hit.sectorId === s.sectorId && sector?.seatingRule === 'assentoMarcado') {
          this.o.emit({ type: 'blockTapped', blockId: hit.blockId, sectorId: hit.sectorId });
          go({ level: 'bloco', sectorId: hit.sectorId, blockId: hit.blockId });
        }
      }
      return;
    }
    if (s.level === 'bloco' && ratio > ZOOM.bloco.out) go({ level: 'setor', sectorId: s.sectorId });
  }

  private onTap(x: number, y: number) {
    if (this.view) return;
    if (this.state.level === 'bloco' && this.tapSeat(x, y)) return;
    if (this.state.level === 'setor' && this.tapBox(x, y)) return;
    const hit = this.pickAt(x, y);
    const s = this.state;
    const spec = this.stage.spec!;
    const now = performance.now();
    // toque duplo (fora de alvo navegável): aproxima um passo
    if (this.lastTap && now - this.lastTap.t < DOUBLE_TAP && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 30) {
      this.lastTap = undefined;
      const dist = this.controls.distance;
      void this.controls.dolly(dist * 0.32, true);
      return;
    }
    if (!hit) {
      this.lastTap = { x, y, t: now };
      return;
    }
    const sector = spec.sectors.find((z) => z.id === hit.sectorId)!;
    const available = this.saleState(hit.sectorId) === 0 && sector.purchasable;
    if (s.level === 'estadio' || (s.level === 'setor' && hit.sectorId !== s.sectorId) || (s.level === 'bloco' && hit.sectorId !== s.sectorId)) {
      // nível estádio (ou outro setor): só setores à venda levam ao nível setor
      if (hit.kind === 'box') this.o.emit({ type: 'boxTapped', boxId: hit.boxId, sectorId: hit.sectorId });
      this.o.emit({ type: 'sectorTapped', sectorId: hit.sectorId, available });
      if (available) this.goTo({ level: 'setor', sectorId: hit.sectorId });
      else this.lastTap = { x, y, t: now };
      return;
    }
    // dentro do setor: blocos só em setor com assento marcado
    if (hit.kind === 'block' && hit.blockId && sector.seatingRule === 'assentoMarcado') {
      this.o.emit({ type: 'blockTapped', blockId: hit.blockId, sectorId: hit.sectorId });
      if (!(s.level === 'bloco' && s.blockId === hit.blockId)) this.goTo({ level: 'bloco', sectorId: hit.sectorId, blockId: hit.blockId });
      return;
    }
    if (hit.kind === 'box') {
      this.o.emit({ type: 'boxTapped', boxId: hit.boxId, sectorId: hit.sectorId });
      return;
    }
    this.lastTap = { x, y, t: now };
  }

  /** Toque no nível bloco: a cadeira livre mais perto do dedo (ou o aviso de ocupada). */
  private tapSeat(x: number, y: number) {
    const seats = this.stage.parts?.seats;
    if (!seats || !this.av || !seats.seats.length) return false;
    const r = this.canvas.getBoundingClientRect();
    // de perto a cadeira ocupa muitos pontos na tela: a área de toque cresce junto
    const cam = this.stage.camera;
    const seatPx = (SEAT_WIDTH / (2 * Math.tan((cam.fov / 2) * RAD) * Math.max(1, this.controls.distance))) * r.height;
    const radius = Math.max(SEAT_RADIUS, seatPx * 0.7);
    const { any, free } = seats.nearest(cam, r.width, r.height, x - r.left, y - r.top, radius);
    if (!any || any.dist > radius * 2) return false;
    const occ = Math.max(OCCUPIED_RADIUS, radius * 0.45);
    if (!free || (any.state !== 0 && any.dist < occ && free.dist > occ * 2)) {
      if (any.state !== 0) this.o.emit({ type: 'seatUnavailableTapped', seatId: any.seat.id, x: x - r.left, y: y - r.top });
      return true;
    }
    const spec = this.stage.spec!;
    const group = nearestGroup(this.stage.layout!, this.av, spec, free.seat.id, this.quantity) ?? [free.seat];
    this.selected = group.map((s) => s.id);
    seats.setSelected(this.selected);
    // cadeira num bloco vizinho: o bloco atual passa a ser ele (sem mexer a câmera)
    if (free.seat.blockId !== this.state.blockId) {
      const b = spec.blocks.find((z) => z.id === free.seat.blockId)!;
      this.state = { level: 'bloco', sectorId: b.sectorId, blockId: b.id };
      this.stage.setHighlightBlock(b.id);
      this.o.emit({ type: 'levelChanged', target: this.state });
    }
    this.o.emit({ type: 'seatTapped', seatId: free.seat.id, seatIds: this.selected, partial: group.length < this.quantity });
    this.reveal(this.selected);
    this.stage.requestRender();
    return true;
  }

  /** Toque num camarote, dentro de um setor de camarotes: acende e avisa o app. */
  private tapBox(x: number, y: number) {
    const hit = this.pickAt(x, y);
    const spec = this.stage.spec!;
    const here = spec.sectors.find((z) => z.id === this.state.sectorId);
    if (!hit || hit.kind !== 'box' || here?.kind !== 'camarote') return false;
    // camarotes do mesmo lado (nível 2 e 3) formam uma área só: o toque escolhe o camarote
    if (hit.sectorId !== this.state.sectorId) {
      this.state = { level: 'setor', sectorId: hit.sectorId };
      this.stage.setFocus(hit.sectorId);
      this.o.emit({ type: 'levelChanged', target: this.state });
    }
    this.selectBox(hit.boxId);
    this.o.emit({ type: 'boxTapped', boxId: hit.boxId, sectorId: hit.sectorId });
    return true;
  }

  private onLongPress(x: number, y: number) {
    if (this.flight || this.multi) return;
    const hit = this.pickAt(x, y);
    if (!hit) return;
    this.longFired = true;
    const r = this.canvas.getBoundingClientRect();
    const px = x - r.left,
      py = y - r.top;
    // no estádio a etiqueta é do setor; dentro do setor, do bloco (ou do camarote)
    if (hit.kind === 'box' && this.state.level !== 'estadio')
      this.o.emit({ type: 'longPressed', kind: 'box', id: hit.boxId, sectorId: hit.sectorId, x: px, y: py });
    else if (this.state.level !== 'estadio' && hit.kind === 'block' && hit.blockId && hit.sectorId === this.state.sectorId) {
      this.o.emit({ type: 'longPressed', kind: 'block', id: hit.blockId, sectorId: hit.sectorId, x: px, y: py });
      if (this.state.level === 'setor') this.stage.setHighlightBlock(hit.blockId);
    }
    else this.o.emit({ type: 'longPressed', kind: 'sector', id: hit.sectorId, sectorId: hit.sectorId, x: px, y: py });
    this.stage.setHighlight(this.state.level === 'estadio' ? hit.sectorId : null);
  }

  /** Se a câmera está mexendo (para o app esconder etiquetas, por exemplo). */
  get isMoving() {
    return this.moving || !!this.flight;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('wheel', this.onWheel);
    window.clearTimeout(this.wheelTimer);
    this.controls.dispose();
  }
}
