/**
 * Gramado: textura desenhada em canvas (faixas de corte, variação de cor, linhas pela regra:
 * área de 16,5 m, pequena área de 5,5 m, pênalti a 11 m, círculo de 9,15 m), gols com rede,
 * placas de LED genéricas (sem marca) e bancos de reservas.
 */
import * as THREE from 'three';

import { shapeRadius } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import { steelMaterial } from '../materials';
import { hash1, polarWorld, toWorld } from '../world';

export interface PitchBuild {
  group: THREE.Group;
  ledMaterial: THREE.MeshStandardMaterial;
  /** Ponto acima da boca do túnel dos jogadores (para o app escrever o nome na vista), se houver. */
  tunnelPoint: THREE.Vector3 | null;
}

function pitchTexture(spec: StadiumSpec, halfU: number, halfV: number, anisotropy: number) {
  const PX = 14; // pixels por metro
  const W = Math.min(4096, Math.ceil(halfU * 2 * PX)),
    H = Math.min(4096, Math.ceil(halfV * 2 * PX));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  // eixo x do canvas = u (comprimento), y = v
  const X = (u: number) => ((u + halfU) / (2 * halfU)) * W;
  const Y = (v: number) => ((halfV - v) / (2 * halfV)) * H;
  const m = W / (2 * halfU);
  const L = spec.pitch.length / 2,
    Wd = spec.pitch.width / 2;

  ctx.fillStyle = '#3F7F38';
  ctx.fillRect(0, 0, W, H);
  // faixas de corte (no comprimento, alternando claro e escuro), estendidas até a mureta
  const n = spec.pitch.stripes;
  const sw = (2 * L) / n;
  for (let i = -8; i < n + 8; i++) {
    const u0 = -L + i * sw;
    ctx.fillStyle = i % 2 === 0 ? '#4A8C3F' : '#3C7A35';
    ctx.fillRect(X(u0), 0, sw * m + 1, H);
  }
  // variação fina (manchas e grão)
  for (let i = 0; i < 9000; i++) {
    const x = hash1(i, 1) * W,
      y = hash1(i, 2) * H;
    const r = 2 + hash1(i, 3) * 18;
    ctx.fillStyle = hash1(i, 4) > 0.5 ? 'rgba(255,255,220,0.025)' : 'rgba(0,30,0,0.035)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // desgaste leve nas áreas e no círculo central
  const wear = (u: number, v: number, rad: number, a: number) => {
    const gr = ctx.createRadialGradient(X(u), Y(v), 0, X(u), Y(v), rad * m);
    gr.addColorStop(0, `rgba(140,140,90,${a})`);
    gr.addColorStop(1, 'rgba(140,140,90,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  };
  wear(L - 6, 0, 9, 0.12);
  wear(-L + 6, 0, 9, 0.12);
  wear(0, 0, 12, 0.06);

  // linhas (12 cm)
  ctx.strokeStyle = 'rgba(250,250,245,0.92)';
  ctx.lineWidth = 0.12 * m;
  const line = (pts: [number, number][]) => {
    ctx.beginPath();
    pts.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
    ctx.stroke();
  };
  line([[-L, -Wd], [L, -Wd], [L, Wd], [-L, Wd], [-L, -Wd]]);
  line([[0, -Wd], [0, Wd]]);
  ctx.beginPath();
  ctx.arc(X(0), Y(0), 9.15 * m, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(250,250,245,0.95)';
  for (const s of [1, -1]) {
    const gl = s * L;
    line([[gl, -20.16], [gl - s * 16.5, -20.16], [gl - s * 16.5, 20.16], [gl, 20.16]]);
    line([[gl, -9.16], [gl - s * 5.5, -9.16], [gl - s * 5.5, 9.16], [gl, 9.16]]);
    const spot = gl - s * 11;
    ctx.beginPath();
    ctx.arc(X(spot), Y(0), 0.16 * m, 0, Math.PI * 2);
    ctx.fill();
    // meia-lua: arco de 9,15 m do ponto de pênalti, fora da área
    const ang = Math.acos(5.5 / 9.15);
    ctx.beginPath();
    if (s > 0) ctx.arc(X(spot), Y(0), 9.15 * m, Math.PI - ang, Math.PI + ang);
    else ctx.arc(X(spot), Y(0), 9.15 * m, -ang, ang);
    ctx.stroke();
    for (const vs of [1, -1]) {
      ctx.beginPath();
      const start = s > 0 ? (vs > 0 ? Math.PI / 2 : Math.PI) : vs > 0 ? 0 : -Math.PI / 2;
      ctx.arc(X(gl), Y(vs * Wd), 1 * m, start, start + Math.PI / 2);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(X(0), Y(0), 0.16 * m, 0, Math.PI * 2);
  ctx.fill();

  // sombra de contato junto à mureta (escurece a borda do gramado)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.beginPath();
  for (let d = 0; d <= 360; d += 1) {
    const r = shapeRadius(spec.bowlFront.shape, d);
    const u = r * Math.cos((d * Math.PI) / 180),
      v = r * Math.sin((d * Math.PI) / 180);
    if (d) ctx.lineTo(X(u), Y(v));
    else ctx.moveTo(X(u), Y(v));
  }
  // traços sobrepostos (do mais largo ao mais fino) no lugar de desfoque: borda suave e barata
  ctx.lineJoin = 'round';
  for (let k = 8; k >= 1; k--) {
    ctx.lineWidth = k * 0.9 * m;
    ctx.strokeStyle = `rgba(150,150,150,${0.09})`;
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function netTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d')!;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 64; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 64);
    ctx.moveTo(0, i);
    ctx.lineTo(64, i);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildPitch(spec: StadiumSpec, anisotropy: number): PitchBuild {
  const group = new THREE.Group();
  group.name = 'pitch';
  // grama até a mureta (contorno da borda frontal)
  const shape = new THREE.Shape();
  let halfU = 0,
    halfV = 0;
  for (let d = 0; d < 360; d += 1) {
    const r = shapeRadius(spec.bowlFront.shape, d) + 0.3;
    const u = r * Math.cos((d * Math.PI) / 180),
      v = r * Math.sin((d * Math.PI) / 180);
    halfU = Math.max(halfU, Math.abs(u));
    halfV = Math.max(halfV, Math.abs(v));
    // shape no plano (x = v, y = u) para depois deitar
    if (d === 0) shape.moveTo(v, u);
    else shape.lineTo(v, u);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  // UV pelo retângulo envolvente: (u, v) → canvas
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getX(i),
      u = pos.getY(i);
    uv[i * 2] = (u + halfU) / (2 * halfU);
    uv[i * 2 + 1] = (v + halfV) / (2 * halfV);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // deita: (x = v, y = u) → (x = v, z = −u)
  geo.rotateX(-Math.PI / 2);
  const grass = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ map: pitchTexture(spec, halfU, halfV, anisotropy), roughness: 0.93, metalness: 0 })
  );
  grass.receiveShadow = true;
  grass.name = 'pitch';
  group.add(grass);

  // gols: traves brancas e rede
  const L = spec.pitch.length / 2;
  const { width: gw, height: gh, depth: gd } = spec.pitch.goal;
  const post = new THREE.MeshStandardMaterial({ color: '#F4F4F2', roughness: 0.35 });
  const net = new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.2, depthWrite: false });
  for (const s of [1, -1]) {
    const goal = new THREE.Group();
    const cyl = (len: number) => new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8), post);
    const l = cyl(gh),
      r = cyl(gh),
      bar = cyl(gw);
    l.position.set(-gw / 2, gh / 2, 0);
    r.position.set(gw / 2, gh / 2, 0);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, gh, 0);
    for (const p of [l, r, bar]) p.castShadow = true;
    goal.add(l, r, bar);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), net);
    back.position.set(0, gh / 2, -gd);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), net);
    top.rotation.x = Math.PI / 2;
    top.position.set(0, gh, -gd / 2);
    const sides = [-1, 1].map((k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(gd, gh), net);
      m.rotation.y = Math.PI / 2;
      m.position.set((k * gw) / 2, gh / 2, -gd / 2);
      return m;
    });
    (net.map as THREE.Texture).repeat.set(gw * 6, gh * 6);
    goal.add(back, top, ...sides);
    goal.position.copy(toWorld(s * L, 0, 0));
    goal.rotation.y = s > 0 ? 0 : Math.PI;
    group.add(goal);
  }

  // placas de LED em volta do campo (painéis neutros, sem marca)
  const off = spec.ledBoards.offset;
  const ledMaterial = new THREE.MeshStandardMaterial({ color: '#0E1013', roughness: 0.35, metalness: 0.2, emissive: '#C9D4E6', emissiveIntensity: 0.18 });
  const W = spec.pitch.width / 2;
  const runs: [number, number, number, number][] = [
    [-L, W + off, L, W + off],
    [-L, -W - off, -12, -W - off],
    [12, -W - off, L, -W - off],
    [L + off + 1, -W + 2, L + off + 1, W - 2],
    [-L - off - 1, -W + 2, -L - off - 1, W - 2],
  ];
  for (const [u0, v0, u1, v1] of runs) {
    const len = Math.hypot(u1 - u0, v1 - v0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(len, spec.ledBoards.height, 0.25), ledMaterial);
    b.position.copy(toWorld((u0 + u1) / 2, (v0 + v1) / 2, spec.ledBoards.height / 2));
    b.rotation.y = Math.atan2(u1 - u0, v1 - v0);
    b.castShadow = true;
    group.add(b);
  }

  // bancos de reservas: cobertura de policarbonato fumê
  const bench = new THREE.MeshStandardMaterial({ color: '#1C1E22', roughness: 0.3, metalness: 0.3, transparent: true, opacity: 0.75 });
  for (const b of spec.pitch.benches) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.length, 1.5, 1.8), bench);
    m.position.copy(toWorld(b.u, b.v, 0.75));
    m.castShadow = true;
    group.add(m);
  }
  // túnel dos jogadores: a cobertura de saída, da parede da arquibancada até a beira do campo,
  // clara, com a boca escura virada para o gramado e um contorno escuro (se vê do outro lado do estádio)
  let tunnelPoint: THREE.Vector3 | null = null;
  const tn = spec.pitch.tunnel;
  if (tn) {
    const len = 5.5,
      h = 2.7;
    // do lado da parede (|v| maior) para o campo
    const dir = Math.sign(tn.v) || -1;
    const cu = tn.u,
      cv = tn.v - dir * (len / 2);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(tn.width, h, len), new THREE.MeshStandardMaterial({ color: '#F1F0EC', roughness: 0.6 }));
    tube.position.copy(toWorld(cu, cv, h / 2));
    tube.castShadow = true;
    tube.name = 'tunnel';
    group.add(tube);
    // boca escura na ponta do campo
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(tn.width * 0.78, h * 0.82), new THREE.MeshBasicMaterial({ color: '#0B0B0C' }));
    mouth.position.copy(toWorld(cu, cv - dir * (len / 2 + 0.02), h * 0.42));
    mouth.lookAt(toWorld(cu, cv - dir * 10, h * 0.42));
    group.add(mouth);
    // contorno escuro em volta do teto e da frente
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(tube.geometry), new THREE.LineBasicMaterial({ color: '#141416' }));
    edges.position.copy(tube.position);
    group.add(edges);
    tunnelPoint = toWorld(cu, cv - dir * (len / 2), h + 0.6);
  }
  void polarWorld;
  return { group, ledMaterial, tunnelPoint };
}
