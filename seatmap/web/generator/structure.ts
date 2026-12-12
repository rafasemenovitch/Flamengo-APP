/**
 * Camarotes: piso, teto branco (visto de cima, marca a faixa dos camarotes), fundo, divisórias
 * e frente de vidro. Uma âncora por camarote para o toque e o destaque (fases 3 e 4).
 */
import * as THREE from 'three';

import { StadiumLayout, spanAt, spanLength } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import { glassMaterial } from '../materials';
import { MeshBuilder, polarWorld } from '../world';

export interface StructureBuild {
  group: THREE.Group;
  glass: THREE.MeshStandardMaterial;
  boxes: Map<string, THREE.Object3D>;
  /** Destaca um camarote (vidro na cor de seleção do app); null limpa. */
  highlightBox: (boxId: string | null) => void;
  /** Luz interna dos camarotes (fundo aceso). */
  interior: THREE.MeshStandardMaterial;
  /** Ponto de vista de quem está no camarote: olho na frente, no meio do vão. */
  boxEye: (boxId: string) => { eye: THREE.Vector3; target: THREE.Vector3 } | null;
}

export function buildStructure(spec: StadiumSpec, layout: StadiumLayout): StructureBuild {
  const group = new THREE.Group();
  group.name = 'structure';
  const c = new MeshBuilder({ color: 3 });
  const white = new THREE.Color(spec.rim.color);
  const concrete = new THREE.Color('#C3BEB4');
  const tone = (col: THREE.Color, k: number) => ({ color: [col.r * k, col.g * k, col.b * k] });
  const boxes = new Map<string, THREE.Object3D>();
  const glassB = new MeshBuilder({ color: 3 });
  const backB = new MeshBuilder({ color: 3 });
  const up = new THREE.Vector3(0, 1, 0),
    down = new THREE.Vector3(0, -1, 0);

  for (const bx of spec.boxes) {
    const n = Math.max(2, Math.ceil(spanLength(bx.span) / 0.6));
    const r0 = (phi: number) => layout.front(bx.ring.tierId, phi) + bx.ring.offset;
    const h0 = bx.floor,
      h1 = bx.floor + bx.height;
    for (let i = 0; i < n; i++) {
      const p0 = spanAt(bx.span, i / n),
        p1 = spanAt(bx.span, (i + 1) / n);
      const a0 = r0(p0),
        a1 = r0(p1);
      const b0 = a0 + bx.ring.depth,
        b1 = a1 + bx.ring.depth;
      const in0 = polarWorld(p0, 1, 0).negate(),
        in1 = polarWorld(p1, 1, 0).negate();
      c.quad([polarWorld(p0, a0 - 0.4, h0), polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, a1 - 0.4, h0)], up, tone(new THREE.Color('#B59C7E'), 0.85));
      c.quad([polarWorld(p0, a0 - 0.4, h0 - 0.5), polarWorld(p0, b0, h0 - 0.5), polarWorld(p1, b1, h0 - 0.5), polarWorld(p1, a1 - 0.4, h0 - 0.5)], down, tone(concrete, 0.45));
      // teto branco (com aba sobre o vidro)
      c.quad([polarWorld(p0, a0 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], up, tone(white, 1));
      c.quad([polarWorld(p0, a0 - 0.7, h1 - 0.35), polarWorld(p0, a0 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1 - 0.35)], [in0, in0, in1, in1], tone(white, 0.95));
      c.quad([polarWorld(p0, a0 - 0.4, h0 - 0.5), polarWorld(p0, a0 - 0.4, h0 + 0.75), polarWorld(p1, a1 - 0.4, h0 + 0.75), polarWorld(p1, a1 - 0.4, h0 - 0.5)], [in0, in0, in1, in1], tone(white, 0.9));
      // fundo do camarote aceso (luz interna quente): através do vidro, as poltronas em silhueta
      backB.quad([polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], [in0, in1, in1, in0], tone(white, bx.capacity ? 0.9 : 0.6));
      glassB.quad([polarWorld(p0, a0, h0 + 0.75), polarWorld(p0, a0, h1 - 0.35), polarWorld(p1, a1, h1 - 0.35), polarWorld(p1, a1, h0 + 0.75)], [in0, in0, in1, in1], tone(white, 1));
    }
    // divisória no início de cada camarote
    const p = bx.span.from;
    const a = r0(p);
    c.quad([polarWorld(p, a - 0.4, h0), polarWorld(p, a + bx.ring.depth, h0), polarWorld(p, a + bx.ring.depth, h1), polarWorld(p, a - 0.4, h1)], polarWorld(p + 90, 1, 0), tone(white, 0.85));
    const mid = spanAt(bx.span, 0.5);
    const anchor = new THREE.Object3D();
    anchor.position.copy(polarWorld(mid, r0(mid) + bx.ring.depth / 2, h0 + bx.height / 2));
    anchor.userData = { boxId: bx.id };
    boxes.set(bx.id, anchor);
    group.add(anchor);
  }
  // poltronas: duas fileiras atrás do vidro, voltadas para o campo
  const chairs: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion(),
    upv = new THREE.Vector3(0, 1, 0),
    one = new THREE.Vector3(1, 1, 1);
  for (const bx of spec.boxes) {
    if (!bx.capacity) continue;
    const r0 = (phi: number) => layout.front(bx.ring.tierId, phi) + bx.ring.offset;
    const perRow = Math.max(2, Math.ceil(Math.min(bx.capacity, 24) / 2));
    for (const [row, depth] of [
      [0, 1.3],
      [1, 2.7],
    ] as const) {
      for (let i = 0; i < perRow; i++) {
        const t = (i + 0.5) / perRow;
        const phi = spanAt(bx.span, 0.08 + t * 0.84);
        const p = polarWorld(phi, r0(phi) + depth, bx.floor + (row ? 0.35 : 0));
        q.setFromAxisAngle(upv, (-(phi + 180) * Math.PI) / 180);
        chairs.push(new THREE.Matrix4().compose(p, q, one));
      }
    }
  }
  const chairGeo = new THREE.BoxGeometry(0.55, 0.45, 0.55);
  chairGeo.translate(0, 0.22, 0);
  const backGeo = new THREE.BoxGeometry(0.55, 0.55, 0.12);
  backGeo.translate(0, 0.6, 0.24);
  const merged = new THREE.BufferGeometry();
  const gs = [chairGeo.toNonIndexed(), backGeo.toNonIndexed()];
  merged.setAttribute('position', new THREE.Float32BufferAttribute(gs.flatMap((g) => Array.from(g.getAttribute('position').array as Float32Array)), 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(gs.flatMap((g) => Array.from(g.getAttribute('normal').array as Float32Array)), 3));
  const chairMesh = new THREE.InstancedMesh(merged, new THREE.MeshStandardMaterial({ color: '#34343A', roughness: 0.5 }), Math.max(1, chairs.length));
  chairs.forEach((m, i) => chairMesh.setMatrixAt(i, m));
  chairMesh.count = chairs.length;
  chairMesh.name = 'box-chairs';
  group.add(chairMesh);

  const backMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.9, emissive: '#FFE6C4', emissiveIntensity: 0.3 });
  const backMesh = new THREE.Mesh(backB.build(), backMat);
  backMesh.name = 'box-back';
  group.add(backMesh);
  const glass = glassMaterial();
  const glassMesh = new THREE.Mesh(glassB.build(), glass);
  glassMesh.name = 'box-glass';
  group.add(glassMesh);
  const mesh = new THREE.Mesh(c.build(), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.85, vertexColors: true }));
  mesh.name = 'boxes';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  // destaque: uma lâmina vermelha translúcida na frente do camarote escolhido
  let hl: THREE.Mesh | undefined;
  const highlightBox = (boxId: string | null) => {
    if (hl) {
      group.remove(hl);
      hl.geometry.dispose();
      hl = undefined;
    }
    const bx = spec.boxes.find((b) => b.id === boxId);
    if (!bx) return;
    const hb = new MeshBuilder({ color: 3 });
    const n = Math.max(2, Math.ceil(spanLength(bx.span) / 0.6));
    const r0 = (phi: number) => layout.front(bx.ring.tierId, phi) + bx.ring.offset - 0.08;
    for (let i = 0; i < n; i++) {
      const p0 = spanAt(bx.span, i / n),
        p1 = spanAt(bx.span, (i + 1) / n);
      const in0 = polarWorld(p0, 1, 0).negate();
      hb.quad([polarWorld(p0, r0(p0), bx.floor + 1.0), polarWorld(p0, r0(p0), bx.floor + bx.height - 0.35), polarWorld(p1, r0(p1), bx.floor + bx.height - 0.35), polarWorld(p1, r0(p1), bx.floor + 1.0)], in0, tone(white, 1));
    }
    hl = new THREE.Mesh(hb.build(), new THREE.MeshBasicMaterial({ color: '#C8102E', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
    hl.renderOrder = 3;
    // camada 2: fica fora da foto do ponto de vista e da vista ao vivo de dentro do camarote
    hl.layers.set(2);
    group.add(hl);
  };
  const boxEye = (boxId: string) => {
    const bx = spec.boxes.find((b) => b.id === boxId);
    if (!bx) return null;
    const mid = spanAt(bx.span, 0.5);
    // olho rente ao vidro e acima da mureta, como quem chega na frente do camarote para ver o
    // campo: as divisórias laterais ficam fora do quadro (atrás, elas cortavam a vista)
    const r = layout.front(bx.ring.tierId, mid) + bx.ring.offset + 0.08;
    return { eye: polarWorld(mid, r, bx.floor + 1.45), target: new THREE.Vector3(0, 0, 0) };
  };
  return { group, glass, boxes, highlightBox, boxEye, interior: backMat };
}
