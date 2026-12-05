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
      c.quad([polarWorld(p0, a0 - 0.4, h0), polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, a1 - 0.4, h0)], up, tone(concrete, 0.55));
      c.quad([polarWorld(p0, a0 - 0.4, h0 - 0.5), polarWorld(p0, b0, h0 - 0.5), polarWorld(p1, b1, h0 - 0.5), polarWorld(p1, a1 - 0.4, h0 - 0.5)], down, tone(concrete, 0.45));
      // teto branco (com aba sobre o vidro)
      c.quad([polarWorld(p0, a0 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], up, tone(white, 1));
      c.quad([polarWorld(p0, a0 - 0.7, h1 - 0.35), polarWorld(p0, a0 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1), polarWorld(p1, a1 - 0.7, h1 - 0.35)], [in0, in0, in1, in1], tone(white, 0.95));
      c.quad([polarWorld(p0, a0 - 0.4, h0 - 0.5), polarWorld(p0, a0 - 0.4, h0 + 1.0), polarWorld(p1, a1 - 0.4, h0 + 1.0), polarWorld(p1, a1 - 0.4, h0 - 0.5)], [in0, in0, in1, in1], tone(white, 0.9));
      c.quad([polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], [in0, in1, in1, in0], tone(concrete, bx.capacity ? 0.38 : 0.5));
      glassB.quad([polarWorld(p0, a0, h0 + 1.0), polarWorld(p0, a0, h1 - 0.35), polarWorld(p1, a1, h1 - 0.35), polarWorld(p1, a1, h0 + 1.0)], [in0, in0, in1, in1], tone(white, 1));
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
  const glass = glassMaterial();
  const glassMesh = new THREE.Mesh(glassB.build(), glass);
  glassMesh.name = 'box-glass';
  group.add(glassMesh);
  const mesh = new THREE.Mesh(c.build(), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.85, vertexColors: true }));
  mesh.name = 'boxes';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return { group, glass, boxes };
}
