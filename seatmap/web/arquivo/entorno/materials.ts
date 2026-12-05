/** Materiais do entorno (arquivado junto com ele). */
import * as THREE from 'three';

/** Superfícies do entorno, com a cor por vértice (variação e oclusão). */
export function groundMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
}

/**
 * Prédios do entorno: volumes claros. À noite, janelas acesas ao acaso (emissivo no shader,
 * só nas paredes), sem textura nenhuma.
 */
export function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, vertexColors: true });
  const uniforms = { uNight: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos; varying vec3 vWorldNormal;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWorldPos; varying vec3 vWorldNormal; uniform float uNight;
float bHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNight > 0.0 && abs(vWorldNormal.y) < 0.5) {
  vec2 a = abs(vWorldNormal.x) > abs(vWorldNormal.z) ? vWorldPos.zy : vWorldPos.xy;
  vec2 cell = floor(vec2(a.x / 3.2, a.y / 3.2));
  vec2 in_ = fract(vec2(a.x / 3.2, a.y / 3.2));
  float win = step(0.22, in_.x) * step(in_.x, 0.78) * step(0.3, in_.y) * step(in_.y, 0.8);
  float lit = step(0.62, bHash(vec3(cell, floor(vWorldPos.x * 0.05 + vWorldPos.z * 0.07))));
  float warm = bHash(vec3(cell.yx, 9.0));
  totalEmissiveRadiance += uNight * win * lit * mix(vec3(1.0, 0.78, 0.5), vec3(0.85, 0.9, 1.0), warm) * 1.6 * step(0.5, a.y);
}`
      );
  };
  m.customProgramCacheKey = () => 'seatmap-building';
  return Object.assign(m, { userData: { uniforms } });
}
