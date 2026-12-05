/**
 * O palco do mapa de compra: monta a cena a partir da especificação, cuida do renderer (ACES,
 * sRGB, sombra assada), dos perfis de qualidade, do pós-processamento e do desenho sob demanda
 * (a cena é estática: só desenha quando algo muda).
 *
 * O canvas é transparente: o fundo é o do tema do app (quem hospeda a cena pinta a cor), e a
 * esplanada se dissolve nele pelo alfa.
 *
 * Sem React e sem nada da WebView: o mesmo código roda na página de dev e, na fase 5, no app.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { StadiumLayout, spanAt } from '../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../src/services/seatmap/types';
import { buildBowl, type BowlBuild } from './generator/bowl';
import { buildPitch, type PitchBuild } from './generator/pitch';
import { buildRoof, type RoofBuild } from './generator/roof';
import { buildShell, type ShellBuild } from './generator/shell';
import { buildStructure, type StructureBuild } from './generator/structure';
import { createLighting, type LightingName, type LightingRig } from './lighting';
import { resolveQuality, type Quality, type QualityName } from './quality';
import { RAD, polarWorld } from './world';

export type ThemeName = 'escuro' | 'claro';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  quality: QualityName;
  lighting: LightingName;
  theme: ThemeName;
  /** Data e hora do jogo (posição do sol). */
  matchDate: Date;
}

export interface StageStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  buildMs: number;
}

export interface Framing {
  /** Inclinação da câmera (graus acima do horizonte) e de que lado ela olha (φ). */
  elevation: number;
  phi: number;
  /** Margem livre em volta do estádio (fração da tela) e espaço coberto embaixo (folha). */
  margin?: number;
  bottomInset?: number;
  topInset?: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  quality: Quality;
  lighting: LightingName;
  theme: ThemeName;
  spec?: StadiumSpec;
  layout?: StadiumLayout;
  parts?: { bowl: BowlBuild; shell: ShellBuild; structure: StructureBuild; pitch: PitchBuild; roof?: RoofBuild };
  rig?: LightingRig;
  readonly target = new THREE.Vector3();
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private gtao?: GTAOPass;
  private pending = false;
  private disposed = false;
  stats: StageStats = { drawCalls: 0, triangles: 0, geometries: 0, textures: 0, buildMs: 0 };
  onRender?: (s: StageStats) => void;

  constructor(private o: StageOptions) {
    this.quality = resolveQuality(o.quality);
    this.lighting = o.lighting;
    this.theme = o.theme;
    this.renderer = new THREE.WebGLRenderer({
      canvas: o.canvas,
      antialias: !this.quality.post,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // a cena é estática: a sombra é calculada só quando a luz muda
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(34, 1, 2, 4000);
    this.resize();
  }

  load(spec: StadiumSpec) {
    const t0 = performance.now();
    this.spec = spec;
    this.layout = new StadiumLayout(spec);
    const q = this.quality;
    const bowl = buildBowl(spec, this.layout, q);
    const shell = buildShell(spec, this.layout);
    const structure = buildStructure(spec, this.layout);
    const pitch = buildPitch(spec, this.renderer.capabilities.getMaxAnisotropy());
    const roof = spec.scene.roof && spec.roof ? buildRoof(spec, q) : undefined;
    this.scene.add(bowl.group, shell.group, structure.group, pitch.group);
    if (roof) this.scene.add(roof.group);
    this.parts = { bowl, shell, structure, pitch, roof };

    this.rig = createLighting({
      scene: this.scene,
      renderer: this.renderer,
      matchDate: this.o.matchDate,
      latitude: spec.latitude,
      longitude: spec.longitude,
      bearing: spec.bearing,
      shadowMapSize: q.shadowMapSize,
      shadowRadius: shell.envelope.maxRadius + 60,
      floodPositions: shell.floodPositions,
      onEmissive: (night) => this.setEmissive(night),
    });
    this.setupPost();
    this.rig.apply(this.lighting);
    this.stats.buildMs = Math.round(performance.now() - t0);
    this.requestRender();
  }

  private setEmissive(night: boolean) {
    const p = this.parts;
    if (!p) return;
    p.shell.floodFaces.emissiveIntensity = night ? 1.8 : 0;
    p.structure.glass.emissiveIntensity = night ? 0.7 : 0;
    p.pitch.ledMaterial.emissiveIntensity = night ? 0.55 : 0.18;
    if (p.roof) {
      (p.roof.membrane.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 0.3 : 0;
      (p.roof.floodStrip.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 6 : 0;
    }
    if (this.bloom) {
      this.bloom.strength = night ? 0.14 : 0.05;
      this.bloom.radius = night ? 0.25 : 0.4;
      this.bloom.threshold = night ? 0.92 : 0.97;
    }
  }

  private setupPost() {
    this.composer?.dispose();
    this.composer = undefined;
    this.bloom = undefined;
    this.gtao = undefined;
    if (!this.quality.post) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.quality.msaa });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera, undefined, new THREE.Color(0x000000), 0));
    const gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
    gtao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.6, thickness: 2, scale: 1, samples: 12 });
    gtao.blendIntensity = 0.85;
    composer.addPass(gtao);
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.08, 0.6, 0.97);
    // o bloom soma só a cor: o alfa (onde a esplanada se dissolve no fundo do tema) fica intacto
    const bm = (bloom as unknown as { blendMaterial: THREE.ShaderMaterial }).blendMaterial;
    bm.blending = THREE.CustomBlending;
    bm.blendSrc = THREE.OneFactor;
    bm.blendDst = THREE.OneFactor;
    bm.blendSrcAlpha = THREE.ZeroFactor;
    bm.blendDstAlpha = THREE.OneFactor;
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloom = bloom;
    this.gtao = gtao;
  }

  setLighting(name: LightingName) {
    this.lighting = name;
    this.rig?.apply(name);
    this.requestRender();
  }

  /** O tema muda só o fundo (pintado por quem hospeda a cena); a cena continua a mesma. */
  setTheme(name: ThemeName) {
    this.theme = name;
    this.requestRender();
  }

  /** Destaca um setor com a cor de seleção do app (null limpa). */
  setHighlight(sectorId: string | null) {
    const spec = this.spec;
    if (!spec || !this.parts) return;
    const idx = sectorId ? spec.sectors.findIndex((s) => s.id === sectorId) : -1;
    for (const m of this.parts.bowl.tiers.values()) {
      const u = (m.material as THREE.Material).userData.uniforms as { uHighlight: { value: number } } | undefined;
      if (u) u.uHighlight.value = idx;
    }
    this.requestRender();
  }

  /** Ponto do setor para ancorar a etiqueta: meio da faixa dos blocos, meio da profundidade. */
  sectorAnchor(sectorId: string) {
    const spec = this.spec!,
      layout = this.layout!;
    const blocks = spec.blocks.filter((b) => b.sectorId === sectorId);
    if (!blocks.length) return null;
    let sx = 0,
      sy = 0,
      w = 0,
      h = 0,
      r = 0;
    for (const b of blocks) {
      const phi = spanAt(b.span, 0.5);
      sx += Math.cos(phi * RAD) * b.seats;
      sy += Math.sin(phi * RAD) * b.seats;
      const t = layout.tier(b.tierId);
      r += (layout.front(t.id, phi) + layout.depth(t) * 0.55) * b.seats;
      h += layout.rowHeight(t, Math.round(t.rows * 0.55)) * b.seats;
      w += b.seats;
    }
    const phi = Math.atan2(sy, sx) / RAD;
    return polarWorld(phi, r / w, h / w);
  }

  /** Projeta um ponto da cena em pixels CSS do canvas. */
  project(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    const c = this.o.canvas;
    return { x: ((v.x + 1) / 2) * c.clientWidth, y: ((1 - v.y) / 2) * c.clientHeight, visible: v.z < 1 };
  }

  /**
   * Enquadra o estádio inteiro, centralizado: a distância e o alvo saem da projeção do contorno
   * (anel e base da fachada), com margem e espaço livre em cima e embaixo.
   */
  frame(f: Framing) {
    const env = this.parts?.shell.envelope;
    if (!env) return;
    const margin = f.margin ?? 0.06;
    const top = f.topInset ?? 0,
      bottom = f.bottomInset ?? 0;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const phi = (i * 360) / 96;
      // o contorno inclui a esplanada até o meio do esmaecimento (ela não pode ser cortada)
      pts.push(polarWorld(phi, env.base(phi) + 11, 0), polarWorld(phi, env.rimOuter(phi), env.rimHeight(phi)));
    }
    const cam = this.camera;
    const e = f.elevation * RAD;
    const dir = polarWorld(f.phi, Math.cos(e), Math.sin(e)).normalize();
    const target = new THREE.Vector3();
    let dist = 600;
    for (let it = 0; it < 6; it++) {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of pts) {
        const v = p.clone().project(cam);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      // área útil em NDC (descontando faixas de cima e de baixo)
      const usableTop = 1 - 2 * top,
        usableBottom = -1 + 2 * bottom;
      const availX = 2 * (1 - margin),
        availY = usableTop - usableBottom - 2 * margin;
      const scale = Math.max((maxX - minX) / availX, (maxY - minY) / availY);
      dist *= scale;
      // centraliza: desloca o alvo no plano da câmera
      const cx = (minX + maxX) / 2,
        cy = (minY + maxY) / 2 - (usableTop + usableBottom) / 2;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      const halfH = Math.tan((cam.fov / 2) * RAD) * dist,
        halfW = halfH * cam.aspect;
      target.addScaledVector(right, cx * halfW).addScaledVector(upv, cy * halfH);
    }
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
    this.target.copy(target);
    this.requestRender();
  }

  resize() {
    const c = this.o.canvas;
    const w = c.clientWidth || window.innerWidth,
      h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(w, h);
      this.composer.setPixelRatio(this.quality.pixelRatio);
    }
    this.requestRender();
  }

  /** Pede um desenho no próximo quadro (vários pedidos viram um só). */
  requestRender() {
    if (this.pending || this.disposed) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      this.renderNow();
    });
  }

  /**
   * Desenha agora. `fast`: durante o movimento da câmera, pula a oclusão de tela (o passo mais
   * caro); quando a câmera para, o próximo desenho volta à qualidade cheia.
   */
  renderNow(fast = false) {
    if (this.disposed) return;
    if (this.gtao) this.gtao.enabled = !fast;
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.stats = {
      ...this.stats,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
    this.onRender?.(this.stats);
  }

  dispose() {
    this.disposed = true;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.rig?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
