import * as THREE from 'three'
import { easeInQuad, hash, ignite, lerp, progress } from '../math'
import type { TrackLayout } from './layout'

/*
 * The night stadium shared by every discipline intro: a ground shader that draws the track
 * (lanes, start/finish lines, optional long-jump pit) in race coordinates, floodlight towers,
 * stands with crowd phone flashes, drifting dust and speed streaks.
 * Scenes drive it every frame through the returned controls.
 */

export const NEON = new THREE.Color(0.42, 1.0, 0.06)
export const LANE_W = 1.22

const MAX_POOLS = 12

export interface TowerSpec {
  s: number
  d: number
  /** Ignition order: banks switch on one after another */
  bank: number
  height?: number
}

export interface StandSpec {
  from: number
  to: number
  /** Lateral offsets of the front row and the back row */
  inner: number
  outer: number
}

export interface LabelSpec {
  text: string
  s: number
  d: number
  size?: number
}

export interface PitSpec {
  board: number
  start: number
  end: number
  centre: number
  halfWidth: number
}

export interface StadiumOptions {
  layout: TrackLayout
  lanes: number
  /** s range the lane lines are painted over */
  lineFrom: number
  lineTo: number
  /** Start line position per lane (staggered on bends); omit for none */
  startS?: number[]
  finishS?: number
  towers: TowerSpec[]
  stands: StandSpec[]
  labels?: LabelSpec[]
  pit?: PitSpec
  /** Where the rubber ends and the grass begins (a runway or a walkway), if it does */
  trackEnd?: number
  /** s range around the action where dust and speed streaks live */
  action: { from: number; to: number; cameraD: number }
  /** Crowd phone flashes start at `gun` and spike at `burst` */
  gun: number
  burst: number
}

const groundVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

function groundFragment(layout: TrackLayout) {
  return /* glsl */ `
  uniform float uTime;
  uniform float uFlood;
  uniform vec4 uPools[${MAX_POOLS}]; // xz centre of a floodlight pool, intensity, radius
  uniform float uLineFront[LINES];
  uniform float uLineLevel[LINES];
  uniform float uLineHead[LINES];
  uniform float uLineFrom;
  uniform float uStartS[LANES];
  uniform float uStartLine;
  uniform float uFinishS;
  uniform float uFinishLine;
  uniform float uPulse;
  uniform vec3 uNeon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  #ifdef PIT
  uniform vec4 uPit;        // start s, end s, centre d, half width
  uniform float uBoardS;
  uniform float uBoardLevel;
  uniform float uPitLevel;
  uniform float uMarkFront; // distance markers lit up to this many metres
  uniform vec4 uLand;       // landing s, d, seconds since landing (<0 before), unused
  #endif
  varying vec3 vWorld;

  const float LANE_W = ${LANE_W.toFixed(3)};
  const float TRACK_W = LANE_W * float(LANES);

  ${layout.glsl}

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  // Anti-aliased painted line that keeps its energy when it gets thinner than a pixel
  float lineCoverage(float x, float halfWidth) {
    float aa = fwidth(x);
    float w = max(halfWidth, aa);
    return (1.0 - smoothstep(w - aa, w + aa, abs(x))) * (halfWidth / w);
  }

  float box(float x, float a, float b) {
    float aa = fwidth(x);
    return smoothstep(a - aa, a + aa, x) * (1.0 - smoothstep(b - aa, b + aa, x));
  }

  void main() {
    vec3 p = vWorld;
    float dist = length(cameraPosition - p);
    vec2 sd = trackCoord(p.xz);
    float s = sd.x;
    float d = sd.y;

    // Surface: dark rubber on the track, near-black grass elsewhere
    float grain = noise(p.xz * 22.0) * 0.5 + noise(p.xz * 2.5) * 0.5;
    float onTrack = smoothstep(-0.7, -0.35, d) * smoothstep(TRACK_W + 0.7, TRACK_W + 0.35, d);
    #ifdef PIT
    onTrack *= 1.0 - smoothstep(uPit.x - 0.3, uPit.x, s); // the runway ends at the pit
    #endif
    #ifdef TRACK_END
    onTrack *= 1.0 - smoothstep(TRACK_END - 0.3, TRACK_END, s);
    #endif
    vec3 rubber = vec3(0.07, 0.075, 0.072) * (0.7 + 0.6 * grain);
    vec3 grass = vec3(0.015, 0.035, 0.02) * (0.6 + 0.8 * noise(p.xz * 1.3));
    vec3 albedo = mix(grass, rubber, onTrack);

    float light = uFlood * 0.12;
    for (int i = 0; i < ${MAX_POOLS}; i++) {
      vec2 q = p.xz - uPools[i].xy;
      light += uPools[i].z / (1.0 + dot(q, q) / (uPools[i].w * uPools[i].w));
    }
    vec3 surface = albedo * light * 0.6;

    // Damp patches catch more of the neon glow
    float wet = smoothstep(0.35, 0.75, noise(p.xz * 0.35 + 3.0)) * onTrack;

    vec3 neon = vec3(0.0);
    float glow = 0.0;
    for (int i = 0; i < LINES; i++) {
      float dd = d - float(i) * LANE_W;
      float lit = step(uLineFrom, s) * step(s, uLineFront[i]);
      // Clamped so pixels ahead of the front can't overflow exp() into Inf/NaN
      float head = uLineHead[i] * exp(-max(uLineFront[i] - s, 0.0) * 0.6);
      // max(): GPU sin() can overshoot -1 slightly and pow() of a negative base is NaN
      float pulse = uPulse * pow(max(0.5 + 0.5 * sin(s * 0.09 - uTime * 4.0 + float(i) * 0.5), 0.0), 40.0);
      float intensity = lit * (uLineLevel[i] * (1.0 + pulse * 1.5) + head * 3.0);
      neon += lineCoverage(dd, 0.025) * intensity;
      glow += (exp(-abs(dd) * 14.0) * 0.22 + exp(-abs(dd) * 2.5) * 0.008) * intensity;
    }

    float start = 0.0;
    for (int k = 0; k < LANES; k++) {
      float inLane = box(d, float(k) * LANE_W, float(k + 1) * LANE_W);
      start += lineCoverage(s - uStartS[k], 0.04) * inLane;
      glow += exp(-abs(s - uStartS[k]) * 8.0) * 0.4 * inLane * uStartLine;
    }
    float acrossTrack = box(d, 0.0, TRACK_W);
    float finish = lineCoverage(s - uFinishS, 0.05) * acrossTrack * uFinishLine;
    neon += start * uStartLine + finish * 1.3;
    glow += exp(-abs(s - uFinishS) * 4.0) * 0.6 * acrossTrack * uFinishLine;

    vec3 emissive = uNeon * neon * 1.7 + uNeon * glow * (0.2 + 0.6 * wet + 0.2 * grain);

    #ifdef PIT
    {
      float pu = s - uPit.x;
      float pv = d - uPit.z;
      float plen = uPit.y - uPit.x;
      float inPit = box(pu, 0.0, plen) * box(pv, -uPit.w, uPit.w);

      vec3 sand = vec3(0.085, 0.08, 0.065) * (0.6 + 0.3 * noise(p.xz * 70.0) + 0.3 * noise(p.xz * 6.0)) * light * 0.6;
      float age = uLand.z;
      vec2 lp = vec2(s - uLand.x, d - uLand.y);
      float r = length(lp * vec2(0.8, 1.0));
      float landed = step(0.0, age);
      sand *= mix(1.0, mix(0.35, 1.0, smoothstep(0.2, 0.65, r)), landed);
      surface = mix(surface, sand, inPit);

      float outline = (lineCoverage(pu, 0.04) + lineCoverage(pu - plen, 0.04)) * box(pv, -uPit.w, uPit.w)
                    + lineCoverage(abs(pv) - uPit.w, 0.04) * box(pu, 0.0, plen);

      // A tick every metre from the board, alongside the pit
      float m = s - uBoardS;
      float tick = lineCoverage(fract(m + 0.5) - 0.5, 0.03) * step(0.5, m) * step(m, uMarkFront + 0.5)
                 * box(abs(pv), uPit.w + 0.25, uPit.w + 0.8);

      float board = box(s, uBoardS - 0.2, uBoardS) * acrossTrack;

      float ring = exp(-abs(r - (0.35 + max(age, 0.0) * 1.3)) * 10.0) * exp(-max(age, 0.0) * 1.4);
      float crater = exp(-r * 3.0) * 0.35;

      emissive += uNeon * (outline * uPitLevel + tick * 0.8) * 1.7;
      emissive += mix(uNeon, vec3(1.0), 0.55) * board * uBoardLevel * 1.6;
      emissive += uNeon * (ring * 1.6 + crater) * landed * inPit;
    }
    #endif

    float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    float neonFog = 1.0 - exp(-pow(dist * uFogDensity * 0.5, 2.0));
    vec3 col = mix(surface, uFogColor, fog) + emissive * (1.0 - neonFog);
    gl_FragColor = vec4(col, 1.0);
  }
`
}

const skyFragment = /* glsl */ `
  uniform vec3 uFogColor;
  uniform vec3 uHaze;
  uniform vec2 uHazeDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = max(dir.y, 0.0);
    vec3 col = uFogColor * (0.25 + 0.75 * exp(-h * 7.0));
    // Glow of the lit stadium bowl, strongest over the action
    float toward = max(dot(normalize(dir.xz + 1e-5), uHazeDir), 0.0);
    col += uHaze * exp(-h * 4.0) * toward * toward;
    gl_FragColor = vec4(col, 1.0);
  }
`

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`

const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    // Guarded: when the camera runs through a beam, near-plane clipping can push the
    // interpolated uv slightly below 0, and pow() of a negative base is NaN
    float lengths = length(vNormal) * length(vView);
    float facing = lengths > 1e-6 ? abs(dot(vNormal, vView)) / lengths : 0.0;
    float a = pow(clamp(vUv.y, 0.0, 1.0), 2.2) * facing * facing * uLevel;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`

const labelFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uLevel;
  uniform vec3 uNeon;
  varying vec2 vUv;
  void main() {
    float a = texture2D(uMap, vUv).a * uLevel;
    gl_FragColor = vec4(uNeon * a * 1.3, 1.0);
  }
`

const simpleVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

function radialTexture(size = 128) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.15, 'rgba(255,255,255,0.45)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}

/** A floodlight head: a grid of round lamps */
function lampGridTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 80
  const ctx = canvas.getContext('2d')!
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const x = 16 + col * 32
      const y = 20 + row * 40
      const g = ctx.createRadialGradient(x, y, 0, x, y, 14)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.6, 'rgba(255,255,255,0.8)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - 16, y - 16, 32, 32)
    }
  }
  return new THREE.CanvasTexture(canvas)
}

function labelTexture(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 128 * Math.max(1, text.length)
  canvas.height = 160
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 120px "Archivo", "Arial Black", sans-serif'
  ctx.fillText(text, canvas.width / 2, 86)
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  return texture
}

/** A sloped strip following the track: rows of seats, or a wall when inner === outer */
function stripGeometry(
  layout: TrackLayout,
  from: number,
  to: number,
  inner: number,
  outer: number,
  yInner: number,
  yOuter: number,
) {
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 2))
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= steps; i++) {
    const s = lerp(from, to, i / steps)
    const a = layout.at(s, inner)
    const b = layout.at(s, outer)
    positions.push(a.x, yInner, a.z, b.x, yOuter, b.z)
    if (i > 0) {
      const k = i * 2
      indices.push(k - 2, k - 1, k, k - 1, k + 1, k)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  return geometry
}

export const STAND_LOW = 1.3
export const STAND_HIGH = 18

export function createStadium(scene: THREE.Scene, o: StadiumOptions) {
  const { layout, lanes } = o
  const lines = lanes + 1
  const trackWidth = lanes * LANE_W

  const disposables: Array<{ dispose(): void }> = []
  const track = <D extends { dispose(): void }>(thing: D) => {
    disposables.push(thing)
    return thing
  }

  scene.background = new THREE.Color(0x000000)
  const fogColor = new THREE.Color(0, 0, 0)
  const fogDensity = 0.0085
  scene.fog = new THREE.FogExp2(fogColor, fogDensity)

  // ---- Ground
  const lineFront = new Array<number>(lines).fill(o.lineFrom)
  const lineLevel = new Array<number>(lines).fill(0)
  const lineHead = new Array<number>(lines).fill(0)
  const pools = Array.from({ length: MAX_POOLS }, () => new THREE.Vector4())
  const startS = o.startS ?? new Array<number>(lanes).fill(-1e5)
  const ground = {
    uTime: { value: 0 },
    uFlood: { value: 0 },
    uPools: { value: pools },
    uLineFront: { value: lineFront },
    uLineLevel: { value: lineLevel },
    uLineHead: { value: lineHead },
    uLineFrom: { value: o.lineFrom },
    uStartS: { value: startS },
    uStartLine: { value: 0 },
    uFinishS: { value: o.finishS ?? -1e5 },
    uFinishLine: { value: 0 },
    uPulse: { value: 0 },
    uNeon: { value: NEON },
    uFogColor: { value: fogColor },
    uFogDensity: { value: fogDensity },
    uPit: { value: new THREE.Vector4() },
    uBoardS: { value: 0 },
    uBoardLevel: { value: 0 },
    uPitLevel: { value: 0 },
    uMarkFront: { value: 0 },
    uLand: { value: new THREE.Vector4(0, 0, -1, 0) },
  }
  if (o.pit) {
    ground.uPit.value.set(o.pit.start, o.pit.end, o.pit.centre, o.pit.halfWidth)
    ground.uBoardS.value = o.pit.board
  }
  const defines: Record<string, string | number> = { LANES: lanes, LINES: lines }
  if (o.pit) defines.PIT = ''
  if (o.trackEnd !== undefined) defines.TRACK_END = o.trackEnd.toFixed(2)
  const groundMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(layout.ground.width, layout.ground.depth)),
    track(
      new THREE.ShaderMaterial({
        uniforms: ground,
        defines,
        vertexShader: groundVertex,
        fragmentShader: groundFragment(layout),
      }),
    ),
  )
  groundMesh.rotation.x = -Math.PI / 2
  groundMesh.position.set(layout.ground.x, 0, layout.ground.z)
  scene.add(groundMesh)

  // ---- Sky dome carrying the stadium haze
  const skyUniforms = {
    uFogColor: { value: fogColor },
    uHaze: { value: new THREE.Color() },
    uHazeDir: { value: new THREE.Vector2(0, -1) },
  }
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(900, 32, 16)),
    track(
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    ),
  )
  sky.renderOrder = -1
  scene.add(sky)

  // ---- Stands, silhouetted against the haze
  const standMaterial = track(new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }))
  for (const stand of o.stands) {
    scene.add(new THREE.Mesh(track(stripGeometry(layout, stand.from, stand.to, stand.inner, stand.outer, STAND_LOW, STAND_HIGH)), standMaterial))
    scene.add(new THREE.Mesh(track(stripGeometry(layout, stand.from, stand.to, stand.inner, stand.inner, 0, STAND_LOW)), standMaterial))
  }

  // ---- Floodlight towers
  const haloTexture = track(radialTexture())
  const lampTexture = track(lampGridTexture())
  const poleMaterial = track(new THREE.MeshBasicMaterial({ color: 0x060907 }))
  const beamGeometry = track(new THREE.ConeGeometry(1, 1, 40, 1, true))
  beamGeometry.translate(0, -0.5, 0) // apex at the origin, base at y = -1

  interface Floodlight {
    bank: number
    seed: number
    lamp: THREE.Sprite
    halo: THREE.Sprite
    beam: { value: number }
    pool: THREE.Vector4
  }
  const floodlights: Floodlight[] = []
  o.towers.slice(0, MAX_POOLS).forEach((tower, index) => {
    const height = tower.height ?? 28
    const base = layout.at(tower.s, tower.d)
    const head = new THREE.Vector3(base.x, height, base.z)

    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.25, 0.4, height, 6)), poleMaterial)
    pole.position.set(head.x, height / 2, head.z)
    scene.add(pole)

    const lamp = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: lampTexture, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
    )
    lamp.scale.set(5, 2.5, 1)
    lamp.position.copy(head)
    scene.add(lamp)

    const halo = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: haloTexture, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
    )
    halo.scale.set(30, 30, 1)
    halo.position.copy(head)
    scene.add(halo)

    // Volumetric beam from the head down onto the track
    const aim = layout.at(tower.s + 6, trackWidth * 0.5)
    const target = new THREE.Vector3(aim.x, 0, aim.z)
    const direction = target.clone().sub(head)
    const beamLevel = { value: 0 }
    const beam = new THREE.Mesh(
      beamGeometry,
      track(
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(0.55, 0.85, 0.6) }, uLevel: beamLevel },
          vertexShader: beamVertex,
          fragmentShader: beamFragment,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
    )
    beam.position.copy(head)
    beam.scale.set(14, direction.length(), 14)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), direction.normalize())
    scene.add(beam)

    const pool = pools[index]!
    pool.set(target.x, target.z, 0, 26)
    floodlights.push({ bank: tower.bank, seed: index * 3.7 + 1, lamp, halo, beam: beamLevel, pool })
  })

  // ---- Painted labels: lane numbers, distance markers
  const labels = (o.labels ?? []).map((spec) => {
    const level = { value: 0 }
    const size = spec.size ?? 1.22
    const mesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(size * Math.max(1, spec.text.length) * 0.8, size * 1.25)),
      track(
        new THREE.ShaderMaterial({
          uniforms: { uMap: { value: track(labelTexture(spec.text)) }, uLevel: level, uNeon: { value: NEON } },
          vertexShader: simpleVertex,
          fragmentShader: labelFragment,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      ),
    )
    const point = layout.at(spec.s, spec.d)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.y = Math.atan2(-point.fx, -point.fz)
    mesh.position.set(point.x, 0.01, point.z)
    scene.add(mesh)
    return level
  })

  // ---- Dust drifting through the floodlights
  const dustCount = 700
  const dustPositions = new Float32Array(dustCount * 3)
  const dustSeeds = new Float32Array(dustCount)
  for (let i = 0; i < dustCount; i++) {
    const point = layout.at(lerp(o.action.from - 10, o.action.to + 20, hash(i + 0.77)), lerp(-20, trackWidth + 20, hash(i)))
    dustPositions.set([point.x, 0.3 + hash(i + 0.31) * 12, point.z], i * 3)
    dustSeeds[i] = hash(i + 0.13)
  }
  const dustGeometry = track(new THREE.BufferGeometry())
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
  dustGeometry.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1))
  const dustUniforms = { uTime: { value: 0 }, uLevel: { value: 0 }, uScale: { value: 400 } }
  scene.add(
    new THREE.Points(
      dustGeometry,
      track(
        new THREE.ShaderMaterial({
          uniforms: dustUniforms,
          vertexShader: /* glsl */ `
            attribute float aSeed;
            uniform float uTime;
            uniform float uScale;
            varying float vSeed;
            void main() {
              vec3 p = position;
              p.x += sin(uTime * 0.25 + aSeed * 40.0) * 0.8;
              p.y += sin(uTime * 0.18 + aSeed * 25.0) * 0.6;
              p.z += cos(uTime * 0.2 + aSeed * 30.0) * 0.8;
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_PointSize = min(uScale * (0.03 + aSeed * 0.04) / max(-mv.z, 0.01), 6.0);
              // Motes right in front of the lens would read as big out-of-focus blobs
              vSeed = aSeed * smoothstep(3.0, 8.0, -mv.z);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uLevel;
            varying float vSeed;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              float a = smoothstep(0.5, 0.0, d) * uLevel * vSeed;
              gl_FragColor = vec4(vec3(0.7, 1.0, 0.75) * a * 0.6, 1.0);
            }
          `,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      ),
    ),
  )

  // ---- Crowd phone flashes in the stands
  const totalStand = o.stands.reduce((sum, stand) => sum + Math.abs(stand.to - stand.from), 0) || 1
  const flashCount = 700
  const flashPositions = new Float32Array(flashCount * 3)
  const flashSeeds = new Float32Array(flashCount * 2)
  for (let i = 0; i < flashCount; i++) {
    // Pick a stand proportionally to its length
    let pick = hash(i + 0.61) * totalStand
    let stand = o.stands[0]!
    for (const candidate of o.stands) {
      stand = candidate
      pick -= Math.abs(candidate.to - candidate.from)
      if (pick <= 0) break
    }
    const up = hash(i + 0.5)
    const point = layout.at(lerp(stand.from, stand.to, hash(i + 0.21)), lerp(stand.inner, stand.outer, up))
    flashPositions.set([point.x, STAND_LOW + 0.3 + up * (STAND_HIGH - STAND_LOW), point.z], i * 3)
    flashSeeds[i * 2] = hash(i + 0.9)
    flashSeeds[i * 2 + 1] = hash(i + 0.45)
  }
  const flashGeometry = track(new THREE.BufferGeometry())
  flashGeometry.setAttribute('position', new THREE.BufferAttribute(flashPositions, 3))
  flashGeometry.setAttribute('aSeed', new THREE.BufferAttribute(flashSeeds, 2))
  const flashUniforms = { uTime: { value: 0 }, uGun: { value: o.gun }, uBurst: { value: o.burst }, uScale: { value: 400 } }
  scene.add(
    new THREE.Points(
      flashGeometry,
      track(
        new THREE.ShaderMaterial({
          uniforms: flashUniforms,
          vertexShader: /* glsl */ `
            attribute vec2 aSeed;
            uniform float uTime;
            uniform float uGun;
            uniform float uBurst;
            uniform float uScale;
            varying float vFlash;
            void main() {
              float local = uTime - uGun - aSeed.x * 1.6;
              float period = 1.2 + aSeed.y * 3.5;
              float phase = mod(max(local, 0.0), period);
              float steady = local > 0.0 ? exp(-phase * 16.0) * (0.35 + 0.65 * exp(-local * 0.25)) : 0.0;
              // The whole crowd fires at the decisive moment
              float b = uTime - uBurst - aSeed.y * 0.7;
              float burst = b > 0.0 ? exp(-b * 12.0) : 0.0;
              vFlash = max(steady, burst);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              gl_PointSize = uScale * 0.22 / max(-mv.z, 0.01);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            varying float vFlash;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              float a = smoothstep(0.5, 0.0, d) * vFlash;
              gl_FragColor = vec4(vec3(1.0, 1.0, 0.95) * a * 6.0, 1.0);
            }
          `,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      ),
    ),
  )

  // ---- Speed streaks, trailing back along the track direction
  const streakCount = 260
  const streakPositions = new Float32Array(streakCount * 2 * 3)
  const streakDirs = new Float32Array(streakCount * 2 * 3)
  const streakEnds = new Float32Array(streakCount * 2)
  for (let i = 0; i < streakCount; i++) {
    let d = lerp(-6, trackWidth + 6, hash(i + 0.2))
    if (Math.abs(d - o.action.cameraD) < 1.2) d += d < o.action.cameraD ? -1.2 : 1.2
    const point = layout.at(lerp(o.action.from, o.action.to, hash(i + 0.4)), d)
    const y = 0.05 + Math.pow(hash(i + 0.3), 2) * 2
    for (let end = 0; end < 2; end++) {
      streakPositions.set([point.x, y, point.z], (i * 2 + end) * 3)
      streakDirs.set([-point.fx, 0, -point.fz], (i * 2 + end) * 3)
      streakEnds[i * 2 + end] = end
    }
  }
  const streakGeometry = track(new THREE.BufferGeometry())
  streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3))
  streakGeometry.setAttribute('aDir', new THREE.BufferAttribute(streakDirs, 3))
  streakGeometry.setAttribute('aEnd', new THREE.BufferAttribute(streakEnds, 1))
  const streakUniforms = { uStretch: { value: 0 }, uLevel: { value: 0 }, uNeon: { value: NEON } }
  scene.add(
    new THREE.LineSegments(
      streakGeometry,
      track(
        new THREE.ShaderMaterial({
          uniforms: streakUniforms,
          vertexShader: /* glsl */ `
            attribute float aEnd;
            attribute vec3 aDir;
            uniform float uStretch;
            varying float vEnd;
            void main() {
              vec3 p = position + aDir * aEnd * uStretch;
              vEnd = aEnd;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uLevel;
            uniform vec3 uNeon;
            varying float vEnd;
            void main() {
              gl_FragColor = vec4(uNeon * (1.0 - vEnd) * uLevel * 1.6, 1.0);
            }
          `,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      ),
    ),
  )

  const lastBank = Math.max(...floodlights.map((light) => light.bank))

  return {
    trackWidth,
    ground,
    sky,
    labels,

    setTime(t: number) {
      ground.uTime.value = t
      dustUniforms.uTime.value = t
      flashUniforms.uTime.value = t
    },

    /**
     * Banks switch on with a flicker, one after another from `start`.
     * `level` scales everything (dimming for "set", pulsing on claps). Returns the average level.
     */
    floodlights(t: number, start: number, level = 1, bankGap = 0.3) {
      let flood = 0
      for (const light of floodlights) {
        const on = ignite(t, start + light.bank * bankGap, light.seed, 0.35) * level
        flood += on / floodlights.length
        light.lamp.material.color.setScalar(on * 3.5)
        light.halo.material.color.setRGB(0.22 * on, 0.4 * on, 0.25 * on)
        light.beam.value = on * 0.05
        light.pool.z = on * 0.3
      }
      ground.uFlood.value = flood
      standMaterial.color.setRGB(0.006 * flood, 0.012 * flood, 0.008 * flood)
      fogColor.setRGB(0.004 * flood, 0.012 * flood, 0.006 * flood)
      ;(scene.fog as THREE.FogExp2).color.copy(fogColor)
      skyUniforms.uHaze.value.setRGB(0.012 * flood, 0.035 * flood, 0.016 * flood)
      dustUniforms.uLevel.value = flood
      return flood
    },

    /** Lane lines shoot from lineFrom to lineTo, centre lines first */
    lines(t: number, start: number, travel = 0.8, stagger = 0.13) {
      const centre = (lines - 1) / 2
      for (let i = 0; i < lines; i++) {
        const begin = start + Math.round(Math.abs(i - centre)) * stagger
        lineFront[i] = lerp(o.lineFrom, o.lineTo, easeInQuad(progress(t, begin, begin + travel)))
        lineHead[i] = t < begin ? 0 : 1 - progress(t, begin + travel, begin + travel + 0.2)
        lineLevel[i] = ignite(t, begin, i + 0.5, 0.2)
      }
    },

    /** Speed streaks, 0..1 */
    streaks(speed: number) {
      streakUniforms.uLevel.value = speed
      streakUniforms.uStretch.value = speed * 9
    },

    /** Point the sky haze toward the action */
    hazeToward(x: number, z: number) {
      const length = Math.hypot(x, z) || 1
      skyUniforms.uHazeDir.value.set(x / length, z / length)
    },

    lastBank,

    /** Screen-space size factor for point sprites (dust, crowd flashes) */
    pointScale(scale: number) {
      dustUniforms.uScale.value = scale
      flashUniforms.uScale.value = scale
    },

    dispose() {
      for (const thing of disposables) thing.dispose()
    },
  }
}

export type Stadium = ReturnType<typeof createStadium>

export interface CameraShot {
  s: number
  d: number
  y: number
  /** How far ahead along the track to look, and at what height */
  lookAhead: number
  lookY: number
  /** Turn away from the running direction (radians, positive = to the left) */
  yaw?: number
  /** Lean into bends (radians) */
  roll?: number
  /** A world point to look at instead, blended in by `weight` (0..1) */
  focus?: { x: number; y: number; z: number; weight: number }
  fov: number
}

const target = new THREE.Vector3()
const offset = new THREE.Vector3()

/** Places a camera in race coordinates, looking down the track (following bends) */
export function aimCamera(camera: THREE.PerspectiveCamera, layout: TrackLayout, shot: CameraShot) {
  const here = layout.at(shot.s, shot.d)
  const ahead = layout.at(shot.s + shot.lookAhead, shot.d)
  camera.position.set(here.x, shot.y, here.z)
  offset.set(ahead.x - here.x, 0, ahead.z - here.z)
  if (shot.yaw) offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, shot.yaw)
  target.set(here.x + offset.x, shot.lookY, here.z + offset.z)
  if (shot.focus) {
    const { x, y, z, weight } = shot.focus
    target.set(lerp(target.x, x, weight), lerp(target.y, y, weight), lerp(target.z, z, weight))
  }
  camera.up.set(0, 1, 0)
  camera.lookAt(target)
  if (shot.roll) camera.rotateZ(shot.roll)
  camera.fov = shot.fov
  camera.updateProjectionMatrix()
}

/** Field of view that keeps the track filling portrait phones as well as landscape screens */
export function baseFovFor(width: number, height: number) {
  const aspect = width / height
  return aspect >= 1 ? 50 : lerp(74, 50, Math.min(1, Math.max(0, (aspect - 0.45) / 0.55)))
}

export function pointScaleFor(height: number) {
  return height * Math.min(window.devicePixelRatio, 2) * 0.5
}
