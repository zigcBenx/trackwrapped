import * as THREE from 'three'
import { createBanners, drawLogoFlag } from './banners'
import { hash } from '../intro/math'
import type { TrackLayout } from '../intro/stadium/layout'
import { STAND_HIGH, STAND_LOW } from '../intro/stadium/stadium'
import { NEON_CSS, fitFont } from './draw'
import { sbText, type WrapStats } from './stats'

/*
 * The crowd in the stands: thousands of fans as one instanced draw call. Each one is a billboard
 * from a small atlas (eight body shapes, sitting or arms up), tinted with its own shirt. A few hold
 * signs written from the athlete's real season, and some wave the flags of the countries they raced in.
 * The scene drives three numbers: how lit they are, how excited, and how many are still there.
 */

const ATLAS = 2048
const PERSON = { w: 128, h: 192 }
const VARIANTS = 8
/** Signs are big and sharp: they have to read from the track */
const SIGN = { w: 512, h: 256, top: 384, perRow: 4 }
const FLAG = { w: 256, h: 160, top: 896, perRow: 4 }
/** A sign's size in the stands, metres: a big two-handed banner */
const SIGN_SIZE = { w: 4.2, h: 2.1 }
/** Country flags take slots 0-3; this one is TrackWrapped's */
const LOGO_FLAG = 4
const flagCell = (i: number) => ({ x: (i % FLAG.perRow) * FLAG.w, y: FLAG.top + Math.floor(i / FLAG.perRow) * FLAG.h })

/** Flag colours by World Athletics country code: stripes, horizontal unless `vertical` */
const FLAGS: Record<string, { stripes: string[]; vertical?: boolean }> = {
  SLO: { stripes: ['#ffffff', '#0047ab', '#e2231a'] },
  CRO: { stripes: ['#e2231a', '#ffffff', '#171796'] },
  SRB: { stripes: ['#c6363c', '#0c4076', '#ffffff'] },
  BIH: { stripes: ['#002395', '#fecb00', '#002395'], vertical: true },
  MNE: { stripes: ['#c40308', '#d3ae3b', '#c40308'] },
  MKD: { stripes: ['#d20000', '#ffe600', '#d20000'] },
  AUT: { stripes: ['#ed2939', '#ffffff', '#ed2939'] },
  GER: { stripes: ['#000000', '#dd0000', '#ffce00'] },
  ITA: { stripes: ['#009246', '#ffffff', '#ce2b37'], vertical: true },
  FRA: { stripes: ['#0055a4', '#ffffff', '#ef4135'], vertical: true },
  ESP: { stripes: ['#aa151b', '#f1bf00', '#f1bf00', '#aa151b'] },
  POR: { stripes: ['#006600', '#ff0000', '#ff0000'], vertical: true },
  HUN: { stripes: ['#ce2939', '#ffffff', '#477050'] },
  SUI: { stripes: ['#d52b1e'] },
  POL: { stripes: ['#ffffff', '#dc143c'] },
  CZE: { stripes: ['#ffffff', '#d7141a'] },
  SVK: { stripes: ['#ffffff', '#0b4ea2', '#ee1c25'] },
  NED: { stripes: ['#ae1c28', '#ffffff', '#21468b'] },
  BEL: { stripes: ['#000000', '#fdda24', '#ef3340'], vertical: true },
  IRL: { stripes: ['#169b62', '#ffffff', '#ff883e'], vertical: true },
  GBR: { stripes: ['#012169', '#c8102e', '#ffffff', '#c8102e', '#012169'] },
  USA: { stripes: ['#b22234', '#ffffff', '#b22234', '#ffffff', '#3c3b6e'] },
  ROU: { stripes: ['#002b7f', '#fcd116', '#ce1126'], vertical: true },
  BUL: { stripes: ['#ffffff', '#00966e', '#d62612'] },
  GRE: { stripes: ['#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf'] },
  UKR: { stripes: ['#0057b7', '#ffd700'] },
  EST: { stripes: ['#0072ce', '#000000', '#ffffff'] },
  LTU: { stripes: ['#fdb913', '#006a44', '#c1272d'] },
  LAT: { stripes: ['#9e3039', '#ffffff', '#9e3039'] },
  FIN: { stripes: ['#ffffff', '#002f6c', '#ffffff'] },
  SWE: { stripes: ['#006aa7', '#fecc00', '#006aa7'] },
  NOR: { stripes: ['#ba0c2f', '#ffffff', '#00205b', '#ffffff', '#ba0c2f'] },
  DEN: { stripes: ['#c8102e', '#ffffff', '#c8102e'] },
  JAM: { stripes: ['#009b3a', '#fed100', '#000000', '#fed100', '#009b3a'] },
}

/** Shirt colours: mostly dark street clothes, a few loud ones */
const SHIRTS = ['#262a33', '#3a3f4a', '#1d2a44', '#4a2b2b', '#2c3b2e', '#5a5a5a', '#d9d9d9', '#b23a3a', '#2f5fb0', '#d8b23a', '#7a3fa0', '#e07a2f']

function cellUv(x: number, y: number, w: number, h: number): [number, number, number, number] {
  // CanvasTexture flips Y: canvas row 0 is v = 1
  return [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS]
}

/**
 * People are drawn as masks, not pictures: red = shirt, green = skin, blue = hair.
 * The shader paints each fan's own colours into them.
 */
function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, variant: number, armsUp: boolean) {
  const cx = x + PERSON.w / 2
  const bottom = y + PERSON.h
  const shoulders = 38 + (variant % 3) * 6
  const head = 19 + (variant % 2) * 3
  const neckY = bottom - 100
  const headY = neckY - head + 2

  // Arms, behind the body when raised
  ctx.lineCap = 'round'
  if (armsUp) {
    for (const side of [-1, 1]) {
      const spread = variant % 4 === 3 ? 0.25 : 0.5
      const handX = cx + side * (shoulders + 10 + spread * 20)
      const handY = y + 14 + (variant % 3) * 6
      ctx.strokeStyle = '#f00'
      ctx.lineWidth = 17
      ctx.beginPath()
      ctx.moveTo(cx + side * (shoulders - 8), neckY + 20)
      ctx.lineTo(handX, handY + 18)
      ctx.stroke()
      ctx.fillStyle = '#0f0'
      ctx.beginPath()
      ctx.arc(handX, handY + 10, 9, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Torso with rounded shoulders
  ctx.fillStyle = '#f00'
  ctx.beginPath()
  ctx.moveTo(cx - shoulders, bottom)
  ctx.lineTo(cx - shoulders, neckY + 30)
  ctx.quadraticCurveTo(cx - shoulders, neckY + 6, cx - shoulders + 24, neckY + 4)
  ctx.lineTo(cx + shoulders - 24, neckY + 4)
  ctx.quadraticCurveTo(cx + shoulders, neckY + 6, cx + shoulders, neckY + 30)
  ctx.lineTo(cx + shoulders, bottom)
  ctx.closePath()
  ctx.fill()

  // One in eight films the race on their phone
  if (!armsUp && variant === 7) {
    ctx.strokeStyle = '#f00'
    ctx.lineWidth = 15
    ctx.beginPath()
    ctx.moveTo(cx + shoulders - 10, neckY + 26)
    ctx.lineTo(cx + 18, neckY - 10)
    ctx.stroke()
    ctx.fillStyle = '#00f'
    ctx.fillRect(cx + 6, neckY - 44, 20, 32)
  }

  // Neck and head
  ctx.fillStyle = '#0f0'
  ctx.fillRect(cx - 8, neckY - 8, 16, 16)
  ctx.beginPath()
  ctx.ellipse(cx, headY, head * 0.86, head, 0, 0, Math.PI * 2)
  ctx.fill()

  // Hair: short, long, a cap or a bun
  ctx.fillStyle = '#00f'
  const style = variant % 4
  ctx.beginPath()
  if (style === 0) {
    ctx.ellipse(cx, headY - head * 0.35, head * 0.9, head * 0.7, 0, Math.PI, 0)
  } else if (style === 1) {
    ctx.ellipse(cx, headY - 2, head * 1.05, head * 1.08, 0, Math.PI * 1.05, -0.05 * Math.PI)
    ctx.rect(cx - head * 1.05, headY - 2, 8, head + 22)
    ctx.rect(cx + head * 1.05 - 8, headY - 2, 8, head + 22)
  } else if (style === 2) {
    ctx.ellipse(cx, headY - head * 0.45, head * 0.95, head * 0.62, 0, Math.PI, 0)
    ctx.rect(cx - 2, headY - head * 0.5, head * 1.5, 7)
  } else {
    ctx.ellipse(cx, headY - head * 0.4, head * 0.88, head * 0.62, 0, Math.PI, 0)
    ctx.moveTo(cx + 9, headY - head - 4)
    ctx.arc(cx, headY - head - 4, 9, 0, Math.PI * 2)
  }
  ctx.fill()
}

function drawSign(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, style: number) {
  const k = SIGN.w / 256
  const pad = 6 * k
  const styles: Array<[string, string]> = [
    ['#f2f2ec', '#111'],
    [NEON_CSS, '#061000'],
    ['#111', NEON_CSS],
    ['#ffd23a', '#111'],
  ]
  const [bg, fg] = styles[style % styles.length]!
  ctx.fillStyle = bg
  ctx.fillRect(x + pad, y + pad, SIGN.w - pad * 2, SIGN.h - pad * 2)
  ctx.strokeStyle = fg
  ctx.lineWidth = 4 * k
  ctx.strokeRect(x + pad + 5 * k, y + pad + 5 * k, SIGN.w - (pad + 5 * k) * 2, SIGN.h - (pad + 5 * k) * 2)
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // As big as the sign allows: two lines fill it top to bottom
  const lines = text.split('\n')
  const room = SIGN.w - 36 * k
  const tall = lines.length > 1 ? 46 * k : 74 * k
  const size = Math.min(...lines.map((line) => fitFont(ctx, line, 900, tall, room, 14, 0, 'condensed')))
  fitFont(ctx, lines[0]!, 900, size, room, 14, 0, 'condensed')
  lines.forEach((line, i) => ctx.fillText(line, x + SIGN.w / 2, y + SIGN.h / 2 + (i - (lines.length - 1) / 2) * size * 0.98 + 2 * k))
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, code: string) {
  const flag = FLAGS[code] ?? { stripes: ['#ffffff', NEON_CSS, '#111111'] }
  // Pole on the left, cloth to the right
  ctx.fillStyle = '#555'
  ctx.fillRect(x + 6, y + 4, 8, FLAG.h - 4)
  const left = x + 14
  const top = y + 8
  const w = FLAG.w - 22
  const h = 100
  const n = flag.stripes.length
  flag.stripes.forEach((color, i) => {
    ctx.fillStyle = color
    if (flag.vertical) ctx.fillRect(left + (i * w) / n, top, w / n + 1, h)
    else ctx.fillRect(left, top + (i * h) / n, w, h / n + 1)
  })
  if (code === 'SUI') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(left + w / 2 - 9, top + 22, 18, 56)
    ctx.fillRect(left + w / 2 - 28, top + 41, 56, 18)
  }
}

const surnameOf = (name: string) => {
  const parts = name.trim().split(/\s+/)
  return (parts.length > 1 ? parts[parts.length - 1]! : parts[0]!).toUpperCase()
}

/** Sign slogans written from the season */
function slogans(stats: WrapStats) {
  const surname = surnameOf(stats.athleteName)
  const first = stats.athleteName.trim().split(/\s+/)[0]!.toUpperCase()
  const city = stats.bestDay?.city ?? stats.cities[0]
  const list = [
    `GO ${surname}!`,
    `SB ${sbText(stats).toUpperCase()}\nLET'S GO`,
    'LANE 4\nFAN CLUB',
    stats.nemesis ? `${surnameOf(stats.nemesis.name)}\nWHO?` : 'DIP!!!',
    city ? `${city.toUpperCase()}\nLOVES ${first}` : `${first}\nNO. 1`,
    'HI MOM!',
    `${stats.races} RACES\nLEGEND`,
    'DIP!!!',
  ]
  return [...new Set(list)].slice(0, 8)
}

function buildAtlas(stats: WrapStats, countries: string[]) {
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS
  canvas.height = ATLAS
  const ctx = canvas.getContext('2d')!
  for (let v = 0; v < VARIANTS; v++) {
    drawPerson(ctx, v * PERSON.w, 0, v, false)
    drawPerson(ctx, v * PERSON.w, PERSON.h, v, true)
  }
  const signs = slogans(stats)
  signs.forEach((text, i) =>
    drawSign(ctx, (i % SIGN.perRow) * SIGN.w, SIGN.top + Math.floor(i / SIGN.perRow) * SIGN.h, text, i),
  )
  countries.forEach((code, i) => drawFlag(ctx, (i % FLAG.perRow) * FLAG.w, FLAG.top + Math.floor(i / FLAG.perRow) * FLAG.h, code))
  // Last flag slot: TrackWrapped's own (pole on the left, like the others)
  const logo = flagCell(LOGO_FLAG)
  ctx.fillStyle = '#555'
  ctx.fillRect(logo.x + 6, logo.y + 4, 8, FLAG.h - 4)
  drawLogoFlag(ctx, logo.x + 14, logo.y + 8, FLAG.w - 22, 100)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return { texture, signs: signs.length }
}

const vertexShader = /* glsl */ `
  attribute vec3 aPos;
  attribute vec2 aSize;
  attribute vec4 aCell;
  attribute vec4 aAlt;
  attribute vec3 aTint;
  /** kind (0 person, 1 sign, 2 flag), seed, enthusiasm, s along the track */
  attribute vec4 aMeta;
  uniform float uClock;
  uniform float uCheer;
  uniform float uWaveS;
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vKind;
  varying float vSeed;
  varying float vShade;

  void main() {
    float kind = aMeta.x;
    float seed = aMeta.y;
    float keen = aMeta.z;
    // Jumping with excitement, the keen ones first
    float bounce = abs(sin(uClock * (4.0 + seed * 3.0) + seed * 40.0));
    float excited = clamp(uCheer * (0.35 + keen), 0.0, 1.0);
    float wave = exp(-pow((aMeta.w - uWaveS) / 4.0, 2.0));
    float lift = excited * bounce * 0.2 + wave * 0.45;
    float armsUp = step(0.5, max(wave, excited * step(0.45, keen)));
    vec4 cell = kind < 0.5 ? mix(aCell, aAlt, armsUp) : aCell;

    vec3 base = aPos + vec3(sin(uClock * 1.3 + seed * 20.0) * 0.03, lift, 0.0);
    // Cylindrical billboard: upright, turned to the camera
    vec3 toCamera = cameraPosition - base;
    vec3 right = normalize(vec3(toCamera.z, 0.0, -toCamera.x));
    vec3 p = base + right * position.x * aSize.x + vec3(0.0, position.y * aSize.y, 0.0);
    if (kind > 1.5) {
      // Flags ripple away from the pole
      float along = position.x + 0.5;
      p.y += sin(uClock * 7.0 - along * 5.0 + seed * 9.0) * 0.06 * along;
      p += right * sin(uClock * 5.0 + seed * 7.0) * 0.08 * along;
    }
    vUv = mix(cell.xy, cell.zw, uv);
    vTint = aTint;
    vKind = kind;
    vSeed = seed;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    // Fog to black like the rest of the stadium; the back rows sit in the dark
    float fog = exp(-pow(0.0085 * length(mv.xyz), 2.0));
    float row = clamp((aPos.y - ${STAND_LOW.toFixed(2)}) / 12.0, 0.0, 1.0);
    vShade = fog * mix(1.0, 0.45, row);
    gl_Position = projectionMatrix * mv;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uLight;
  uniform float uPresence;
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vKind;
  varying float vSeed;
  varying float vShade;

  void main() {
    // Empty seats when the stadium thins out
    if (fract(vSeed * 7.13) > uPresence) discard;
    vec4 m = texture2D(uAtlas, vUv);
    if (m.a < 0.5) discard;
    vec3 color;
    if (vKind < 0.5) {
      vec3 skin = mix(vec3(0.32, 0.2, 0.14), vec3(0.85, 0.66, 0.54), fract(vSeed * 13.7));
      vec3 hair = mix(vec3(0.03), vec3(0.35, 0.24, 0.12), step(0.7, fract(vSeed * 3.1)));
      color = m.r * vTint + m.g * skin + m.b * hair;
      color *= 0.55;
    } else {
      // Signs and flags catch the floodlights, kept under the bloom threshold
      color = m.rgb * 0.62;
      // Signs are lit a little more, so they read from the track
      color *= mix(1.0, 1.3, step(0.5, vKind) * step(vKind, 1.5));
    }
    gl_FragColor = vec4(color * uLight * vShade, 1.0);
  }
`

export interface CrowdStand {
  from: number
  to: number
  inner: number
  outer: number
}

export function createCrowd(scene: THREE.Scene, layout: TrackLayout, stands: CrowdStand[], stats: WrapStats) {
  const countries = [...new Set([stats.country, ...stats.countries].filter((c): c is string => Boolean(c)))].slice(0, 4)
  const { texture, signs } = buildAtlas(stats, countries)

  const tints = SHIRTS.map((hex) => new THREE.Color(hex))
  // Fans in the colours of the countries raced in
  for (const code of countries) {
    for (const stripe of FLAGS[code]?.stripes ?? []) tints.push(new THREE.Color(stripe))
  }
  // Muted a little, so the stands read as people rather than confetti
  const grey = new THREE.Color(0.18, 0.18, 0.2)
  for (const t of tints) t.lerp(grey, 0.3)
  const neon = new THREE.Color(NEON_CSS).multiplyScalar(0.7)

  const pos: number[] = []
  const size: number[] = []
  const cell: number[] = []
  const alt: number[] = []
  const tint: number[] = []
  const meta: number[] = []
  const push = (
    p: { x: number; y: number; z: number },
    w: number,
    h: number,
    c: [number, number, number, number],
    a: [number, number, number, number],
    color: THREE.Color,
    m: [number, number, number, number],
  ) => {
    pos.push(p.x, p.y, p.z)
    size.push(w, h)
    cell.push(...c)
    alt.push(...a)
    tint.push(color.r, color.g, color.b)
    meta.push(...m)
  }

  const ROWS = 14
  const ROW_STEP = 0.85
  const SEAT = 0.62
  let n = 0
  for (const stand of stands) {
    const sign = Math.sign(stand.outer - stand.inner)
    const depth = Math.abs(stand.outer - stand.inner)
    for (let row = 0; row < ROWS; row++) {
      const u = (0.5 + row * ROW_STEP) / depth
      const d = stand.inner + sign * (0.5 + row * ROW_STEP)
      const y = STAND_LOW + u * (STAND_HIGH - STAND_LOW)
      for (let s = stand.from; s < stand.to; s += SEAT) {
        n++
        const r = hash(n * 1.37 + 0.11)
        // Fuller near the start line, where the cameras are
        const fill = s < 30 ? 0.92 : 0.78
        if (r > fill) continue
        const jitter = (hash(n + 0.5) - 0.5) * 0.18
        const p = layout.at(s + jitter, d)
        const seed = hash(n + 0.77)
        const keen = hash(n + 0.31)
        const variant = Math.floor(hash(n + 0.91) * VARIANTS)
        const color = hash(n + 0.19) < 0.06 ? neon : tints[Math.floor(hash(n + 0.43) * tints.length)]!
        const base = { x: p.x, y, z: p.z }
        const special = hash(n + 0.63)
        const nearStart = s > -15 && s < 25
        const holdsFlag = row >= 1 && special < (nearStart ? 0.045 : 0.01)
        // Whoever holds something has their arms up
        const idle = cellUv(variant * PERSON.w, 0, PERSON.w, PERSON.h)
        const up = cellUv(variant * PERSON.w, PERSON.h, PERSON.w, PERSON.h)
        push(base, 0.62, 0.93, holdsFlag ? up : idle, up, color, [0, seed, holdsFlag ? 1 : keen, s])
        if (holdsFlag) {
          // About one flag in four is TrackWrapped's, the rest the countries raced in
          const pickLogo = countries.length === 0 || hash(n + 0.83) < 0.25
          const i = pickLogo ? LOGO_FLAG : Math.floor(hash(n + 0.27) * countries.length)
          const front = layout.at(s + jitter, d - sign * 0.12)
          const cellAt = flagCell(i)
          const c = cellUv(cellAt.x, cellAt.y, FLAG.w, FLAG.h)
          push({ x: front.x, y: y + 0.78, z: front.z }, 1.3, 0.81, c, c, color, [2, seed, 1, s])
        }
      }
    }
  }

  // The signs: big banners held up in the front rows, spaced so none hides another.
  // Plenty around the start, where the camera lingers; a few down the straight.
  let k = 0
  for (const stand of signs ? stands : []) {
    const sign = Math.sign(stand.outer - stand.inner)
    const depth = Math.abs(stand.outer - stand.inner)
    for (let s = stand.from + 2; s < stand.to - 2; s += s > -15 && s < 25 ? 7.5 : 19) {
      k++
      const row = k % 2
      const u = (0.5 + row * ROW_STEP) / depth
      const d = stand.inner + sign * (0.5 + row * ROW_STEP)
      const y = STAND_LOW + u * (STAND_HIGH - STAND_LOW)
      const front = layout.at(s, d - sign * 0.15)
      const i = Math.floor(hash(k * 2.17 + 0.27) * signs)
      const c = cellUv((i % SIGN.perRow) * SIGN.w, SIGN.top + Math.floor(i / SIGN.perRow) * SIGN.h, SIGN.w, SIGN.h)
      push({ x: front.x, y: y + 0.55, z: front.z }, SIGN_SIZE.w, SIGN_SIZE.h, c, c, neon, [1, hash(k + 0.77), 1, s])
    }
  }

  const quad = new THREE.PlaneGeometry(1, 1)
  quad.translate(0, 0.5, 0)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  geometry.setAttribute('uv', quad.getAttribute('uv'))
  geometry.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3))
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 2))
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cell), 4))
  geometry.setAttribute('aAlt', new THREE.InstancedBufferAttribute(new Float32Array(alt), 4))
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3))
  geometry.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array(meta), 4))
  geometry.instanceCount = pos.length / 3

  const uniforms = {
    uAtlas: { value: texture },
    uClock: { value: 0 },
    uCheer: { value: 0 },
    uWaveS: { value: -1e4 },
    uLight: { value: 0 },
    uPresence: { value: 1 },
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader })
  const mesh = new THREE.Mesh(geometry, material)
  // Instances spread over the whole stadium: bounds don't follow them
  mesh.frustumCulled = false
  scene.add(mesh)
  const banners = createBanners(scene, layout, stands)

  return {
    count: geometry.instanceCount,
    /**
     * clock: seconds of real time (the crowd keeps moving in bullet time); light 0..1;
     * cheer 0..1; waveS: where a Mexican wave is passing, or far away; presence: share of seats filled
     */
    set(clock: number, light: number, cheer: number, waveS: number, presence = 1) {
      uniforms.uClock.value = clock
      uniforms.uLight.value = light
      uniforms.uCheer.value = cheer
      uniforms.uWaveS.value = waveS
      uniforms.uPresence.value = presence
      banners.set(clock, light)
    },
    dispose() {
      banners.dispose()
      scene.remove(mesh)
      quad.dispose()
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

export type Crowd = ReturnType<typeof createCrowd>
