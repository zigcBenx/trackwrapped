import * as THREE from 'three'
import type { FrameFx, IntroScene } from '../engine'
import { easeInOutCubic, easeOutCubic, hash, lerp, progress } from '../math'
import { baseFovFor, pointScaleFor } from '../stadium/stadium'
import { drawLogo } from '../../brand/logo'
import { drawPartnerLogo, partner } from '../../wrap/partner'
import { SEASON } from '../../config/season'

/*
 * The stadium from outside, before the wrap goes in, the way a broadcast opens a championship
 * night: three cuts, about eight seconds, any tap skips it.
 *   1. Aerial: over the city lights toward the stadium, its roof a crown of floodlights.
 *   2. The facade from the plaza: the big screen with tonight's event, fans walking in.
 *   3. A crane up the facade and over the roof into the glowing bowl; then the wrap's own intro
 *      opens from black inside.
 * Built from a handful of shaded meshes in the neon look of the rest; nothing to download.
 */

/** The facade's ellipse (half-axes, metres) and height */
const A = 118
const B = 92
const H = 26
/** The roof's inner edge and the bowl floor, as fractions of the facade's ellipse */
const ROOF_IN = 0.72
const FLOOR = 0.44

const CUTS = [0, 3.0, 5.6]
export const EXTERIOR_SECONDS = 8.2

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
}

/** The big screen over the main gate: the logo, the season, tonight's event */
function screenTexture(event: string, sex: ExteriorOptions['sex']) {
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
  // LED rows
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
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
  const glow = new THREE.Mesh(keep(new THREE.CylinderGeometry(1, 1.05, 70, 96, 1, true)), glowMaterial)
  glow.scale.set(A * ROOF_IN, 1, B * ROOF_IN)
  glow.position.y = H + 4 + 35
  scene.add(glow)

  // ---- The crown: floodlights round the roof's inner edge
  const lampCount = 56
  const lampPositions = new Float32Array(lampCount * 3)
  for (let i = 0; i < lampCount; i++) {
    const a = (i / lampCount) * Math.PI * 2
    lampPositions.set([A * (ROOF_IN + 0.015) * Math.cos(a), H + 4.6, B * (ROOF_IN + 0.015) * Math.sin(a)], i * 3)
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
  const screenMap = keep(screenTexture(o.event, o.sex))
  const screenMaterial = keep(new THREE.MeshBasicMaterial({ map: screenMap, toneMapped: false }))
  const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(26, 10.8)), screenMaterial)
  screen.position.set(0, 15.6, B + 0.7)
  scene.add(screen)
  const screenFrame = new THREE.Mesh(keep(new THREE.BoxGeometry(27.2, 12, 0.6)), keep(new THREE.MeshBasicMaterial({ color: 0x020302 })))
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
    fanSeeds.set([angle, 1.03 + hash(i + 0.2) * 0.75, 0.9 + hash(i + 0.6) * 0.7, hash(i + 0.8)], i * 4)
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

  // ---- The camera: three cuts
  const eye = new THREE.Vector3()
  const look = new THREE.Vector3()
  function shot(t: number) {
    if (t < CUTS[1]!) {
      // 1. Aerial: in over the city, the crown of lights ahead
      const k = easeInOutCubic(progress(t, CUTS[0]!, CUTS[1]!))
      eye.set(lerp(-250, -125, k), lerp(150, 92, k), lerp(430, 265, k))
      look.set(lerp(-15, 0, k), lerp(22, 10, k), 0)
      return lerp(baseFov * 0.8, baseFov * 0.74, k)
    }
    if (t < CUTS[2]!) {
      // 2. The plaza: low, tracking past the fans with the screen above
      const k = easeOutCubic(progress(t, CUTS[1]!, CUTS[2]!))
      eye.set(lerp(-30, -9, k), lerp(1.5, 1.9, k), lerp(B + 46, B + 36, k))
      look.set(lerp(-6, 0, k), 13.5, B)
      return baseFov
    }
    // 3. The crane: up the facade, over the roof, down into the bowl
    const k = easeInOutCubic(progress(t, CUTS[2]!, EXTERIOR_SECONDS))
    eye.set(lerp(20, 2, k), lerp(5, H + 58, k), lerp(B + 30, B + 6, k))
    look.set(0, lerp(18, 0, k), lerp(B, -18, k))
    return lerp(baseFov, baseFov * 0.92, k)
  }

  function update(t: number): FrameFx {
    time.value = t
    camera.fov = shot(t)
    camera.position.copy(eye)
    camera.lookAt(look)
    camera.updateProjectionMatrix()
    // A soft flash on each cut, like a broadcast switching cameras
    const sinceCut = Math.min(...CUTS.slice(1).map((cut) => (t >= cut ? t - cut : Infinity)))
    const cut = Number.isFinite(sinceCut) ? Math.exp(-sinceCut * 10) : 0
    // The wall of light fades as the crane rises through it, so the bowl itself shows
    const rising = progress(t, CUTS[2]! + 0.6, EXTERIOR_SECONDS - 0.8)
    glowMaterial.uniforms.uLevel!.value = (0.85 + 0.15 * Math.sin(t * 1.7)) * (1 - 0.85 * rising)
    return {
      flash: cut * 0.18,
      zoomBlur: 0,
      aberration: cut * 0.004,
      bloom: 0.75,
    }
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
