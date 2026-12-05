/**
 * Estrutura em volta das arquibancadas: pilares da fachada, viga de coroamento, lajes dos
 * pavimentos (vistas entre os pilares), parede interna, esplanada e camarotes com vidro.
 */
import * as THREE from 'three';

import { StadiumLayout, inSpan, shapeRadius, spanAt, spanLength } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import { concreteMaterial, glassMaterial } from '../materials';
import type { Quality } from '../quality';
import { MeshBuilder, polarWorld } from '../world';

export interface StructureBuild {
  group: THREE.Group;
  glass: THREE.MeshStandardMaterial;
  /** Camarotes: uma malha por camarote para o toque e o destaque (fases 3 e 4). */
  boxes: Map<string, THREE.Object3D>;
}

export function buildStructure(spec: StadiumSpec, layout: StadiumLayout, q: Quality): StructureBuild {
  const group = new THREE.Group();
  group.name = 'structure';
  const facade = (phi: number) => shapeRadius(spec.facade.shape, phi);
  const H = spec.facade.height;
  const c = new MeshBuilder({ color: 3 });
  const g = (v: number) => ({ color: [v, v, v] });
  const N = Math.ceil(360 / q.angularStep);

  /** Fundo da arquibancada mais externa em φ (onde começa o anel de circulação). */
  const innerEnvelope = (phi: number) => {
    let r = 0;
    for (const t of spec.tiers) if (!t.span || inSpan(t.span, phi)) r = Math.max(r, layout.back(t.id, phi));
    return r + 0.6;
  };

  // pilares da fachada
  if (spec.columns.count > 0) {
    const geo = new THREE.BoxGeometry(spec.columns.width, H, spec.columns.depth);
    geo.translate(0, H / 2, 0);
    const mat = new THREE.MeshStandardMaterial({ color: '#CDC8BE', roughness: 0.88 });
    const inst = new THREE.InstancedMesh(geo, mat, spec.columns.count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < spec.columns.count; i++) {
      const phi = spec.columns.startAngle + (i * 360) / spec.columns.count;
      const p = polarWorld(phi, facade(phi) - spec.columns.depth / 2, 0);
      const obj = new THREE.Object3D();
      obj.position.copy(p);
      obj.lookAt(0, 0, 0);
      obj.updateMatrix();
      m.copy(obj.matrix);
      inst.setMatrixAt(i, m);
    }
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = 'columns';
    group.add(inst);
  }

  const floors = [6, 13.2, 19.2, 25.4];
  for (let i = 0; i < N; i++) {
    const p0 = (i / N) * 360,
      p1 = ((i + 1) / N) * 360;
    const f0 = facade(p0) - 1.2,
      f1 = facade(p1) - 1.2;
    const e0 = innerEnvelope(p0),
      e1 = innerEnvelope(p1);
    const out0 = polarWorld(p0, 1, 0),
      out1 = polarWorld(p1, 1, 0);
    // viga de coroamento
    c.quad([polarWorld(p0, f0 + 1.2, H - 2.6), polarWorld(p0, f0 + 1.2, H), polarWorld(p1, f1 + 1.2, H), polarWorld(p1, f1 + 1.2, H - 2.6)], [out0, out0, out1, out1], g(0.9));
    c.quad([polarWorld(p0, e0, H), polarWorld(p1, e1, H), polarWorld(p1, f1 + 1.2, H), polarWorld(p0, f0 + 1.2, H)], new THREE.Vector3(0, 1, 0), g(0.78));
    // lajes: borda (vista de fora) e piso
    for (const h of floors) {
      c.quad([polarWorld(p0, f0, h - 0.7), polarWorld(p0, f0, h), polarWorld(p1, f1, h), polarWorld(p1, f1, h - 0.7)], [out0, out0, out1, out1], g(0.86));
      c.quad([polarWorld(p0, e0, h), polarWorld(p1, e1, h), polarWorld(p1, f1, h), polarWorld(p0, f0, h)], new THREE.Vector3(0, 1, 0), g(0.62));
      c.quad([polarWorld(p0, e0, h - 0.7), polarWorld(p0, f0, h - 0.7), polarWorld(p1, f1, h - 0.7), polarWorld(p1, e1, h - 0.7)], new THREE.Vector3(0, -1, 0), g(0.36));
    }
    // parede interna dos corredores (escura): não se vê através do estádio
    const in0 = polarWorld(p0, 1, 0).negate(),
      in1 = polarWorld(p1, 1, 0).negate();
    void in0;
    void in1;
    c.quad([polarWorld(p0, e0, 0), polarWorld(p1, e1, 0), polarWorld(p1, e1, H), polarWorld(p0, e0, H)], [out0, out1, out1, out0], g(0.3));
    // esplanada em volta da fachada
    const x0 = facade(p0) + 32,
      x1 = facade(p1) + 32;
    c.quad([polarWorld(p0, e0, 0.3), polarWorld(p1, e1, 0.3), polarWorld(p1, x1, 0.3), polarWorld(p0, x0, 0.3)], new THREE.Vector3(0, 1, 0), [g(0.6), g(0.6), g(1), g(1)]);
  }

  // camarotes: piso, laje, fundo e divisórias de concreto; frente de vidro
  const boxes = new Map<string, THREE.Object3D>();
  const glassB = new MeshBuilder({ color: 3 });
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
      c.quad([polarWorld(p0, a0 - 0.4, h0), polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, a1 - 0.4, h0)], new THREE.Vector3(0, 1, 0), g(0.5));
      c.quad([polarWorld(p0, a0 - 0.6, h1), polarWorld(p1, a1 - 0.6, h1), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], new THREE.Vector3(0, 1, 0), g(0.82));
      c.quad([polarWorld(p0, a0 - 0.6, h1), polarWorld(p0, a0 - 0.6, h1 + 0.5), polarWorld(p1, a1 - 0.6, h1 + 0.5), polarWorld(p1, a1 - 0.6, h1)], [in0, in0, in1, in1], g(0.88));
      c.quad([polarWorld(p0, a0 - 0.4, h0 - 0.6), polarWorld(p0, a0 - 0.4, h0), polarWorld(p1, a1 - 0.4, h0), polarWorld(p1, a1 - 0.4, h0 - 0.6)], [in0, in0, in1, in1], g(0.8));
      c.quad([polarWorld(p0, b0, h0), polarWorld(p1, b1, h0), polarWorld(p1, b1, h1), polarWorld(p0, b0, h1)], [in0, in1, in1, in0], g(bx.capacity ? 0.42 : 0.55));
      glassB.quad([polarWorld(p0, a0, h0), polarWorld(p0, a0, h1), polarWorld(p1, a1, h1), polarWorld(p1, a1, h0)], [in0, in0, in1, in1], g(1));
    }
    // divisória no início de cada camarote
    const p = bx.span.from;
    const a = r0(p);
    const side = polarWorld(p + 90, 1, 0);
    c.quad([polarWorld(p, a - 0.4, h0), polarWorld(p, a + bx.ring.depth, h0), polarWorld(p, a + bx.ring.depth, h1), polarWorld(p, a - 0.4, h1)], side, g(0.7));
    const anchor = new THREE.Object3D();
    anchor.position.copy(polarWorld(spanAt(bx.span, 0.5), r0(spanAt(bx.span, 0.5)) + bx.ring.depth / 2, h0 + bx.height / 2));
    anchor.userData = { boxId: bx.id };
    boxes.set(bx.id, anchor);
    group.add(anchor);
  }
  const glass = glassMaterial();
  const glassMesh = new THREE.Mesh(glassB.build(), glass);
  glassMesh.name = 'box-glass';
  glassMesh.renderOrder = 2;
  group.add(glassMesh);

  const mesh = new THREE.Mesh(c.build(), Object.assign(concreteMaterial('#D2CDC3'), { side: THREE.DoubleSide }));
  mesh.name = 'structure-concrete';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return { group, glass, boxes };
}
