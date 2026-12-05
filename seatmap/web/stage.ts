/**
 * O palco do mapa de compra: monta a cena a partir da especificação e do entorno, cuida do
 * renderer (AgX, sRGB, sombra assada), dos perfis de qualidade, do pós-processamento e do
 * desenho sob demanda (a cena é estática: só desenha quando algo muda).
 *
 * Sem React e sem nada da WebView: o mesmo código roda na página de dev e, na fase 5, no app.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { StadiumLayout, shapeRadius } from '../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../src/services/seatmap/types';
import { buildBowl, type BowlBuild } from './generator/bowl';
import { buildPitch, type PitchBuild } from './generator/pitch';
import { buildRoof, type RoofBuild } from './generator/roof';
import { buildStructure, type StructureBuild } from './generator/structure';
import { buildSurroundings, type Surroundings, type SurroundingsBuild } from './generator/surroundings';
import { createLighting, type LightingName, type LightingRig } from './lighting';
import { resolveQuality, type Quality, type QualityName } from './quality';

/**
 * Liga ou desliga uma camada da câmera entre passes: o relevo distante e o céu (camada 1)
 * aparecem no desenho, mas ficam fora da oclusão de tela.
 */
class CameraLayerPass extends Pass {
  constructor(
    private camera: THREE.Camera,
    private layer: number,
    private on: boolean
  ) {
    super();
    this.needsSwap = false;
  }
  render() {
    if (this.on) this.camera.layers.enable(this.layer);
    else this.camera.layers.disable(this.layer);
  }
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  quality: QualityName;
  lighting: LightingName;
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

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  quality: Quality;
  lighting: LightingName;
  spec?: StadiumSpec;
  layout?: StadiumLayout;
  parts?: { bowl: BowlBuild; roof: RoofBuild; structure: StructureBuild; pitch: PitchBuild; surroundings: SurroundingsBuild };
  rig?: LightingRig;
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
    this.renderer = new THREE.WebGLRenderer({
      canvas: o.canvas,
      antialias: !this.quality.post,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // a cena é estática: a sombra é calculada só quando a luz muda
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(38, 1, 6, 16000);
    this.camera.layers.enable(1);
    this.resize();
  }

  load(spec: StadiumSpec, surroundings: Surroundings) {
    const t0 = performance.now();
    this.spec = spec;
    this.layout = new StadiumLayout(spec);
    const q = this.quality;
    const bowl = buildBowl(spec, this.layout, q);
    const roof = buildRoof(spec, q);
    const structure = buildStructure(spec, this.layout, q);
    const pitch = buildPitch(spec, this.renderer.capabilities.getMaxAnisotropy());
    const surroundingsB = buildSurroundings(surroundings, q, (phi) => shapeRadius(spec.facade.shape, phi));
    this.scene.add(bowl.group, roof.group, structure.group, pitch.group, surroundingsB.group);
    this.parts = { bowl, roof, structure, pitch, surroundings: surroundingsB };

    const maxFacade = Math.max(...Array.from({ length: 72 }, (_, i) => shapeRadius(spec.facade.shape, i * 5)));
    const date = this.o.matchDate;
    this.rig = createLighting({
      scene: this.scene,
      renderer: this.renderer,
      matchDate: date,
      latitude: spec.latitude,
      longitude: spec.longitude,
      bearing: spec.bearing,
      shadowMapSize: q.shadowMapSize,
      shadowRadius: maxFacade + 140,
      floodRing: roof.innerEdge,
      floodCount: spec.floodlights.count,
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
    (p.roof.membrane.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 0.3 : 0;
    (p.roof.floodStrip.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 6 : 0;
    p.structure.glass.emissiveIntensity = night ? 0.7 : 0;
    p.pitch.ledMaterial.emissiveIntensity = night ? 0.55 : 0.18;
    for (const s of p.roof.screens) (s.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 1.4 : 0.6;
    p.surroundings.buildingMat.userData.uniforms.uNight.value = night ? 1 : 0;
    p.surroundings.streetLights.visible = night;
    if (this.bloom) {
      this.bloom.strength = night ? 0.32 : 0.1;
      this.bloom.threshold = night ? 0.9 : 0.97;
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
    composer.addPass(new RenderPass(this.scene, this.camera));
    const gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
    gtao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.6, thickness: 2, scale: 1, samples: 12 });
    gtao.blendIntensity = 0.85;
    composer.addPass(new CameraLayerPass(this.camera, 1, false));
    composer.addPass(gtao);
    composer.addPass(new CameraLayerPass(this.camera, 1, true));
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.12, 0.6, 0.96);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloom = bloom;
    this.gtao = gtao;
  }

  /**
   * Opacidade da membrana da cobertura (1 = real). Abaixo de 1 a cobertura vira "raio-x":
   * as arquibancadas aparecem por baixo e a sombra continua a da cobertura de verdade.
   */
  setRoofOpacity(alpha: number) {
    const m = this.parts?.roof.membrane.material as THREE.MeshStandardMaterial | undefined;
    if (!m) return;
    m.opacity = alpha;
    m.transparent = alpha < 1;
    m.depthWrite = alpha >= 1;
    m.needsUpdate = true;
    this.requestRender();
  }

  setLighting(name: LightingName) {
    this.lighting = name;
    this.rig?.apply(name);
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

  /**
   * Adaptação do olho: dentro do estádio (embaixo da cobertura) a exposição sobe, como quando
   * se entra na arquibancada vindo do sol. Suave, pela distância e pela altura da câmera.
   */
  private adaptExposure() {
    if (!this.rig || !this.spec) return;
    const c = this.camera.position;
    const r = Math.hypot(c.x, c.z);
    const phi = (Math.atan2(c.x, -c.z) * 180) / Math.PI;
    const facade = shapeRadius(this.spec.facade.shape, phi);
    const below = THREE.MathUtils.smoothstep(this.spec.roof.outerHeight + 25, this.spec.roof.outerHeight - 5, c.y);
    const inside = THREE.MathUtils.smoothstep(facade + 30, facade - 10, r) * below;
    const boost = this.lighting === 'noite' ? 0.12 : 0.5;
    this.renderer.toneMappingExposure = this.rig.exposure() * (1 + boost * inside);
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
    this.adaptExposure();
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
