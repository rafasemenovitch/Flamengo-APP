/**
 * Cobertura: membrana entre a abertura central e o anel de compressão, com os gomos entre os
 * cabos radiais (o caimento entre cabos dá o desenho de "roda de bicicleta" visto de cima),
 * anel de tração na borda interna com a fileira de refletores, cabos por baixo e telões.
 */
import * as THREE from 'three';

import { shapeRadius } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import { membraneMaterial, steelMaterial } from '../materials';
import type { Quality } from '../quality';
import { MeshBuilder, polarWorld } from '../world';

export interface RoofBuild {
  group: THREE.Group;
  membrane: THREE.Mesh;
  floodStrip: THREE.Mesh;
  screens: THREE.Mesh[];
  /** Raio e altura da borda interna em φ (onde ficam os refletores). */
  innerEdge: (phi: number) => { r: number; h: number };
}

export function buildRoof(spec: StadiumSpec, q: Quality): RoofBuild {
  const roof = spec.roof!;
  const group = new THREE.Group();
  group.name = 'roof';
  const K = 14;
  const N = Math.ceil(360 / (q.angularStep * 0.75));
  const ribs = Math.max(1, roof.ribs);
  const ribStep = 360 / ribs;
  const rIn = (phi: number) => shapeRadius(roof.inner, phi);
  const rOut = (phi: number) => shapeRadius(roof.outer, phi);
  const heightAt = (phi: number, t: number) => {
    // inclinação para dentro + caimento entre cabos (zero sobre o cabo, máximo no meio do gomo)
    const local = ((((phi - spec.columns.startAngle) % ribStep) + ribStep) % ribStep) / ribStep;
    const sag = 0.85 * Math.sin(Math.PI * local) ** 1.3 * Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.8;
    return roof.innerHeight + (roof.outerHeight - roof.innerHeight) * t ** 0.85 - sag;
  };

  // membrana: grade indexada (normais suaves)
  const pos: number[] = [];
  const col: number[] = [];
  const glow: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const phi = (i / N) * 360;
    const a = rIn(phi),
      b = rOut(phi);
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      polarWorld(phi, a + (b - a) * t, heightAt(phi, t), v);
      pos.push(v.x, v.y, v.z);
      // costura sobre os cabos levemente mais escura
      const local = ((((phi - spec.columns.startAngle) % ribStep) + ribStep) % ribStep) / ribStep;
      const seam = 1 - 0.05 * Math.exp(-((Math.min(local, 1 - local) * ribStep) ** 2) / 0.5);
      const edge = 1 - 0.06 * Math.exp(-((t * (b - a)) ** 2) / 4);
      col.push(seam * edge, seam * edge, seam * edge);
      // brilho noturno: forte junto à borda iluminada, some em direção à fachada
      glow.push(Math.exp(-t * 2.6) * 0.9 + 0.1);
    }
  }
  for (let i = 0; i < N; i++)
    for (let k = 0; k < K; k++) {
      const a = i * (K + 1) + k,
        b = (i + 1) * (K + 1) + k;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = membraneMaterial(roof.membrane.color);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;');
  };
  mat.customProgramCacheKey = () => 'seatmap-membrane';
  const membrane = new THREE.Mesh(geo, mat);
  membrane.name = 'roof-membrane';
  membrane.castShadow = true;
  membrane.renderOrder = 3;
  membrane.receiveShadow = true;
  group.add(membrane);

  // anel de tração (borda interna) e fileira de refletores logo abaixo
  const steel = steelMaterial('#5B5F66');
  const ringPts = (r: (phi: number) => number, h: (phi: number) => number) =>
    Array.from({ length: 180 }, (_, i) => polarWorld(i * 2, r(i * 2), h(i * 2)));
  const tension = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts(rIn, () => roof.innerHeight - 0.35), true), 360, 0.55, 8, true),
    steel
  );
  tension.castShadow = true;
  group.add(tension);
  const floodMat = new THREE.MeshStandardMaterial({ color: '#2A2C30', roughness: 0.4, metalness: 0.5, emissive: '#FFFFFF', emissiveIntensity: 0 });
  const floodStrip = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts((p) => rIn(p) + 1.2, () => roof.innerHeight - 1.3), true), 360, 0.45, 6, true),
    floodMat
  );
  floodStrip.name = 'flood-strip';
  group.add(floodStrip);

  // cabos radiais por baixo da membrana
  const cables = new MeshBuilder({ color: 3 });
  for (let i = 0; i < ribs; i++) {
    const phi = spec.columns.startAngle + i * ribStep;
    const a = rIn(phi),
      b = rOut(phi);
    const p0 = polarWorld(phi, a, roof.innerHeight - 0.5),
      p1 = polarWorld(phi, b, roof.outerHeight - 0.6);
    const side = polarWorld(phi + 90, 0.18, 0);
    const down = new THREE.Vector3(0, -1, 0);
    cables.quad([p0.clone().add(side), p1.clone().add(side), p1.clone().sub(side), p0.clone().sub(side)], down, { color: [0.3, 0.3, 0.32] });
  }
  const cableMesh = new THREE.Mesh(cables.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }));
  group.add(cableMesh);

  // anel de compressão (borda externa)
  const ring = new MeshBuilder({ color: 3 });
  const M = 240;
  for (let i = 0; i < M; i++) {
    const p0 = (i / M) * 360,
      p1 = ((i + 1) / M) * 360;
    const o0 = rOut(p0) + 0.6,
      o1 = rOut(p1) + 0.6;
    const top = roof.outerHeight + 0.5,
      bot = roof.outerHeight - 2.2;
    const out0 = polarWorld(p0, 1, 0),
      out1 = polarWorld(p1, 1, 0);
    ring.quad([polarWorld(p0, o0, bot), polarWorld(p0, o0, top), polarWorld(p1, o1, top), polarWorld(p1, o1, bot)], [out0, out0, out1, out1], { color: [0.82, 0.8, 0.76] });
    ring.quad(
      [polarWorld(p0, o0 - 2.6, top), polarWorld(p1, o1 - 2.6, top), polarWorld(p1, o1, top), polarWorld(p0, o0, top)],
      new THREE.Vector3(0, 1, 0),
      { color: [0.9, 0.88, 0.84] }
    );
    ring.quad(
      [polarWorld(p0, o0 - 2.6, bot), polarWorld(p0, o0, bot), polarWorld(p1, o1, bot), polarWorld(p1, o1 - 2.6, bot)],
      new THREE.Vector3(0, -1, 0),
      { color: [0.5, 0.49, 0.46] }
    );
  }
  const ringMesh = new THREE.Mesh(ring.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  ringMesh.castShadow = true;
  ringMesh.receiveShadow = true;
  group.add(ringMesh);

  // telões presos sob a borda interna, voltados para o campo (sem conteúdo nem marca)
  const screens: THREE.Mesh[] = [];
  for (const s of spec.screens) {
    const r = rIn(s.angle) + 2;
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(s.width + 0.8, s.height + 0.8, 1.2), steelMaterial('#222428'));
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(s.width, s.height),
      new THREE.MeshStandardMaterial({ color: '#0B0E14', roughness: 0.3, metalness: 0.1, emissive: '#1C2A3A', emissiveIntensity: 0.6 })
    );
    face.position.z = 0.61;
    g.add(frame, face);
    g.position.copy(polarWorld(s.angle, r, roof.innerHeight - 2.5 - s.height / 2));
    g.lookAt(0, g.position.y - 2, 0);
    frame.castShadow = true;
    group.add(g);
    screens.push(face);
  }

  return {
    group,
    membrane,
    floodStrip,
    screens,
    innerEdge: (phi) => ({ r: rIn(phi), h: roof.innerHeight - 1.3 }),
  };
}
