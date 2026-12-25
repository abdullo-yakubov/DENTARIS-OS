// Paints and hollows the tooth of the animation. It extends the viewer's materials with a lesion that is a volume in
// the frame of the tooth (mm), so the outer surface, the cut face and the inner surfaces always agree.
import * as THREE from 'three'
import type { Skin } from '@/features/clinical/teeth3d/materials'

export function diseaseUniforms() {
  return {
    uCentre: { value: new THREE.Vector3() },
    /** radius and depth of the hole, mm */
    uHole: { value: new THREE.Vector2() },
    /** radius and depth of the discoloured tissue, mm, and its strength */
    uStain: { value: new THREE.Vector3() },
    uChalk: { value: 0 },
    uPlaque: { value: 0 },
    uYellow: { value: 0 },
    uTartar: { value: 0 },
  }
}
export type Disease = ReturnType<typeof diseaseUniforms>

const COMMON = /* glsl */ `
uniform vec3 uCentre; uniform vec2 uHole; uniform vec3 uStain; uniform float uChalk, uPlaque, uYellow, uTartar;
float dHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float dNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** Height of the floor of the hole under a point; very high where there is no hole. */
float holeFloor(vec3 p) {
  if (uHole.x <= 0.01 || uHole.y <= 0.01) return 1e4;
  float wobble = 0.82 + 0.36 * dNoise(vec3(p.x, 0.0, p.z) * 1.3), r = length(p.xz - uCentre.xz) / (uHole.x * wobble);
  return r < 1.0 ? uCentre.y - uHole.y * wobble * sqrt(1.0 - r * r) : 1e4;
}
`

export type Part = 'outer' | 'inner' | 'face'

/** `lower` keeps the floor of an inner surface just under the outer one, so that they do not flicker. */
export function infect(skin: Skin, part: Part, disease: Disease, lower = 0) {
  const compile = skin.onBeforeCompile.bind(skin), cacheKey = skin.customProgramCacheKey.bind(skin)
  skin.customProgramCacheKey = () => `${cacheKey()}-disease-${part}`
  skin.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    Object.assign(shader.uniforms, disease, { uLower: { value: lower } })
    const insert = (source: string, at: string, code: string, after = true) => {
      if (!source.includes(at)) throw new Error(`three.js shader has changed: ${at} not found`)
      return source.replace(at, after ? `${at}\n${code}` : `${code}\n${at}`)
    }
    let v = insert(shader.vertexShader, '#include <common>', `${COMMON}\nuniform float uLower; varying vec3 dPos; varying float dSunk, dTartar;`)
    let f = insert(shader.fragmentShader, '#include <common>', `${COMMON}\nvarying vec3 dPos; varying float dSunk, dTartar;`)

    // the cut face is not moved: the hole is taken out of it
    v = insert(v, '#include <begin_vertex>', part === 'face' ? 'dPos = position; dSunk = 0.0; dTartar = 0.0;' : /* glsl */ `
dPos = position; dSunk = 0.0; dTartar = 0.0;
float dFloor = holeFloor(position) - uLower;
if (position.y > dFloor) { transformed.y = dFloor; dSunk = 1.0; }
${part === 'outer' ? /* glsl */ `
float dHigh = (aShade.w - 0.5) * 4.0;
dTartar = uTartar * smoothstep(-0.2, 0.25, dHigh) * (1.0 - smoothstep(0.7, 1.7, dHigh)) * smoothstep(0.3, 0.65, dNoise(position * 1.5));
transformed += normal * dTartar * (0.25 + 0.35 * dNoise(position * 4.0));` : ''}`)

    const colour = /* glsl */ `
float dGrain = dNoise(dPos * 2.3) * 0.6 + dNoise(dPos * 6.0) * 0.4, dMatte = 0.0;
${part === 'face' ? 'if (dPos.y > holeFloor(dPos)) discard;' : ''}
${part === 'outer' ? /* glsl */ `
float high = (vShade.w - 0.5) * 4.0, crown = smoothstep(-0.1, 0.2, high);
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.82, 0.48), uYellow * crown * (0.65 + 0.35 * dGrain));
float band = 1.0 - smoothstep(0.8, 2.0, high + (dNoise(dPos * 1.2) - 0.5) * 1.6), groove = smoothstep(0.12, 0.6, 1.0 - vShade.x);
float film = uPlaque * crown * clamp(max(band, groove) * smoothstep(0.25, 0.6, dGrain + 0.15) + 0.5 * smoothstep(0.4, 0.75, dNoise(dPos * 0.9)), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.66, 0.24) * (0.8 + 0.4 * dGrain), film * 0.95);
float crust = clamp(dTartar * 2.0, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.37, 0.14) * (0.7 + 0.6 * dGrain), crust);
dMatte = max(film * 0.7, crust);` : ''}
vec3 dq = dPos - uCentre;
float dWarp = (dNoise(dPos * 1.8) - 0.5) * 0.55;
if (uChalk > 0.0) {
  float spot = uChalk * (1.0 - smoothstep(2.1, 3.1, length(dq / vec3(1.0, 1.4, 1.0)) + dWarp));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.98, 0.95), spot * 0.9);
  dMatte = max(dMatte, spot);
}
if (uStain.z > 0.0) {
  float d = length(dq / vec3(max(uStain.x, 0.01), max(uStain.y, 0.01), max(uStain.x, 0.01))) + dWarp * 0.6;
  float brown = 1.0 - smoothstep(0.7, 1.05, d), black = 1.0 - smoothstep(0.25, 0.65, d);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.15, 0.05) * (0.7 + 0.6 * dGrain), brown * min(1.0, uStain.z * 1.8));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.022, 0.015), black * min(1.0, uStain.z * 1.7));
  dMatte = max(dMatte, brown * 0.8);
}
if (dSunk > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.055, 0.025) * (0.5 + dGrain), dSunk * 0.85);`
    f = insert(f, '#include <roughnessmap_fragment>', colour, false)
    f = insert(f, '#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.85, dMatte);')
    // the moved floor gets its normal from the triangles themselves
    if (part !== 'face') f = insert(f, '#include <normal_fragment_maps>', 'if (dSunk > 0.5) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));')
    shader.vertexShader = v
    shader.fragmentShader = f
  }
}
