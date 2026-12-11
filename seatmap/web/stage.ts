/**
 * O palco do mapa de compra: monta a cena a partir da especificação, cuida do renderer (tons
 * neutros, sRGB, sombra assada), dos perfis de qualidade, do pós-processamento e do desenho sob demanda
 * (a cena é estática: só desenha quando algo muda).
 *
 * A cena tem céu de verdade, a vizinhança real (quando o estádio tem) e o relevo até o horizonte,
 * com névoa de distância: nada de fundo vazio. O tema do app vale para a interface por cima.
 *
 * Sem React e sem nada da WebView: o mesmo código roda na página de dev e, na fase 5, no app.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';

import { StadiumLayout, inSpan, spanAt, spanLength } from '../../src/services/seatmap/layout';
import type { StadiumSpec, Surroundings } from '../../src/services/seatmap/types';
import { buildBowl, type BowlBuild } from './generator/bowl';
import { buildPitch, type PitchBuild } from './generator/pitch';
import { buildRoof, type RoofBuild } from './generator/roof';
import { buildShell, type ShellBuild } from './generator/shell';
import { SeatsLayer } from './generator/seats';
import { buildStructure, type StructureBuild } from './generator/structure';
import { buildSurroundings } from './generator/surroundings';
import { createLighting, LIGHT, TONE, type LightingRig } from './lighting';
import { resolveQuality, type Quality, type QualityName } from './quality';
import { RAD, mod360, polarWorld } from './world';

export type ThemeName = 'escuro' | 'claro';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  quality: QualityName;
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
  theme: ThemeName;
  spec?: StadiumSpec;
  layout?: StadiumLayout;
  parts?: { bowl: BowlBuild; shell: ShellBuild; structure: StructureBuild; pitch: PitchBuild; roof?: RoofBuild; seats: SeatsLayer };
  rig?: LightingRig;
  readonly target = new THREE.Vector3();
  private composer?: EffectComposer;
  private gtao?: GTAOPass;
  private pending = false;
  private disposed = false;
  stats: StageStats = { drawCalls: 0, triangles: 0, geometries: 0, textures: 0, buildMs: 0 };
  onRender?: (s: StageStats) => void;

  constructor(private o: StageOptions) {
    this.quality = resolveQuality(o.quality);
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
    this.renderer.toneMapping = TONE.mapping;
    this.renderer.toneMappingExposure = LIGHT.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // a cena é estática: a sombra é calculada só quando a luz muda
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(34, 1, 2, 9000);
    // camada 2: destaques que não entram na vista do lugar (o vidro vermelho do camarote escolhido)
    this.camera.layers.enable(2);
    this.resize();
  }

  /** Monta a cena. `surroundings`: a vizinhança real recortada (opcional; sem ela, só a esplanada). */
  load(spec: StadiumSpec, surroundings?: Surroundings) {
    const t0 = performance.now();
    this.spec = spec;
    this.layout = new StadiumLayout(spec);
    const q = this.quality;
    const bowl = buildBowl(spec, this.layout, q);
    const shell = buildShell(spec, this.layout);
    const structure = buildStructure(spec, this.layout);
    const pitch = buildPitch(spec, this.renderer.capabilities.getMaxAnisotropy());
    const roof = spec.scene.roof && spec.roof ? buildRoof(spec, q) : undefined;
    const seats = new SeatsLayer(spec, this.layout);
    this.scene.add(bowl.group, shell.group, structure.group, pitch.group, seats.group);
    if (roof) this.scene.add(roof.group);
    if (surroundings) {
      // vizinhança, cidade e relevo até o horizonte; a esplanada deixa de esmaecer (o chão continua)
      this.scene.add(buildSurroundings(surroundings, q, shell.envelope.base).group);
      shell.setGroundFade(400, 500);
    } else {
      // estádio sem vizinhança cadastrada: chão neutro até o horizonte (a névoa faz a distância)
      const ground = new THREE.Mesh(new THREE.CircleGeometry(7000, 96), new THREE.MeshStandardMaterial({ color: '#A7A397', roughness: 1 }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.0;
      ground.receiveShadow = true;
      ground.name = 'generic-ground';
      this.scene.add(ground);
      shell.setGroundFade(400, 500);
    }
    this.parts = { bowl, shell, structure, pitch, roof, seats };

    this.rig = createLighting({
      scene: this.scene,
      renderer: this.renderer,
      matchDate: this.o.matchDate,
      latitude: spec.latitude,
      longitude: spec.longitude,
      bearing: spec.bearing,
      shadowMapSize: q.shadowMapSize,
      shadowRadius: shell.envelope.maxRadius + 60,
    });
    this.setDaylightMaterials();
    this.setupPost();
    this.stats.buildMs = Math.round(performance.now() - t0);
    this.requestRender();
  }

  /** Vista do lugar aberta (céu, sem áreas marcadas). */
  private viewOpen = false;
  /** Céu da vista do lugar. */
  setSkyVisible(on: boolean) {
    this.viewOpen = on;
    this.applyAreas(on ? 0 : this.areas);

    this.requestRender();
  }

  /** Plano próximo da câmera: menor no ponto de vista sentado, maior no resto (precisão de profundidade). */
  setNear(near: number, far?: number) {
    this.camera.near = near;
    if (far) this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }

  /** Blocos que mostram cadeiras de verdade: o degrau deles fica sem as cadeiras pintadas. */
  setHiddenBlocks(blockIds: string[]) {
    const arr = new Array(6).fill(-1);
    blockIds.slice(0, 6).forEach((id, i) => (arr[i] = this.blockIndex(id)));
    for (const u of this.bowlUniforms()) u.uHide!.value = arr;
    this.requestRender();
  }

  /**
   * Foto do ponto de vista (JPEG, data URL): desenha a cena com uma câmera no olho de quem está
   * sentado, num tamanho fixo, e lê o canvas no mesmo instante (nada aparece na tela).
   */
  captureView(eye: THREE.Vector3, target: THREE.Vector3, width = 960, height = 540, fov = 64) {
    const r = this.renderer;
    const size = r.getSize(new THREE.Vector2());
    const pr = r.getPixelRatio();
    const cam = new THREE.PerspectiveCamera(fov, width / height, 0.3, 9000);
    cam.position.copy(eye);
    cam.lookAt(target);
    // a foto é a vista de verdade: sem as áreas marcadas
    this.applyAreas(0);
    r.setPixelRatio(1);
    r.setSize(width, height, false);
    r.render(this.scene, cam);
    const url = (r.domElement as HTMLCanvasElement).toDataURL('image/jpeg', 0.86);
    const marks = this.marks(cam);
    r.setPixelRatio(pr);
    r.setSize(size.x, size.y, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(size.x, size.y);
    }
    this.applyAreas(this.viewOpen ? 0 : this.areas);
    this.renderNow();
    return { url, marks };
  }

  /**
   * Marcas de orientação visíveis de uma câmera (hoje, o túnel dos jogadores), em frações da tela
   * (0..1). Some se estiver fora do quadro ou escondida atrás da arquibancada.
   */
  marks(cam: THREE.PerspectiveCamera = this.camera): { kind: 'tunnel'; x: number; y: number }[] {
    const p = this.parts?.pitch.tunnelPoint;
    if (!p) return [];
    cam.updateMatrixWorld();
    const v = p.clone().project(cam);
    if (v.z > 1 || Math.abs(v.x) > 0.96 || Math.abs(v.y) > 0.96) return [];
    const from = cam.getWorldPosition(new THREE.Vector3());
    const dist = from.distanceTo(p);
    const ray = new THREE.Raycaster(from, p.clone().sub(from).normalize(), 0.5, dist - 1.5);
    const blockers: THREE.Object3D[] = [...(this.parts?.bowl.tiers.values() ?? [])];
    if (ray.intersectObjects(blockers, false).length) return [];
    return [{ kind: 'tunnel', x: (v.x + 1) / 2, y: (1 - v.y) / 2 }];
  }

  /** Tudo apagado de dia: refletores, telões e camarotes só com um brilho leve de tela acesa. */
  private setDaylightMaterials() {
    const p = this.parts;
    if (!p) return;
    p.shell.floodFaces.emissiveIntensity = 0;
    p.structure.glass.emissiveIntensity = 0.04;
    p.structure.interior.emissiveIntensity = 0.25;
    p.pitch.ledMaterial.emissiveIntensity = 0.16;
    if (p.roof) {
      (p.roof.membrane.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
      (p.roof.floodStrip.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    }
  }

  private setupPost() {
    this.composer?.dispose();
    this.composer = undefined;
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
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.gtao = gtao;
  }

  /** O tema muda só o fundo (pintado por quem hospeda a cena); a cena continua a mesma. */
  setTheme(name: ThemeName) {
    this.theme = name;
    this.requestRender();
  }

  private bowlUniforms() {
    const out: Record<string, { value: unknown }>[] = [];
    for (const m of this.parts?.bowl.tiers.values() ?? []) {
      const u = (m.material as THREE.Material).userData.uniforms as Record<string, { value: unknown }> | undefined;
      if (u) out.push(u);
    }
    return out;
  }
  private sectorIndex(id: string | null | undefined) {
    return id && this.spec ? this.spec.sectors.findIndex((s) => s.id === id) : -1;
  }
  private blockIndex(id: string | null | undefined) {
    return id && this.spec ? this.spec.blocks.findIndex((b) => b.id === id) : -1;
  }

  /** Destaca um setor com a cor de seleção do app (null limpa). */
  setHighlight(sectorId: string | null) {
    const idx = this.sectorIndex(sectorId);
    for (const u of this.bowlUniforms()) u.uHighlight!.value = idx;
    this.requestRender();
  }
  /** Destaca um bloco (nível bloco). */
  setHighlightBlock(blockId: string | null) {
    const idx = this.blockIndex(blockId);
    for (const u of this.bowlUniforms()) u.uHighlightBlock!.value = idx;
    this.requestRender();
  }
  /**
   * Áreas marcadas (vermelho claro com contorno preto): no estádio, os setores à venda; num setor,
   * os blocos dele. 'nenhuma' no bloco (as cadeiras falam por si).
   */
  setAreas(mode: 'setores' | 'blocos' | 'nenhuma') {
    this.areas = mode === 'setores' ? 1 : mode === 'blocos' ? 2 : 0;
    this.applyAreas(this.areas);
  }
  private areas = 1;
  private applyAreas(v: number) {
    for (const u of this.bowlUniforms()) u.uAreas!.value = v;
    this.requestRender();
  }
  /** Foco num setor: os outros recuam. */
  setFocus(sectorId: string | null) {
    const idx = this.sectorIndex(sectorId);
    for (const u of this.bowlUniforms()) u.uFocus!.value = idx;
    this.requestRender();
  }
  /** Estado de venda por setor: 0 à venda, 1 fora da venda, 2 esgotado. */
  setSectorStates(states: Record<string, number>) {
    const arr = new Array(64).fill(0);
    this.spec?.sectors.forEach((s, i) => {
      if (i < 64) arr[i] = states[s.id] ?? 0;
    });
    for (const u of this.bowlUniforms()) u.uState!.value = arr;
    this.requestRender();
  }

  /** Média angular (ponderada) de faixas, em graus. */
  private meanPhi(items: { phi: number; w: number }[]) {
    let x = 0,
      y = 0;
    for (const it of items) {
      x += Math.cos(it.phi * RAD) * it.w;
      y += Math.sin(it.phi * RAD) * it.w;
    }
    return mod360(Math.atan2(y, x) / RAD);
  }

  /** Ponto do setor para ancorar a etiqueta e mirar a câmera: meio da faixa, meio da profundidade. */
  sectorAnchor(sectorId: string) {
    const spec = this.spec!,
      layout = this.layout!;
    const blocks = spec.blocks.filter((b) => b.sectorId === sectorId);
    if (!blocks.length) {
      const boxes = spec.boxes.filter((b) => b.sectorId === sectorId);
      if (!boxes.length) return null;
      const phi = this.meanPhi(boxes.map((b) => ({ phi: spanAt(b.span, 0.5), w: 1 })));
      const ref = boxes[0]!;
      return polarWorld(phi, layout.front(ref.ring.tierId, phi) + ref.ring.offset + ref.ring.depth / 2, ref.floor + ref.height / 2);
    }
    // o meio do setor pode cair fora dele (um setor que envolve uma área premium): nesse caso
    // vale o bloco mais perto do meio, para a âncora sempre estar sobre uma cadeira do setor
    const mean = this.meanPhi(blocks.map((b) => ({ phi: spanAt(b.span, 0.5), w: b.seats })));
    const angDist = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    let block = blocks.find((b) => inSpan(b.span, mean));
    if (!block)
      block = [...blocks].sort((a, b) => angDist(spanAt(a.span, 0.5), mean) - angDist(spanAt(b.span, 0.5), mean) || b.seats - a.seats)[0]!;
    const phi = block === blocks.find((b) => inSpan(b.span, mean)) ? mean : spanAt(block.span, 0.5);
    const t = layout.tier(block.tierId);
    return polarWorld(phi, layout.front(t.id, phi) + layout.depth(t) * 0.55, layout.rowHeight(t, Math.round(t.rows * 0.55)));
  }

  /** Centro de um bloco (meio da faixa e da profundidade) e a largura dele em metros. */
  blockAnchor(blockId: string) {
    const b = this.spec!.blocks.find((x) => x.id === blockId);
    if (!b) return null;
    const layout = this.layout!;
    const t = layout.tier(b.tierId);
    const phi = spanAt(b.span, 0.5);
    const r = layout.front(t.id, phi) + layout.depth(t) * 0.5;
    return { point: polarWorld(phi, r, layout.rowHeight(t, Math.round(t.rows * 0.5))), width: (spanLength(b.span) * RAD) * r, phi };
  }

  /** Largura (m) que o setor ocupa ao longo das arquibancadas. */
  sectorWidth(sectorId: string) {
    const spec = this.spec!,
      layout = this.layout!;
    let width = 0;
    const byTier = new Map<string, number>();
    for (const b of spec.blocks.filter((x) => x.sectorId === sectorId)) {
      const phi = spanAt(b.span, 0.5);
      const r = layout.front(b.tierId, phi) + layout.depth(layout.tier(b.tierId)) * 0.5;
      byTier.set(b.tierId, (byTier.get(b.tierId) ?? 0) + spanLength(b.span) * RAD * r);
    }
    for (const v of byTier.values()) width = Math.max(width, v);
    if (!width)
      for (const bx of spec.boxes.filter((x) => x.sectorId === sectorId)) {
        const phi = spanAt(bx.span, 0.5);
        width += spanLength(bx.span) * RAD * (layout.front(bx.ring.tierId, phi) + bx.ring.offset);
      }
    return width;
  }

  /**
   * O que está sob um ponto da tela (NDC −1..1): setor, bloco ou camarote. Só arquibancadas e
   * camarotes respondem; o resto da cena é transparente ao toque.
   */
  pick(ndcX: number, ndcY: number) {
    if (!this.parts || !this.spec) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const boxesMesh = this.parts.structure.group.getObjectByName('boxes');
    const targets: THREE.Object3D[] = [...this.parts.bowl.tiers.values()];
    if (boxesMesh) targets.push(boxesMesh);
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return null;
    const point = hit.point.clone();
    if (hit.object === boxesMesh) {
      const phi = mod360((Math.atan2(point.x, -point.z) * 180) / Math.PI);
      const box = this.spec.boxes
        .filter((b) => inSpan(b.span, phi))
        .sort((a, b) => Math.abs(point.y - (a.floor + a.height / 2)) - Math.abs(point.y - (b.floor + b.height / 2)))[0];
      return box ? { kind: 'box' as const, sectorId: box.sectorId, boxId: box.id, point } : null;
    }
    const attr = (hit.object as THREE.Mesh).geometry.getAttribute('aSector') as THREE.BufferAttribute;
    const vi = hit.face!.a;
    let si = Math.round(attr.getX(vi)),
      bi = Math.round(attr.getZ(vi));
    if (si < 0) {
      // escada ou divisória: vale o vértice vizinho do mesmo triângulo, ou o bloco pelo ângulo
      for (const v of [hit.face!.b, hit.face!.c]) if (Math.round(attr.getX(v)) >= 0) {
        si = Math.round(attr.getX(v));
        bi = Math.round(attr.getZ(v));
      }
    }
    if (si < 0) {
      // ainda numa escada: o bloco do mesmo anel que contém o ângulo do ponto
      const tierId = (hit.object as THREE.Mesh).userData.tierId as string;
      const phi = mod360((Math.atan2(point.x, -point.z) * 180) / Math.PI);
      const b = this.spec.blocks.find((x) => x.tierId === tierId && inSpan(x.span, phi));
      if (!b) return null;
      return { kind: 'block' as const, sectorId: b.sectorId, blockId: b.id, point };
    }
    return { kind: 'block' as const, sectorId: this.spec.sectors[si]!.id, blockId: bi >= 0 ? this.spec.blocks[bi]!.id : undefined, point };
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
  frame(f: Framing, apply = true): { position: THREE.Vector3; target: THREE.Vector3 } | null {
    const env = this.parts?.shell.envelope;
    if (!env) return null;
    const savedPos = this.camera.position.clone(),
      savedQuat = this.camera.quaternion.clone();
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
    const position = target.clone().addScaledVector(dir, dist);
    if (apply) {
      cam.position.copy(position);
      cam.lookAt(target);
      this.target.copy(target);
      this.requestRender();
    } else {
      cam.position.copy(savedPos);
      cam.quaternion.copy(savedQuat);
      cam.updateMatrixWorld();
    }
    return { position, target };
  }

  /**
   * O aparelho não está dando conta: um passo abaixo na qualidade (resolução −0,25 até 1×; depois
   * sem a oclusão de tela). Devolve false se já está no mínimo.
   */
  degrade() {
    const q = this.quality;
    if (q.pixelRatio > 1.01) {
      q.pixelRatio = Math.max(1, q.pixelRatio - 0.25);
      this.renderer.setPixelRatio(q.pixelRatio);
      this.resize();
      this.setupPost();
      return true;
    }
    if (q.post) {
      q.post = false;
      this.setupPost();
      this.requestRender();
      return true;
    }
    return false;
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
