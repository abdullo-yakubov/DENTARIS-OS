// Materials of the tooth stage. Tissue colours are drawn in the shaders from anatomy (height over the neck, depth in the
// tissue, occlusion baked into the asset), so no textures are downloaded.
import * as THREE from 'three'

type Uniforms = Record<string, THREE.IUniform>
/** A three.js material together with the uniforms that the stage drives. */
export type Skin<T extends THREE.Material = THREE.Material> = T & { u: Uniforms }

export const TEAL = new THREE.Color('#2dd4bf')
const color = (hex: string) => ({ value: new THREE.Color(hex) })

const NOISE = /* glsl */ `
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** Noise that fades to its mean before it gets finer than a pixel. */
float fine(vec3 p) { vec3 w = fwidth(p); return mix(noise3(p), 0.5, smoothstep(0.35, 0.9, max(w.x, max(w.y, w.z)))); }
`

/** Must stay in step with \`surfaceAt\` in anatomy.ts. Order of the ids: M, O, D, B, L. The second value is 0 on a border. */
const SURFACE = /* glsl */ `
vec2 surfaceAt(vec3 p, float posterior) {
  float r = length(p.xz), side = abs(abs(p.x) - abs(p.z)) * 1.6, id = abs(p.x) > abs(p.z) ? (p.x > 0.0 ? 0.0 : 2.0) : (p.z > 0.0 ? 3.0 : 4.0);
  if (posterior > 0.5) {
    float limit = 0.72 + 0.35 * max(0.0, p.y - 0.8);
    if (p.y > 0.45 && r < limit) return vec2(1.0, min((limit - r) * 3.0, (p.y - 0.45) * 4.0));
    return vec2(id, min(side, p.y > 0.45 ? (r - limit) * 3.0 : 1.0));
  }
  if (p.y > 0.88) return vec2(1.0, (p.y - 0.88) * 12.0);
  return vec2(id, min(side, (0.88 - p.y) * 8.0));
}
/** 0 dots, 1 lattice, 2 solid, 3 stripes, 4 rings: a kind of record is never told by colour alone. */
float pattern(float kind, vec2 q) {
  float w = max(fwidth(q.x), fwidth(q.y)) * 1.2, d;
  if (kind < 0.5) { vec2 c = fract(q / 1.15) - 0.5; d = 0.32 - length(c); w /= 1.15; }
  else if (kind < 1.5) { vec2 c = abs(fract(vec2(q.x + q.y, q.x - q.y) / 1.7) - 0.5); d = 0.11 - min(c.x, c.y); w /= 1.2; }
  else if (kind < 2.5) return 1.0;
  else if (kind < 3.5) { d = 0.26 - abs(fract((q.x + q.y) / 1.5) - 0.5); w /= 1.1; }
  else { d = 0.13 - abs(length(fract(q / 1.9) - 0.5) - 0.3); w /= 1.9; }
  return smoothstep(-w, w, d);
}
`
const MARKS = /* glsl */ `
uniform vec4 uMarks[5];
uniform float uPatterns[5];
/** Colour and strength of the record painted on this point of the crown. */
vec4 markAt(vec4 at, vec3 local) {
  vec2 s = surfaceAt(at.xyz, at.w);
  int id = int(s.x + 0.5);
  vec4 m = uMarks[id];
  if (m.a <= 0.0) return vec4(0.0);
  vec2 q = id == 1 ? local.xz : id > 2 ? local.xy : local.zy;
  return vec4(m.rgb, m.a * smoothstep(0.03, 0.16, s.y) * smoothstep(0.05, 0.14, at.y) * mix(0.26, 0.92, pattern(uPatterns[id], q)));
}
`
/** The part of a model above the scanning level is shown as a hologram, the part below as living tissue. */
const DISSOLVE = /* glsl */ `
uniform float uScan;
uniform vec4 uDissolve; // amount, axis start, axis length, unused
uniform vec3 uAccent;
float burn = 0.0;
void dissolve(vec3 local, float worldY) {
  if (worldY > uScan) discard;
  burn = exp(-(uScan - worldY) * 1.6);
  if (uDissolve.x > 0.0) {
    float n = (noise3(local * 0.7) * 0.6 + noise3(local * 2.3) * 0.4) * 0.45 + clamp((local.y - uDissolve.y) / uDissolve.z, 0.0, 1.0) * 0.55, e = n - (uDissolve.x * 1.1 - 0.08);
    if (e < 0.0) discard;
    burn = max(burn, 1.0 - smoothstep(0.0, 0.05, e));
  }
}
`
const BUMP = /* glsl */ `
vec3 bump(vec3 n, float h, float k, float facing) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, n), b = cross(n, dx);
  float det = dot(dx, a) * facing;
  return normalize(abs(det) * n - k * sign(det) * (dFdx(h) * a + dFdy(h) * b));
}
`

const shared = (): Uniforms => ({ uScan: { value: 1e4 }, uDissolve: { value: new THREE.Vector4(0, 0, 1, 0) }, uAccent: { value: TEAL } })

function patch<T extends THREE.Material>(material: T, key: string, u: Uniforms, vertex: [string, string][], fragment: [string, string][]): Skin<T> {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    const apply = (source: string, changes: [string, string][]) => changes.reduce((s, [at, code]) => {
      if (!s.includes(at)) throw new Error(`three.js shader has changed: ${at} not found`)
      return s.replace(at, code)
    }, source)
    shader.vertexShader = apply(shader.vertexShader, vertex)
    shader.fragmentShader = apply(shader.fragmentShader, fragment)
  }
  material.customProgramCacheKey = () => `teeth-${key}`
  return Object.assign(material, { u })
}

const SURFACE_VERTEX: [string, string][] = [
  ['#include <common>', '#include <common>\nattribute vec4 aShade; attribute vec4 aPlace; varying vec4 vShade; varying vec4 vPlace; varying vec3 vLocal; varying float vWorldY;'],
  ['#include <begin_vertex>', '#include <begin_vertex>\nvShade = aShade; vPlace = aPlace; vLocal = position; vWorldY = (modelMatrix * vec4(position, 1.0)).y;'],
]
const SURFACE_VARYINGS = 'varying vec4 vShade; varying vec4 vPlace; varying vec3 vLocal; varying float vWorldY;'
/** Baked occlusion darkens crevices; light that bounces there comes back warmer. */
const OCCLUDE = (occ: string, tint: string) => /* glsl */ `
float occ = ${occ};
vec3 occTint = pow(vec3(occ), ${tint});
float occSpec = clamp(pow(saturate(dot(normal, geometryViewDir)) + occ, 2.0) - 1.0 + occ, 0.0, 1.0);
reflectedLight.indirectDiffuse *= occTint; reflectedLight.directDiffuse *= mix(vec3(1.0), occTint, 0.85);
reflectedLight.indirectSpecular *= occSpec; reflectedLight.directSpecular *= occSpec;
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect *= occSpec; clearcoatSpecularDirect *= occSpec;
#endif
`

/** Outer surface: enamel on the crown, cementum on the root. */
export function toothSkin(): Skin<THREE.MeshPhysicalMaterial> {
  const u: Uniforms = {
    ...shared(), uNear: { value: 1 }, uGum: { value: 1 }, uSunk: { value: 1e4 }, uDetail: { value: 0 }, uGlow: { value: 0 }, uDim: { value: 0 },
    uMarks: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uPatterns: { value: [0, 0, 0, 0, 0] },
    uBody: color('#f1e7d6'), uNeck: color('#e3c898'), uEdge: color('#c3ccd2'), uRoot: color('#d3b482'),
  }
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.85, clearcoatRoughness: 0.11, ior: 1.55 })
  return patch(m, 'tooth', u, SURFACE_VERTEX, [
    ['#include <common>', `#include <common>\n${SURFACE_VARYINGS}\nuniform float uNear, uGum, uSunk, uDetail, uGlow, uDim; uniform vec3 uBody, uNeck, uEdge, uRoot;\n${NOISE}${SURFACE}${MARKS}${DISSOLVE}`],
    ['#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>\n${BUMP}`],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ndissolve(vLocal, vWorldY);\nif (vLocal.y < -uSunk) discard;'],
    ['#include <color_fragment>', /* glsl */ `
float neck = (vShade.w - 0.5) * 4.0, root = 1.0 - smoothstep(-0.07, 0.07, neck + (noise3(vLocal * 3.0) - 0.5) * 0.14);
float front = 1.0 - vPlace.w, height = vPlace.y;
vec3 enamel = mix(uNeck, uBody, smoothstep(-0.05, 0.5, height));
enamel = mix(enamel, uEdge, front * smoothstep(0.62, 1.0, height) * 0.62);
enamel *= 0.94 + 0.1 * (noise3(vLocal * 0.8) * 0.6 + noise3(vLocal * 2.1) * 0.4);
float cleft = 1.0 - vShade.x;
enamel *= mix(vec3(1.0), vec3(0.66, 0.5, 0.35), smoothstep(0.38, 0.95, cleft) * vPlace.w);
vec3 cement = uRoot * (0.86 + 0.22 * noise3(vLocal * vec3(2.4, 0.6, 2.4)) + 0.08 * fine(vLocal * 9.0));
diffuseColor.rgb = mix(enamel, cement, root) * (1.0 - 0.62 * uDim);
vec4 mark = markAt(vPlace, vLocal);
mark.a *= 1.0 - root;
diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb, mark.a);`],
    ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, root);'],
    ['#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
if (uDetail > 0.0) {
  float rings = sin(vLocal.y * 17.0 + noise3(vLocal * 0.9) * 5.0) * 0.005 * (1.0 - smoothstep(0.15, 0.7, height)) * (1.0 - smoothstep(0.4, 1.2, fwidth(vLocal.y * 17.0)));
  float relief = mix(rings + (noise3(vLocal * 1.6) - 0.5) * 0.03, (fine(vLocal * vec3(5.0, 2.0, 5.0)) - 0.5) * 0.09 + (fine(vLocal * 13.0) - 0.5) * 0.03, root);
  normal = bump(normal, relief, uDetail, faceDirection);
}`],
    ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - 0.9 * root) * (1.0 - 0.4 * mark.a);'],
    ['#include <aomap_fragment>', /* glsl */ `${OCCLUDE('vShade.x * mix(1.0, vShade.y, uNear) * mix(1.0, vShade.z, uGum)', 'vec3(0.78, 1.06, 1.2)')}
float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0);
// light scattered inside the enamel lifts the shaded side and the thin edge
totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.1 * front * smoothstep(0.7, 1.0, height)) * occ;
totalEmissiveRadiance += uAccent * (rim * 0.9 + 0.07) * uGlow + uAccent * burn * 1.6 + mark.rgb * mark.a * 0.16;`],
  ])
}

/** Gum: wet, stippled, darker towards the fold; it thins out to nothing at the far edge. */
export function gumSkin(): Skin<THREE.MeshPhysicalMaterial> {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.44, clearcoat: 0.6, clearcoatRoughness: 0.24, side: THREE.DoubleSide, transparent: true })
  return patch(m, 'gum', { ...shared(), uLight: color('#e59a93'), uDeep: color('#a94a50') }, [
    ['#include <common>', '#include <common>\nattribute vec2 aShade; varying vec2 vShade; varying vec3 vLocal; varying float vWorldY;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\nvShade = aShade; vLocal = position; vWorldY = (modelMatrix * vec4(position, 1.0)).y;'],
  ], [
    ['#include <common>', `#include <common>\nvarying vec2 vShade; varying vec3 vLocal; varying float vWorldY; uniform vec3 uLight, uDeep;\n${NOISE}${DISSOLVE}`],
    ['#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>\n${BUMP}`],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ndissolve(vLocal, vWorldY);'],
    ['#include <color_fragment>', /* glsl */ `
float depth = vShade.y * 12.0, veins = noise3(vLocal * vec3(0.55, 0.3, 0.55)) * 0.6 + noise3(vLocal * 1.4) * 0.4;
diffuseColor.rgb = mix(uLight, uDeep, clamp(smoothstep(0.5, 9.0, depth) * 0.75 + (veins - 0.5) * 0.3, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, uLight * 1.04, exp(-depth * 1.6) * 0.5);
float fade = 1.0 - smoothstep(7.4, 11.4, depth);
diffuseColor.a = fade;`],
    ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bump(normal, (fine(vLocal * 2.2) - 0.5) * 0.05 + (noise3(vLocal * 0.9) - 0.5) * 0.16, smoothstep(0.6, 2.5, depth), faceDirection);'],
    ['#include <aomap_fragment>', `${OCCLUDE('vShade.x', 'vec3(0.8, 1.15, 1.15)')}
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.1, 0.03, 0.03) * occ + uAccent * burn * 1.4;`],
  ])
}

export type Tissue = 'enamel' | 'core'
/** The face of the cut: what a polished section of a tooth looks like under a lens. */
export function faceSkin(tissue: Tissue): Skin<THREE.MeshPhysicalMaterial> {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.18, side: THREE.DoubleSide })
  const u: Uniforms = { ...shared(), uGlow: { value: 0 }, uDim: { value: 0 }, uLaser: { value: 0 }, uTime: { value: 0 } }
  return patch(m, `face-${tissue}`, u, [
    ['#include <common>', '#include <common>\nattribute float aDepth, aNeck; attribute vec3 aColumn; varying float vDepth, vNeck, vWorldY; varying vec3 vColumn, vLocal;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\nvDepth = aDepth; vNeck = aNeck; vColumn = aColumn; vLocal = position; vWorldY = (modelMatrix * vec4(position, 1.0)).y;'],
  ], [
    ['#include <common>', `#include <common>\nvarying float vDepth, vNeck, vWorldY; varying vec3 vColumn, vLocal; uniform float uGlow, uDim, uLaser, uTime;\n${NOISE}${DISSOLVE}`],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ndissolve(vLocal, vWorldY);'],
    ['#include <color_fragment>', /* glsl */ `
float px = max(fwidth(vDepth), 1e-4), border = 1.0 - smoothstep(0.6, 1.9, abs(vDepth - 1.0) / px), skin = 1.0 - smoothstep(0.6, 1.8, vDepth / px);
${tissue === 'enamel' ? /* glsl */ `
float rods = fine(vColumn * 6.5) * 0.6 + fine(vColumn * 14.0) * 0.4;
float wave = vDepth * 4.2 + vColumn.y * 0.85 + noise3(vColumn * 0.6) * 1.1, striae = smoothstep(0.62, 1.0, 0.5 + 0.5 * sin(wave * 6.2832)) * (1.0 - smoothstep(0.25, 0.6, fwidth(wave)));
vec3 tint = mix(vec3(0.70, 0.79, 0.86), vec3(0.93, 0.87, 0.74), smoothstep(0.1, 1.0, vDepth));
tint *= 0.86 + 0.22 * rods;
tint = mix(tint, tint * vec3(0.8, 0.7, 0.56), striae * 0.42);
tint = mix(tint, vec3(1.0, 0.93, 0.78), border * 0.5);` : /* glsl */ `
float k = clamp(vDepth - 1.0, 0.0, 1.0);
// tubules run from the pulp to the enamel in a gentle S
vec3 bent = vColumn + vec3(0.22, 0.55, 0.22) * sin(k * 5.2) * (1.0 - 0.5 * k);
float tubules = fine(bent * 8.0) * 0.55 + fine(bent * 17.0) * 0.45, bands = noise3(vColumn * 0.7 + vec3(0.0, k * 2.0, 0.0));
vec3 tint = mix(vec3(0.86, 0.66, 0.36), vec3(0.74, 0.47, 0.22), smoothstep(0.0, 1.0, k));
tint *= 0.74 + 0.42 * tubules + 0.16 * (bands - 0.5);
tint = mix(tint, vec3(0.86, 0.42, 0.34), smoothstep(0.9, 0.99, k) * 0.7);
if (vDepth < 1.0) tint = vec3(0.60, 0.47, 0.29) * (0.88 + 0.2 * sin(vDepth * 19.0));
tint = mix(tint, vec3(0.98, 0.86, 0.6), border * step(0.0, vNeck) * 0.6);`}
diffuseColor.rgb = tint * (1.0 - 0.6 * uDim);`],
    ['#include <aomap_fragment>', /* glsl */ `
float sweep = exp(-abs(fract(vLocal.y * 0.045 - uTime * 0.22) - 0.5) * 26.0);
totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.2 * uGlow) + uAccent * (uGlow * (0.5 * border + 0.55 * skin + 0.1 * sweep) + uLaser * (0.3 + 1.4 * max(skin, border)) + burn * 1.8);`],
  ])
}

export type Inner = 'enamelBack' | 'dentin' | 'cavity'
/** Surfaces that only an opened tooth shows: the inside of the enamel cap, the dentin under it, the wall of the pulp chamber. */
export function innerSkin(kind: Inner): Skin<THREE.MeshPhysicalMaterial> {
  const look = { enamelBack: ['#e8dcc4', 0.5, 0.35], dentin: ['#dfb673', 0.5, 0.3], cavity: ['#c9705c', 0.55, 0.45] } as const, [tint, roughness, clearcoat] = look[kind]
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness, clearcoat, clearcoatRoughness: 0.35, side: kind === 'dentin' ? THREE.FrontSide : THREE.BackSide })
  return patch(m, 'inner', { ...shared(), uGlow: { value: 0 }, uDim: { value: 0 } }, SURFACE_VERTEX, [
    ['#include <common>', `#include <common>\n${SURFACE_VARYINGS}\nuniform float uGlow, uDim;\n${NOISE}${DISSOLVE}`],
    ['#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>\n${BUMP}`],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ndissolve(vLocal, vWorldY);'],
    ['#include <color_fragment>', 'diffuseColor.rgb *= (0.86 + 0.18 * fine(vLocal * 6.0) + 0.12 * (noise3(vLocal * 1.1) - 0.5)) * (1.0 - 0.6 * uDim);'],
    ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bump(normal, (fine(vLocal * 5.0) - 0.5) * 0.06 + (fine(vLocal * 12.0) - 0.5) * 0.025, 1.0, faceDirection);'],
    ['#include <aomap_fragment>', `${OCCLUDE('mix(1.0, vShade.x, 0.7)', 'vec3(0.8, 1.05, 1.15)')}
totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.16 * uGlow) + uAccent * (burn * 1.8 + uGlow * 0.35 * pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0));`],
  ])
}

/** Living pulp: translucent, wet, with a slow wave of blood filling. */
export function pulpSkin(): Skin<THREE.MeshPhysicalMaterial> {
  const m = new THREE.MeshPhysicalMaterial({ color: '#d8485a', roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12, transparent: true })
  return patch(m, 'pulp', { ...shared(), uTime: { value: 0 }, uBeat: { value: 0 }, uLit: { value: 0 }, uClear: { value: 0 } }, [
    ['#include <common>', '#include <common>\nvarying vec3 vLocal; varying float vWorldY; uniform float uBeat;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uBeat * 0.05;\nvLocal = position; vWorldY = (modelMatrix * vec4(position, 1.0)).y;'],
  ], [
    ['#include <common>', `#include <common>\nvarying vec3 vLocal; varying float vWorldY; uniform float uTime, uBeat, uLit, uClear;\n${NOISE}${DISSOLVE}`],
    ['#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>\n${BUMP}`],
    ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bump(normal, (fine(vLocal * 3.0) - 0.5) * 0.1, 1.0, faceDirection);'],
    ['#include <aomap_fragment>', /* glsl */ `
float edge = pow(1.0 - saturate(dot(normal, geometryViewDir)), 1.7), flesh = noise3(vLocal * 2.2 + vec3(0.0, uTime * 0.15, 0.0));
diffuseColor.a = mix(1.0, clamp(0.30 + 0.75 * edge + 0.12 * flesh, 0.0, 1.0), uClear);
totalEmissiveRadiance += vec3(0.95, 0.20, 0.22) * (0.10 + 0.5 * edge * uLit + 0.22 * uBeat * (0.4 + flesh)) + vec3(1.0, 0.45, 0.3) * edge * edge * 0.5 * uLit;`],
  ])
}

export type VesselKind = 'artery' | 'vein' | 'nerve'
/** Blood pulses up the artery, drains down the vein; quick signals run down the nerve. */
export function vesselSkin(kind: VesselKind): Skin<THREE.MeshStandardMaterial> {
  const look = { artery: ['#e0202c', '#ff5a4a', 1, 0.42, 0.34], vein: ['#2f55d8', '#5a86ff', -1, 0.3, 0.3], nerve: ['#f2c33a', '#fff3b0', -1, 1.5, 0.05] } as const, [tint, light, way, speed, width] = look[kind]
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.35 })
  return patch(m, 'vessel', { uTime: { value: 0 }, uLit: { value: 0 }, uLight: color(light), uGrow: { value: 0 }, uWave: { value: new THREE.Vector3(way * speed, width, 1 / 13) } }, [
    ['#include <common>', '#include <common>\nattribute float aAlong; varying float vWave, vAlong; uniform float uTime; uniform vec3 uWave;'],
    ['#include <begin_vertex>', `#include <begin_vertex>
float phase = fract(aAlong * uWave.z - uTime * uWave.x), near = min(phase, 1.0 - phase);
vAlong = aAlong;
vWave = exp(-pow(near / uWave.y * 2.6, 2.0));
transformed += normalize(normal) * vWave * uWave.y * 0.12;`],
  ], [
    ['#include <common>', '#include <common>\nvarying float vWave, vAlong; uniform float uLit, uGrow; uniform vec3 uLight;'],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vAlong > uGrow) discard;'],
    ['#include <aomap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (0.12 + 0.25 * uLit) + uLight * vWave * (0.25 + 0.85 * uLit);'],
  ])
}

const HOLO_VERTEX = /* glsl */ `
varying vec3 vN, vV, vLocal; varying float vWorldY;
#ifdef SURFACE_DATA
attribute vec4 aShade, aPlace; varying vec4 vShade, vPlace;
#endif
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0), view = viewMatrix * world;
  vN = normalMatrix * normal; vV = -view.xyz; vLocal = position; vWorldY = world.y;
#ifdef SURFACE_DATA
  vShade = aShade; vPlace = aPlace;
#endif
  gl_Position = projectionMatrix * view;
}`
/** Light model for the see-through look: bright silhouettes, the neck line and the records of the chart. */
export function glassSkin(tint: THREE.ColorRepresentation, options: { surface?: boolean; rim?: number; fill?: number; power?: number; side?: THREE.Side } = {}): Skin<THREE.ShaderMaterial> {
  const u: Uniforms = {
    uTint: { value: new THREE.Color(tint) }, uStrength: { value: 1 }, uScan: { value: -1e4 }, uReveal: { value: new THREE.Vector4(1, 0, 1, 0) }, uTime: { value: 0 }, uGlow: { value: 0 }, uAccent: { value: TEAL },
    uShape: { value: new THREE.Vector3(options.fill ?? 0.035, options.rim ?? 0.62, options.power ?? 2.4) },
    uMarks: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uPatterns: { value: [0, 0, 0, 0, 0] },
  }
  const m = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: HOLO_VERTEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: options.side ?? THREE.FrontSide, toneMapped: false,
    defines: options.surface ? { SURFACE_DATA: '' } : {},
    fragmentShader: /* glsl */ `
varying vec3 vN, vV, vLocal; varying float vWorldY;
uniform vec3 uTint, uShape, uAccent; uniform vec4 uReveal; uniform float uStrength, uScan, uTime, uGlow;
${NOISE}
#ifdef SURFACE_DATA
varying vec4 vShade, vPlace;
${SURFACE}${MARKS}
#endif
void main() {
  if (vWorldY < uScan) discard;
  float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uShape.z), line = 0.5 + 0.5 * sin(vLocal.y * 9.0 + uTime * 1.2);
  vec3 light = uTint * (uShape.x + uShape.y * edge + 0.03 * line * line);
#ifdef SURFACE_DATA
  light += uTint * exp(-abs(vShade.w - 0.5) * 30.0) * 0.22;
  vec4 mark = markAt(vPlace, vLocal);
  light = mix(light, mark.rgb * (0.35 + 0.65 * edge), mark.a * 0.75);
#endif
  light += uAccent * uGlow * (0.10 + 0.8 * edge) + uAccent * exp(-(vWorldY - uScan) * 1.6) * 0.8;
  if (uReveal.x < 1.0) {
    float n = (noise3(vLocal * 0.7) * 0.6 + noise3(vLocal * 2.3) * 0.4) * 0.45 + clamp((vLocal.y - uReveal.y) / uReveal.z, 0.0, 1.0) * 0.55, e = uReveal.x * 1.1 - 0.08 - n;
    if (e < 0.0) discard;
  }
  gl_FragColor = vec4(light * uStrength, 1.0);
}`,
  })
  return Object.assign(m, { u })
}

/** Dark stage with a soft pool of light; drawn first, across the whole canvas. */
export function backdrop(): THREE.Mesh<THREE.PlaneGeometry, Skin<THREE.ShaderMaterial>> {
  const u: Uniforms = { uAspect: { value: 1 }, uCentre: { value: new THREE.Vector2(0, 0) }, uTime: { value: 0 } }
  const m = new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */ `
varying vec2 vAt; uniform float uAspect; uniform vec2 uCentre;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = (vAt - uCentre) * vec2(max(1.0, uAspect * 0.72), 1.0);
  float pool = exp(-dot(p, p) * 1.5), low = exp(-dot(p - vec2(0.0, -0.95), p - vec2(0.0, -0.95)) * vec2(1.0, 6.0).y * 0.55);
  vec3 c = mix(vec3(0.012, 0.032, 0.062), vec3(0.055, 0.165, 0.235), pool) + vec3(0.02, 0.12, 0.12) * low * 0.5;
  c *= 1.0 - 0.34 * smoothstep(0.55, 1.5, length(vAt));
  gl_FragColor = vec4(c + (grain(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
}`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), Object.assign(m, { u }))
  mesh.frustumCulled = false; mesh.renderOrder = -100
  return mesh
}

/** Ring of light under the opened tooth: ticks every 6 degrees and two arcs that run around. */
export function haloSkin(): Skin<THREE.ShaderMaterial> {
  const u: Uniforms = { uTime: { value: 0 }, uStrength: { value: 0 }, uTint: { value: TEAL }, uProgress: { value: 0 } }
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
varying vec2 vAt; uniform float uTime, uStrength, uProgress; uniform vec3 uTint;
float band(float r, float at, float w) { float f = fwidth(r); return 1.0 - smoothstep(w, w + f * 1.5, abs(r - at)); }
void main() {
  float r = length(vAt), a = atan(vAt.y, vAt.x) / 6.28318 + 0.5;
  float ticks = step(0.84, fract(a * 60.0)) * band(r, 0.86, 0.022) + step(0.5, fract(a * 12.0 + 0.25)) * band(r, 0.93, 0.004);
  float arcs = band(r, 0.99, 0.006) * smoothstep(0.0, 0.35, fract(a - uTime * 0.05)) + band(r, 0.76, 0.004) * smoothstep(0.55, 1.0, fract(-a * 2.0 - uTime * 0.09));
  float done = band(r, 0.81, 0.011) * step(fract(a + 0.25), uProgress);
  float glow = exp(-abs(r - 0.86) * 9.0) * 0.10 + exp(-r * r * 3.2) * 0.13;
  gl_FragColor = vec4((uTint * (ticks * 0.42 + arcs * 0.5 + glow) + mix(uTint, vec3(1.0), 0.35) * done * 0.85) * uStrength, 1.0);
}`,
  })
  return Object.assign(m, { u })
}

/** Photo studio for reflections: a large soft light above, a fill on the right and two cool strips behind the object. */
export function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene(), made: { dispose: () => void }[] = []
  const panel = (w: number, h: number, at: [number, number, number], tint: string, power: number) => {
    const g = new THREE.PlaneGeometry(w, h), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }), p = new THREE.Mesh(g, m)
    p.position.set(...at); p.lookAt(0, 0, 0); room.add(p); made.push(g, m)
  }
  const shell = new THREE.SphereGeometry(20, 24, 16), dark = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5d7186').multiplyScalar(0.62), side: THREE.BackSide })
  room.add(new THREE.Mesh(shell, dark)); made.push(shell, dark)
  panel(9, 6, [-5, 9, 7], '#fff6ea', 6.5)
  panel(5, 9, [11, 2, 5], '#eaf4ff', 2.1)
  panel(1.6, 12, [-12, 1, -3], '#bff3ff', 7)
  panel(1.6, 12, [12, 3, -6], '#c9fff2', 6)
  panel(14, 5, [0, -11, 4], '#ffd9c4', 0.9)
  const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(room, 0.025)
  pmrem.dispose(); made.forEach((d) => d.dispose())
  return target.texture
}
