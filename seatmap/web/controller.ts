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
 *
 * Só a cena: a interface (breadcrumb, folhas, etiquetas) é de quem hospeda, pelas mensagens.
 */
import CameraControls from 'camera-controls';
import * as THREE from 'three';

import type { FromScene, Level, NavTarget, SectorSaleState } from './protocol';
import type { Stage } from './stage';
import { RAD } from './world';

CameraControls.install({ THREE });

const TAP_MOVE = 8;
const TAP_TIME = 300;
const LONG_PRESS = 450;
const DOUBLE_TAP = 300;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Pose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface ControllerOptions {
  emit: (msg: FromScene) => void;
  reducedMotion?: boolean;
  sectorStates?: Record<string, SectorSaleState>;
}

export class SeatMapController {
  readonly controls: CameraControls;
  state: NavTarget = { level: 'estadio' };
  private states: Record<string, SectorSaleState>;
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

  constructor(
    private stage: Stage,
    private canvas: HTMLCanvasElement,
    private o: ControllerOptions
  ) {
    this.states = o.sectorStates ?? {};
    stage.setSectorStates(this.states);
    const c = new CameraControls(stage.camera, canvas);
    c.smoothTime = 0.18;
    c.draggingSmoothTime = 0.08;
    c.dollyToCursor = true;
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
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.goTo({ level: 'estadio' }, false);
    this.loop();
  }

  // ─────────────────────────────────────────────── estado de venda e insets
  setSectorStates(states: Record<string, SectorSaleState>) {
    this.states = states;
    this.stage.setSectorStates(states);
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
      // na tela em pé o setor não cabe inteiro na largura a uma distância confortável: a câmera
      // chega perto e alto, o setor preenche a tela (os blocos ficam grandes para o dedo) e o giro
      // mostra as pontas
      const dist = THREE.MathUtils.clamp((width / 2 / Math.tan(hHalf)) * 0.42, 85, 170);
      return this.facing(a, dist, 52, -3);
    }
    if (t.level === 'bloco' && t.blockId) {
      const b = st.blockAnchor(t.blockId);
      if (!b) return null;
      const dist = THREE.MathUtils.clamp((b.width / 2 / Math.tan(hHalf)) * 1.6, 34, 110);
      return this.facing(b.point, dist, 26, 4);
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
    const box = new THREE.Box3();
    if (level === 'estadio') {
      c.minDistance = dist * 0.5;
      c.maxDistance = dist * 1.25;
      c.minPolarAngle = 6 * RAD;
      c.maxPolarAngle = 55 * RAD;
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
      box.setFromCenterAndSize(pose.target, new THREE.Vector3(140, 40, 160));
    } else {
      c.minDistance = level === 'bloco' ? 12 : dist * 0.4;
      c.maxDistance = dist * (level === 'bloco' ? 1.8 : 1.5);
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

  goTo(target: NavTarget, animate = true) {
    const pose = this.poseFor(target);
    if (!pose) return;
    const prev = this.state;
    this.state = target;
    const st = this.stage;
    st.setHighlight(null);
    st.setFocus(target.level === 'estadio' ? null : (target.sectorId ?? null));
    st.setHighlightBlock(target.level === 'bloco' ? (target.blockId ?? null) : null);
    const finish = () => {
      // devolve a câmera aos controles, já na pose final
      void this.controls.setLookAt(pose.position.x, pose.position.y, pose.position.z, pose.target.x, pose.target.y, pose.target.z, false);
      this.applyLimits(target.level, pose);
      this.controls.enabled = true;
      this.settle();
    };
    if (!animate) {
      st.camera.position.copy(pose.position);
      st.camera.lookAt(pose.target);
      finish();
    } else if (this.o.reducedMotion) {
      this.fadeTo(pose, finish);
    } else {
      this.flyTo(pose, finish);
    }
    if (prev.level !== target.level || prev.sectorId !== target.sectorId || prev.blockId !== target.blockId)
      this.o.emit({ type: 'levelChanged', target });
  }

  /** Sobe um nível (o voltar do app e do sistema). Devolve false se já está no estádio. */
  back() {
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

  private flyTo(to: Pose, done: () => void) {
    const from = this.currentPose();
    const d = from.position.distanceTo(to.position);
    // arco de drone: o ponto de controle sobe acima do meio do caminho
    const ctrl = from.position.clone().lerp(to.position, 0.5);
    ctrl.y += Math.min(120, 0.22 * d + 6);
    const duration = THREE.MathUtils.clamp(1000 + d * 1.1, 1000, 1600);
    this.controls.enabled = false;
    this.flight = { from, to, ctrl, start: performance.now(), duration, done };
  }

  private fadeTo(to: Pose, done: () => void) {
    const cv = this.canvas;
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
    }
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
  };
  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.cancelLong();
  };
  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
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

  private onTap(x: number, y: number) {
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
    this.controls.dispose();
  }
}
