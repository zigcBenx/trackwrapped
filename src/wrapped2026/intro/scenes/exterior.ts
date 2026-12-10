import * as THREE from 'three'
import type { FrameFx, IntroScene } from '../engine'
import { clamp01, hash, progress } from '../math'
import { baseFovFor, pointScaleFor } from '../stadium/stadium'
import { drawLogo } from '../../brand/logo'
import { drawPartnerLogo, partner } from '../../wrap/partner'
import { SEASON } from '../../config/season'

/*
 * The stadium from outside, before the wrap goes in, the way a broadcast opens a championship
 * night: one continuous take of about nine seconds, any tap skips it.
 *   Aerial over the city lights toward the stadium, its roof a crown of floodlights; down to the
 *   plaza, slowing in front of the big screen (tonight's event, then the athlete to beat), fans
 *   walking in; up the facade and over the roof into the glowing bowl. Then the wrap's own intro
 *   opens from black inside.
 * Built from a handful of shaded meshes in the neon look of the rest; nothing to download.
 */

/** The facade's ellipse (half-axes, metres) and height */
const A = 118
const B = 92
const H = 26
/** The roof's inner edge and the bowl floor, as fractions of the facade's ellipse */
const ROOF_IN = 0.72
const FLOOR = 0.44

export const EXTERIOR_SECONDS = 9.4
/** The big screen turns from the event to the athlete */
const SCREEN_SWITCH = 5.7

/*
 * The flight: keyframes of where the camera is and what it looks at, joined by a spline through
 * time (tangents from the neighbouring keys), so the speed never jumps; it eases right down in
 * front of the screen and picks up again for the climb.
 */
interface Key {
  t: number
  eye: [number, number, number]
  look: [number, number, number]
  /** Field of view, as a share of the portrait-safe base */
  fov: number
}
const KEYS: Key[] = [
  { t: 0, eye: [-270, 165, 470], look: [-20, 24, 0], fov: 0.8 },
  { t: 2.4, eye: [-150, 82, 300], look: [-4, 12, 40], fov: 0.76 },
  { t: 4.2, eye: [-46, 9, B + 66], look: [-2, 12, B], fov: 0.9 },
  { t: 5.6, eye: [-14, 2.4, B + 40], look: [0, 13.4, B], fov: 1 },
  { t: 7.0, eye: [-2, 3.2, B + 33], look: [0, 14.6, B], fov: 1 },
  { t: 8.2, eye: [10, 30, B + 20], look: [0, 10, B - 20], fov: 0.96 },
  { t: 9.4, eye: [2, H + 58, B + 6], look: [0, 0, -18], fov: 0.92 },
]

/** Cubic Hermite through the keys, with Catmull-Rom tangents scaled to each key's spacing in time */
function spline(t: number, pick: (key: Key) => number[], out: number[]) {
  const last = KEYS.length - 1
  let i = 0
  while (i < last - 1 && t > KEYS[i + 1]!.t) i++
  const k0 = KEYS[i]!
  const k1 = KEYS[i + 1]!
  const span = k1.t - k0.t
  const u = clamp01((t - k0.t) / span)
  const before = KEYS[Math.max(0, i - 1)]!
  const after = KEYS[Math.min(last, i + 2)]!
  const p0 = pick(k0)
  const p1 = pick(k1)
  const pb = pick(before)
  const pa = pick(after)
  const u2 = u * u
  const u3 = u2 * u
  for (let c = 0; c < p0.length; c++) {
    // Velocity at each key from its neighbours, in units per second, then per this segment
    const m0 = ((p1[c]! - pb[c]!) / Math.max(k1.t - before.t, 1e-3)) * span
    const m1 = ((pa[c]! - p0[c]!) / Math.max(after.t - k0.t, 1e-3)) * span
    out[c] =
      (2 * u3 - 3 * u2 + 1) * p0[c]! +
      (u3 - 2 * u2 + u) * m0 +
      (-2 * u3 + 3 * u2) * p1[c]! +
      (u3 - u2) * m1
  }
  return out
}

const FOG = new THREE.Color(0.01, 0.017, 0.028)
const FOG_DENSITY = 0.0012

const fogGlsl = /* glsl */ `
  uniform vec3 uFog;
  uniform float uFogDensity;
  vec3 applyFog(vec3 col, vec3 world) {
    float dist = length(cameraPosition - world);
    float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    return mix(col, uFog, f);
  }
  float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelMatrix) * normal);
    vec3 v = normalize(cameraPosition - world.xyz);
    // Bright where the wall of light is seen edge-on, faint where you look straight through it
    vEdge = pow(1.0 - abs(dot(n, v)), 2.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const worldVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

export interface ExteriorOptions {
  /** Tonight's event for the big screen: "100M", "LONG JUMP" */
  event: string
  sex?: 'M' | 'W' | null
  /** The athlete to beat, two seconds later */
  athlete?: { name: string; country?: string | null; mark?: string | null }
}

/** A frame for the big screen: dark, with LED rows over whatever `draw` puts on it */
function ledTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 500
  const ctx = canvas.getContext('2d')!
  const { width: w, height: h } = canvas
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#050805')
  bg.addColorStop(1, '#000')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  draw(ctx, w, h)
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** The athlete to beat: their name big, country and season best under it */
function athleteTexture(athlete: NonNullable<ExteriorOptions['athlete']>) {
  return ledTexture((ctx, w, h) => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#7dff1e'
    ctx.font = `800 ${Math.round(h * 0.085)}px 'Archivo', sans-serif`
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.035)}px`
    ctx.fillText('THE ATHLETE TO BEAT', w / 2, h * 0.2)
    const name = athlete.name.toUpperCase()
    const size = Math.min(h * 0.3, (w * 0.92) / (name.length * 0.66))
    ctx.font = `900 ${Math.round(size)}px 'Archivo', sans-serif`
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
    // Not pure white: under the bloom it would glow into a blur
    ctx.fillStyle = '#c9d3c6'
    ctx.shadowColor = 'rgba(125,255,30,0.35)'
    ctx.shadowBlur = 10
    ctx.fillText(name, w / 2, h * 0.5)
    ctx.shadowBlur = 0
    const line = [athlete.country, athlete.mark ? `SB ${athlete.mark}` : null]
      .filter(Boolean)
      .join('  ·  ')
    if (line) {
      ctx.font = `800 ${Math.round(h * 0.1)}px 'Archivo', sans-serif`
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.02)}px`
      ctx.fillStyle = 'rgba(255,255,255,0.8)'
      ctx.fillText(line.toUpperCase(), w / 2, h * 0.79)
    }
  })
}

/** The big screen over the main gate: the logo, the season, tonight's event */
function screenTexture(event: string, sex: ExteriorOptions['sex']) {
  return ledTexture((ctx, w, h) => {
    drawLogo(ctx, w / 2, h * 0.27, h * 0.26, { align: 'center', plate: false, tag: String(SEASON) })
    const who = sex === 'W' ? 'WOMEN’S ' : sex === 'M' ? 'MEN’S ' : ''
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.font = `700 ${Math.round(h * 0.08)}px 'Archivo', sans-serif`
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.03)}px`
    ctx.fillText('TONIGHT', w / 2, h * 0.53)
    const title = `${who}${event.replace(/\n/g, ' ')}`.toUpperCase()
    const size = Math.min(h * 0.24, (w * 0.9) / (title.length * 0.62))
    ctx.font = `900 ${Math.round(size)}px 'Archivo', sans-serif`
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
    ctx.fillStyle = '#7dff1e'
    ctx.shadowColor = 'rgba(125,255,30,0.8)'
    ctx.shadowBlur = 30
    ctx.fillText(title, w / 2, h * 0.76)
    ctx.shadowBlur = 0
  })
}

/** A side panel: the partner's logo, or the TrackWrapped mark when there's no partner */
function panelTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 600
  canvas.height = 600
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#030403'
  ctx.fillRect(0, 0, 600, 600)
  const sponsor = partner.value
  if (sponsor) {
    ctx.fillStyle = sponsor.accent
    ctx.fillRect(0, 0, 600, 18)
    ctx.fillRect(0, 582, 600, 18)
    drawPartnerLogo(ctx, sponsor.logo, 300, 300, 520, 300)
  } else drawLogo(ctx, 300, 300, 160, { align: 'center', plate: false, show: 'mark' })
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  for (let y = 0; y < 600; y += 4) ctx.fillRect(0, y, 600, 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** A ring between two scaled copies of the facade's ellipse, from height y0 (outside) to y1 (inside) */
function ellipseRing(outer: number, inner: number, y0: number, y1: number, segments = 160) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    positions.push(A * outer * c, y0, B * outer * s, A * inner * c, y1, B * inner * s)
    uvs.push(i / segments, 0, i / segments, 1)
    if (i > 0) {
      const k = i * 2
      indices.push(k - 2, k, k - 1, k - 1, k, k + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

export function createExterior(o: ExteriorOptions): IntroScene {
  const scene = new THREE.Scene()
  scene.background = FOG.clone()
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 4000)
  let baseFov = 60

  const disposables: Array<{ dispose(): void }> = []
  const keep = <D extends { dispose(): void }>(thing: D) => {
    disposables.push(thing)
    return thing
  }
  const fogUniforms = { uFog: { value: FOG }, uFogDensity: { value: FOG_DENSITY } }
  const time = { value: 0 }

  // ---- Sky: deep navy, city glow on the horizon, a few stars, the stadium's light rising over it
  scene.add(
    new THREE.Mesh(
      keep(new THREE.SphereGeometry(3000, 32, 16)),
      keep(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
          `,
          fragmentShader: /* glsl */ `
            varying vec3 vDir;
            float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            void main() {
              vec3 dir = normalize(vDir);
              float h = max(dir.y, 0.0);
              vec3 col = mix(vec3(0.05, 0.075, 0.085), vec3(0.004, 0.007, 0.018), pow(h, 0.45));
              vec2 cell = floor(vec2(atan(dir.z, dir.x) * 260.0, h * 420.0));
              float star = step(0.9975, hash1(cell)) * smoothstep(0.08, 0.3, h);
              col += vec3(0.7, 0.8, 1.0) * star * 0.5;
              gl_FragColor = vec4(col, 1.0);
            }
          `,
        }),
      ),
    ),
  )

  // ---- Ground: the plaza lit by the stadium, avenues and car parks under street lamps
  const groundMaterial = keep(
    new THREE.ShaderMaterial({
      uniforms: { ...fogUniforms },
      vertexShader: worldVertex,
      fragmentShader: /* glsl */ `
        ${fogGlsl}
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          float r = length(p / vec2(${A.toFixed(1)}, ${B.toFixed(1)}));
          vec3 col = vec3(0.012, 0.014, 0.016) * (0.7 + 0.6 * hash1(floor(p * 3.0)));
          // Spill from the facade and its gates onto the plaza
          col += vec3(0.5, 0.42, 0.3) * 0.11 * exp(-max(r - 1.0, 0.0) * 9.0) * step(1.0, r);
          // Paving joints on the plaza
          vec2 g = abs(fract(p / 6.0) - 0.5);
          col += vec3(0.02) * (1.0 - smoothstep(0.0, 0.03, min(g.x, g.y))) * step(1.0, r) * step(r, 1.5);
          // Street lamps over the car parks: pools on a grid
          vec2 lot = fract(p / 38.0) - 0.5;
          float pool = exp(-dot(lot, lot) * 26.0) * smoothstep(1.55, 1.75, r) * (1.0 - smoothstep(5.5, 6.5, r));
          col += vec3(0.55, 0.45, 0.3) * pool * 0.12;
          // Avenues out to the city, every 45 degrees
          float a = atan(p.y, p.x) / 6.2831853 * 8.0;
          float road = 1.0 - smoothstep(0.012, 0.03, abs(fract(a) - 0.5) * (r * 0.5 + 0.5) * 0.25);
          col += vec3(0.5, 0.35, 0.18) * road * 0.05 * step(1.3, r);
          gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
        }
      `,
    }),
  )
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(6000, 6000)), groundMaterial)
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)

  // ---- The facade: dark ribs, the concourse's warm windows, the gates, two neon bands
  const facade = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(1, 1, H, 256, 1, true)),
    keep(
      new THREE.ShaderMaterial({
        uniforms: { ...fogUniforms, uTime: time },
        side: THREE.DoubleSide,
        vertexShader: worldVertex,
        fragmentShader: /* glsl */ `
          ${fogGlsl}
          uniform float uTime;
          varying vec3 vWorld;
          varying vec2 vUv;
          void main() {
            float u = vUv.x;
            float y = vWorld.y;
            vec3 col = vec3(0.016, 0.02, 0.026);
            // Vertical ribs catching the light from below
            float rib = 1.0 - smoothstep(0.0, 0.18, abs(fract(u * 180.0) - 0.5) * 2.0 - 0.6);
            float wash = exp(-y / 7.0);
            col += vec3(0.42, 0.38, 0.32) * (0.05 + 0.25 * rib) * wash;
            // The concourse: a band of warm windows with mullions, a few dark
            float band = step(4.4, y) * step(y, 7.4);
            vec2 pane = vec2(fract(u * 1400.0), fract((y - 4.4) / 1.5));
            float mull = step(0.12, pane.x) * step(pane.x, 0.88) * step(0.1, pane.y) * step(pane.y, 0.9);
            float lit = 0.35 + 0.65 * step(0.25, hash1(vec2(floor(u * 1400.0), floor((y - 4.4) / 1.5))));
            col += vec3(1.0, 0.72, 0.42) * band * mull * lit * 0.22;
            // Eight gates, bright at the bottom
            float gate = 1.0 - smoothstep(0.004, 0.006, abs(fract(u * 8.0 + 0.5) - 0.5) / 8.0);
            col += vec3(1.0, 0.8, 0.52) * gate * step(y, 3.6) * 0.42;
            // Neon: a thin line over the concourse, a bright band under the roof that pulses round
            float neonLow = 1.0 - smoothstep(0.0, 0.12, abs(y - 9.2));
            float neonTop = 1.0 - smoothstep(0.0, 0.3, abs(y - ${(H - 1.4).toFixed(1)}));
            float chase = 0.75 + 0.25 * sin(u * 62.83 - uTime * 2.0);
            col += vec3(0.42, 1.0, 0.06) * (neonLow * 0.8 + neonTop * 2.2 * chase);
            gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
          }
        `,
      }),
    ),
  )
  facade.scale.set(A, 1, B)
  facade.position.y = H / 2
  scene.add(facade)

  // ---- Roof: a dark ring sloping up to the inside edge
  const roofMaterial = keep(
    new THREE.ShaderMaterial({
      uniforms: { ...fogUniforms },
      side: THREE.DoubleSide,
      vertexShader: worldVertex,
      fragmentShader: /* glsl */ `
        ${fogGlsl}
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          // Ribs across the roof, lit faintly from the bowl along the inner edge
          float rib = step(0.85, fract(vUv.x * 90.0));
          vec3 col = vec3(0.012, 0.015, 0.02) + vec3(0.04, 0.06, 0.045) * rib * vUv.y + vec3(0.25, 0.45, 0.25) * pow(vUv.y, 8.0) * 0.4;
          gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
        }
      `,
    }),
  )
  scene.add(new THREE.Mesh(keep(ellipseRing(1.03, ROOF_IN, H, H + 4)), roofMaterial))

  // ---- Inside: the stands (crowd sparkle), the field and the oval, seen from the air
  scene.add(
    new THREE.Mesh(
      keep(ellipseRing(ROOF_IN - 0.01, FLOOR + 0.02, H - 1, 1.2, 160)),
      keep(
        new THREE.ShaderMaterial({
          uniforms: { ...fogUniforms, uTime: time },
          side: THREE.DoubleSide,
          vertexShader: worldVertex,
          fragmentShader: /* glsl */ `
            ${fogGlsl}
            uniform float uTime;
            varying vec3 vWorld;
            varying vec2 vUv;
            void main() {
              vec2 grid = vec2(vUv.x * 2400.0, vUv.y * 90.0);
              vec2 cell = floor(grid);
              float n = hash1(cell);
              // Rows of people, lit by the floodlights, and the odd phone flashing
              vec3 col = vec3(0.03, 0.042, 0.036) * (0.5 + n) + vec3(0.01, 0.025, 0.015);
              // Tiers: a darker step every few rows, and the gangways up through them
              col *= 0.55 + 0.45 * step(0.12, fract(vUv.y * 9.0));
              col *= 0.4 + 0.6 * step(0.006, abs(fract(vUv.x * 24.0) - 0.5));
              vec2 f = fract(grid) - 0.5;
              float dot1 = step(length(f), 0.3);
              float flash = step(0.992, fract(n * 13.7 + uTime * (0.3 + n))) * dot1;
              col += vec3(1.0) * flash * 0.9;
              gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
            }
          `,
        }),
      ),
    ),
  )
  const field = new THREE.Mesh(
    keep(new THREE.CircleGeometry(1, 96)),
    keep(
      new THREE.ShaderMaterial({
        uniforms: { ...fogUniforms },
        vertexShader: worldVertex,
        fragmentShader: /* glsl */ `
          ${fogGlsl}
          varying vec3 vWorld;
          void main() {
            vec2 q = vWorld.xz / vec2(${(A * (FLOOR + 0.03)).toFixed(2)}, ${(B * (FLOOR + 0.03)).toFixed(2)});
            float r = length(q);
            vec3 col = vec3(0.008, 0.026, 0.011) * (0.8 + 0.3 * step(0.5, fract(q.x * 6.0)));
            // The oval: dark rubber with neon lane lines
            float track = step(0.78, r) * step(r, 0.98);
            col = mix(col, vec3(0.025, 0.025, 0.027), track);
            float lane = 1.0 - smoothstep(0.0, 0.004, abs(fract((r - 0.78) / 0.025) - 0.5) * 0.025 - 0.0105);
            col += vec3(0.42, 1.0, 0.06) * lane * track * 0.7;
            gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
          }
        `,
      }),
    ),
  )
  field.rotation.x = -Math.PI / 2
  field.scale.set(A * (FLOOR + 0.03), B * (FLOOR + 0.03), 1)
  field.position.y = 1.2
  scene.add(field)

  // ---- The light pouring up out of the bowl into the haze
  const glowMaterial = keep(
    new THREE.ShaderMaterial({
      uniforms: { uLevel: { value: 1 } },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: glowVertex,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec2 vUv;
        varying float vEdge;
        void main() {
          float a = pow(1.0 - vUv.y, 3.0) * (0.015 + 0.09 * vEdge) * uLevel;
          gl_FragColor = vec4(vec3(0.62, 1.0, 0.62) * a, 1.0);
        }
      `,
    }),
  )
  const glow = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(1, 1.05, 70, 96, 1, true)),
    glowMaterial,
  )
  glow.scale.set(A * ROOF_IN, 1, B * ROOF_IN)
  glow.position.y = H + 4 + 35
  scene.add(glow)

  // ---- The crown: floodlights round the roof's inner edge
  const lampCount = 56
  const lampPositions = new Float32Array(lampCount * 3)
  for (let i = 0; i < lampCount; i++) {
    const a = (i / lampCount) * Math.PI * 2
    lampPositions.set(
      [A * (ROOF_IN + 0.015) * Math.cos(a), H + 4.6, B * (ROOF_IN + 0.015) * Math.sin(a)],
      i * 3,
    )
  }
  const lampGeometry = keep(new THREE.BufferGeometry())
  lampGeometry.setAttribute('position', new THREE.BufferAttribute(lampPositions, 3))
  const lampUniforms = { uScale: { value: 400 } }
  scene.add(
    new THREE.Points(
      lampGeometry,
      keep(
        new THREE.ShaderMaterial({
          uniforms: lampUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: /* glsl */ `
            uniform float uScale;
            void main() {
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              gl_PointSize = clamp(uScale * 2.6 / max(-mv.z, 0.01), 2.0, 60.0);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            void main() {
              float d = length(gl_PointCoord - 0.5);
              float core = smoothstep(0.18, 0.0, d);
              float halo = smoothstep(0.5, 0.0, d) * 0.35;
              gl_FragColor = vec4(vec3(0.9, 1.0, 0.92) * (core * 3.0 + halo), 1.0);
            }
          `,
        }),
      ),
    ),
  )

  // ---- The big screen over the main gate, the partner's panels either side
  // Two pictures and an LED wipe between them: a bright scan line sweeps down, the new one behind it
  const eventMap = keep(screenTexture(o.event, o.sex))
  const athleteMap = o.athlete ? keep(athleteTexture(o.athlete)) : eventMap
  const screenWipe = { value: 0 }
  const screenMaterial = keep(
    new THREE.ShaderMaterial({
      uniforms: {
        uFrom: { value: eventMap },
        uTo: { value: athleteMap },
        uWipe: screenWipe,
        uTime: time,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFrom;
        uniform sampler2D uTo;
        uniform float uWipe;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          // The wipe runs top to bottom: above the line the new picture, below it the old
          float edge = 1.0 - uWipe * 1.2;
          float shown = step(edge, vUv.y);
          vec3 col = mix(texture2D(uFrom, vUv).rgb, texture2D(uTo, vUv).rgb, shown);
          float line = exp(-abs(vUv.y - edge) * 90.0) * step(0.001, uWipe) * step(uWipe, 0.999);
          col += vec3(0.6, 1.0, 0.5) * line * 1.4;
          // A flicker while it switches, like a big screen changing source
          float switching = step(0.001, uWipe) * step(uWipe, 0.999);
          col *= 1.0 - switching * 0.25 * step(0.5, fract(uTime * 23.0));
          gl_FragColor = vec4(col * 0.85, 1.0);
        }
      `,
    }),
  )
  const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(26, 10.8)), screenMaterial)
  screen.position.set(0, 15.6, B + 0.7)
  scene.add(screen)
  const screenFrame = new THREE.Mesh(
    keep(new THREE.BoxGeometry(27.2, 12, 0.6)),
    keep(new THREE.MeshBasicMaterial({ color: 0x020302 })),
  )
  screenFrame.position.set(0, 15.6, B + 0.3)
  scene.add(screenFrame)
  const panelMap = keep(panelTexture())
  const panelMaterial = keep(new THREE.MeshBasicMaterial({ map: panelMap, toneMapped: false }))
  for (const side of [-1, 1]) {
    // On the ellipse, turned to face out along its normal
    const a = Math.PI / 2 - side * 0.3
    const x = A * Math.cos(a)
    const z = B * Math.sin(a)
    const normal = new THREE.Vector2(x / (A * A), z / (B * B)).normalize()
    const panel = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 9)), panelMaterial)
    panel.position.set(x + normal.x * 0.6, 14.5, z + normal.y * 0.6)
    panel.rotation.y = Math.atan2(normal.x, normal.y)
    scene.add(panel)
  }

  // ---- The city: blocks of offices and flats all round, windows lit here and there
  const buildingCount = 320
  const buildings = new THREE.InstancedMesh(
    keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
    keep(
      new THREE.ShaderMaterial({
        uniforms: { ...fogUniforms },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          varying vec3 vNormalW;
          varying float vSeed;
          void main() {
            vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            vNormalW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
            vSeed = float(gl_InstanceID);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          ${fogGlsl}
          varying vec3 vWorld;
          varying vec3 vNormalW;
          varying float vSeed;
          void main() {
            vec3 col = vec3(0.012, 0.015, 0.02);
            if (abs(vNormalW.y) < 0.5) {
              float along = abs(vNormalW.x) > 0.5 ? vWorld.z : vWorld.x;
              vec2 cell = vec2(floor(along / 3.2), floor(vWorld.y / 3.6));
              vec2 f = vec2(fract(along / 3.2), fract(vWorld.y / 3.6));
              float window = step(0.22, f.x) * step(f.x, 0.78) * step(0.3, f.y) * step(f.y, 0.75);
              float n = hash1(cell + vSeed * 7.13);
              float on = step(0.72, n);
              vec3 tint = n > 0.93 ? vec3(0.6, 0.8, 1.0) : vec3(1.0, 0.78, 0.48);
              col += tint * window * on * 0.55;
            }
            gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
          }
        `,
      }),
    ),
    buildingCount,
  )
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < buildingCount; i++) {
    const angle = hash(i + 0.17) * Math.PI * 2
    const distance = 420 + Math.pow(hash(i + 0.53), 0.7) * 900
    const width = 18 + hash(i + 0.91) * 34
    const depth = 18 + hash(i + 0.37) * 34
    const height = 12 + Math.pow(hash(i + 0.71), 2.2) * 120
    matrix.compose(
      new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(i + 0.29) * 0.6),
      new THREE.Vector3(width, height, depth),
    )
    buildings.setMatrixAt(i, matrix)
  }
  scene.add(buildings)

  // ---- Street lamps over the car parks
  const lampPosts: number[] = []
  for (let gx = -12; gx <= 12; gx++) {
    for (let gz = -12; gz <= 12; gz++) {
      const x = gx * 38
      const z = gz * 38
      const r = Math.hypot(x / A, z / B)
      if (r < 1.62 || r > 6.3) continue
      lampPosts.push(x, 7, z)
    }
  }
  const postGeometry = keep(new THREE.BufferGeometry())
  postGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lampPosts, 3))
  scene.add(
    new THREE.Points(
      postGeometry,
      keep(
        new THREE.ShaderMaterial({
          uniforms: lampUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: /* glsl */ `
            uniform float uScale;
            void main() {
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              gl_PointSize = clamp(uScale * 0.9 / max(-mv.z, 0.01), 1.5, 24.0);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            void main() {
              float d = length(gl_PointCoord - 0.5);
              gl_FragColor = vec4(vec3(1.0, 0.8, 0.55) * smoothstep(0.5, 0.0, d) * 1.4, 1.0);
            }
          `,
        }),
      ),
    ),
  )

  // ---- Fans walking in: dark figures against the lit facade, some with a phone up
  const fanCount = 420
  const fanSeeds = new Float32Array(fanCount * 4)
  for (let i = 0; i < fanCount; i++) {
    // Mostly on the main gate's side, where the plaza shot looks
    const front = hash(i + 0.4) < 0.75
    const angle = front ? Math.PI / 2 + (hash(i + 0.1) - 0.5) * 1.1 : hash(i + 0.1) * Math.PI * 2
    fanSeeds.set(
      [angle, 1.03 + hash(i + 0.2) * 0.75, 0.9 + hash(i + 0.6) * 0.7, hash(i + 0.8)],
      i * 4,
    )
  }
  const fanGeometry = keep(new THREE.InstancedBufferGeometry())
  const quad = new THREE.PlaneGeometry(0.55, 1.75).translate(0, 0.875, 0)
  fanGeometry.index = quad.index
  fanGeometry.setAttribute('position', quad.getAttribute('position'))
  fanGeometry.setAttribute('uv', quad.getAttribute('uv'))
  fanGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(fanSeeds, 4))
  fanGeometry.instanceCount = fanCount
  scene.add(
    new THREE.Mesh(
      fanGeometry,
      keep(
        new THREE.ShaderMaterial({
          uniforms: { ...fogUniforms, uTime: time },
          vertexShader: /* glsl */ `
            attribute vec4 aSeed; // angle, start radius, pace, phase
            uniform float uTime;
            varying vec2 vUv;
            varying float vPhone;
            varying vec3 vWorld;
            void main() {
              vUv = uv;
              // Walking in toward the facade along their angle, looping
              float loop = fract(aSeed.w + uTime * 0.012 * aSeed.z);
              float r = mix(aSeed.y, 1.01, loop);
              vec3 base = vec3(cos(aSeed.x) * ${A.toFixed(1)} * r, 0.0, sin(aSeed.x) * ${B.toFixed(1)} * r);
              base.x += sin(aSeed.w * 40.0) * 2.0;
              // Billboard: face the camera around the vertical axis
              vec3 toCam = normalize(vec3(cameraPosition.x - base.x, 0.0, cameraPosition.z - base.z));
              vec3 right = vec3(toCam.z, 0.0, -toCam.x);
              float bob = abs(sin(uTime * 6.0 * aSeed.z + aSeed.w * 30.0)) * 0.05;
              vec3 world = base + right * position.x + vec3(0.0, position.y + bob, 0.0);
              vWorld = world;
              vPhone = step(0.82, fract(aSeed.w * 7.31));
              gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            ${fogGlsl}
            varying vec2 vUv;
            varying float vPhone;
            varying vec3 vWorld;
            void main() {
              // A rough person: head over shoulders over legs
              vec2 p = vUv * 2.0 - 1.0;
              float head = step(length(vec2(p.x, (p.y - 0.78) * 1.4)), 0.32);
              float body = step(abs(p.x), 0.62 - max(p.y - 0.5, 0.0) * 0.8) * step(p.y, 0.55) * step(-0.95, p.y);
              float person = max(head, body);
              if (person < 0.5) discard;
              vec3 col = vec3(0.008, 0.009, 0.011);
              // A phone screen at chest height on some
              float phone = vPhone * step(length(vec2(p.x - 0.3, p.y - 0.25)), 0.16);
              col += vec3(0.8, 0.9, 1.0) * phone * 2.0;
              gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
            }
          `,
        }),
      ),
    ),
  )

  // ---- The camera: one continuous flight along the keyframes
  const eyeOut = [0, 0, 0]
  const lookOut = [0, 0, 0]
  const fovOut = [0]

  function update(t: number): FrameFx {
    time.value = t
    spline(t, (key) => key.eye, eyeOut)
    spline(t, (key) => key.look, lookOut)
    spline(t, (key) => [key.fov], fovOut)
    camera.position.set(eyeOut[0]!, eyeOut[1]!, eyeOut[2]!)
    camera.lookAt(lookOut[0]!, lookOut[1]!, lookOut[2]!)
    camera.fov = baseFov * fovOut[0]!
    camera.updateProjectionMatrix()
    // The big screen: tonight's event, then the athlete to beat
    screenWipe.value = progress(t, SCREEN_SWITCH, SCREEN_SWITCH + 0.5)
    // The wall of light fades as the camera climbs through it, so the bowl itself shows
    const rising = progress(t, 7.8, EXTERIOR_SECONDS - 0.6)
    glowMaterial.uniforms.uLevel!.value = (0.85 + 0.15 * Math.sin(t * 1.7)) * (1 - 0.85 * rising)
    return { flash: 0, zoomBlur: 0, aberration: 0, bloom: 0.75 }
  }

  return {
    scene,
    camera,
    duration: EXTERIOR_SECONDS,
    update,
    resize(width: number, height: number) {
      camera.aspect = width / height
      baseFov = baseFovFor(width, height)
      lampUniforms.uScale.value = pointScaleFor(height)
    },
    dispose() {
      for (const thing of disposables) thing.dispose()
      quad.dispose()
    },
  }
}
