import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../intro/engine'
import { clamp01, easeInOutCubic, easeInQuad, easeOutCubic, fadeWindow, hash, ignite, lerp, progress } from '../intro/math'
import type { RaceHandle, RaceTimeline, Station } from '../intro/scenes/race'
import { straightLayout } from '../intro/stadium/layout'
import { LANE_W, NEON, aimCamera, baseFovFor, createStadium, pointScaleFor, type TowerSpec } from '../intro/stadium/stadium'
import { NEON_CSS, fitFont } from './draw'
import { fallbackMark, type FieldStyle, type WrapEvent } from './events'
import { circleRadius, createCircleRig, createPole, createVaultRig } from './fieldProps'
import type { WrapStats } from './stats'

/*
 * The field events, staged like the sprint: an approach with the season's gates along it, then the
 * decisive moment (T.cross) and what follows from the player's timing.
 *
 *   Long jump:  the board, a slow-motion flight, sand, and your mark against your rival's line.
 *   Triple jump: the same runway with the board far back from the pit (13 m, or 11 m below 14.5 m
 *               jumpers): a hop and a step, each bouncing off the runway, then the jump into the sand.
 *   Pole vault: the pole held high down the runway and lowered in the last strides, the tip dropping
 *               into the box (the camera dips to watch it stick), then it bends and throws you up,
 *               you look down on the bar from above, then fall back onto the mat and watch it.
 *   Javelin:    the javelin in your hand on the run-up, then a chase camera through the sky over the
 *               sector, and the javelin sticking into the turf at your mark.
 *   High jump:  the J: straight down the apron, the bar off to your left, then the last strides on a
 *               curve, leaning in, so you take off nearly parallel to the bar. Off the ground you turn
 *               your back to it and go over head first, face to the sky, back arched; the chin tucks,
 *               and you land on your shoulders on the mat, looking up at the bar.
 *   Discus:     a few steps into the circle, a turn to face the back, the wind-up pose, then a slow
 *               turn and a half with a story stop at each stage of it (tap as you come round to face
 *               the field), then the discus chased through the sky.
 *   Shot put:   the discus's spin in a smaller circle with a stop board, the shot tucked at your neck,
 *               pushed out at the release; a short, high flight and a thud into the turf.
 *   Hammer:     the spin again, the hammer swinging round in front of you on its wire, low then high
 *               each turn, inside a taller cage; then the ball chased through the sky, wire trailing.
 *
 * The scene exposes the same RaceHandle as the race engine, so the wrap's gates, ghosts and crowd
 * work unchanged. setOutcome() decides how far (or high) it went, before the moment plays out.
 */

export interface FieldOutcome {
  /** Metres */
  mark: number
  foul: boolean
  /** The line to beat: your rival's mark (or your own season best) */
  rival: { name: string; mark: number } | null
}

const START = 0
const RUN_FROM = -2
const OVERSHOOT = 3

/** A floating text label that always faces the camera */
function labelSprite(text: string, color: string, width = 3.2) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'rgba(0,0,0,0.72)'
  ctx.beginPath()
  ctx.roundRect(4, 4, 504, 152, 26)
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fitFont(ctx, text, 900, 92, 460, 30, 0, 'normal')
  ctx.fillText(text, 256, 84)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(width, width * (160 / 512), 1)
  sprite.renderOrder = 12
  return { sprite, material, texture }
}

/** Piecewise smooth interpolation through [time, value] keys */
function keyed(t: number, keys: Array<[number, number]>) {
  if (t <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!
    if (t <= t1) {
      const [t0, v0] = keys[i - 1]!
      return lerp(v0, v1, easeInOutCubic((t - t0) / (t1 - t0)))
    }
  }
  return keys[keys.length - 1]![1]
}

export function createFieldRun(event: WrapEvent, stats: WrapStats): DisciplineScene & {
  race: RaceHandle
  setOutcome(outcome: FieldOutcome): void
  /** 0..1 while a story gate is being read: whatever is in your hands steps back out of the way */
  setReading(level: number): void
  /** Take the rival's mark (line, ghost bar, label) out of the picture */
  hideRival(): void
} {
  const style: FieldStyle = event.style ?? (event.kind === 'jump' ? 'longJump' : 'javelin')
  const longJump = style === 'longJump'
  const tripleJump = style === 'tripleJump'
  /** Runway jumps into the sand */
  const pitJump = longJump || tripleJump
  const vault = style === 'vault'
  const highJump = style === 'highJump'
  /** Over a bar onto a mat */
  const barJump = vault || highJump
  const javelinThrow = style === 'javelin'
  const discusThrow = style === 'discus'
  const shotPut = style === 'shot'
  const hammerThrow = style === 'hammer'
  /** Spin in a circle, then let go */
  const circle = discusThrow || shotPut || hammerThrow
  const CIRCLE_R = circle ? circleRadius(style as 'discus' | 'shot' | 'hammer') : 0
  /** Runway events sit in a narrow strip of stadium; throws need the whole infield */
  const narrow = pitJump || barJump
  const LINE = START + event.distance
  // The high jump's apron is wide: you run down its right side, the bar and the mat stand to the left
  const lanes = highJump ? 6 : narrow ? 1 : 3
  const width = lanes * LANE_W
  const centre = highJump ? width - 1.5 : width / 2
  const layout = straightLayout(width, -40, narrow ? 140 : 220)

  // Pole vault: you take off a pole's length before the box; the bar stands just beyond it.
  // High jump: you take off at the line, a long stride short of the bar.
  const TAKE = vault ? LINE - 3.7 : LINE
  const BAR_S = vault ? LINE + 0.6 : LINE + 0.85
  // High jump, the J: the bar's middle stands SIDE to the left of the straight. The curve (radius
  // HJ_R) turns you HJ_TURN to the left, so you take off HJ_GAP short of the bar, a metre right of
  // its middle, running across it more than at it; the flight carries you over its middle.
  const HJ_SIDE = 4.5
  const HJ_TURN = 1.0
  const HJ_GAP = 0.9
  const HJ_OFF = 1.0
  const barD = highJump ? centre - HJ_SIDE : centre
  const HJ_R = (HJ_SIDE - HJ_OFF) / (1 - Math.cos(HJ_TURN))
  const HJ_TAKE_S = BAR_S - HJ_GAP
  const HJ_CURVE_S = HJ_TAKE_S - HJ_R * Math.sin(HJ_TURN)
  /** Metres of flight along the takeoff line, to the landing on the mat */
  const HJ_FLIGHT = 2.9
  /** How far through the flight you're over the bar */
  const HJ_OVER = HJ_GAP / Math.cos(HJ_TURN) / HJ_FLIGHT
  // The circle: you stop at the back of it and travel across it as you spin
  const BACK = LINE - CIRCLE_R * 0.68
  const ACROSS = CIRCLE_R * 1.28

  // ---- Timeline: like a race with a profile pause, but the "gun" is the first stride
  const delay = 1.6
  const gun = 6.0 + delay
  const cross = gun + event.runTime
  const flight = longJump ? 1.45 : tripleJump ? 2.4 : vault ? 2.1 : highJump ? 1.5 : discusThrow ? 2.3 : shotPut ? 1.6 : 2.5
  const land = cross + flight
  // Triple jump: the hop lands, then the step; the jump flies from there into the pit
  const hopEnd = cross + 0.72
  const stepEnd = hopEnd + 0.6
  const HOP = 0.37
  const STEP = 0.3
  const jumpFrom = tripleJump ? stepEnd : cross
  const title = land + 1.2
  // Discus: a few steps to the back of the circle, a turn to face the back, the wind-up, then the spin
  const arrive = gun + 2.2
  const turnEnd = arrive + 0.5
  const spinFrom = turnEnd + 0.9
  // The tap window opens here (WrapRun slows time): you face the back, and the field comes round once
  const lastTurn = cross - 0.45
  // Pole vault: up the pole to the top of the swing, a moment over the bar, then the fall.
  // High jump: up and over, quicker
  const apex = cross + (highJump ? HJ_OVER * flight : 0.95)
  const hang = apex + (highJump ? 0.25 : 0.5)
  const release = cross + 0.78
  const T: RaceTimeline & { land: number } = {
    flood: 0.6,
    lanes: 1.9,
    marks: 3.8 + delay,
    set: 5.0 + delay,
    gun,
    cross,
    title,
    settled: title + 1.1,
    sweep: null,
    profile: 4.3,
    land,
    runEnd: circle ? arrive : vault ? cross - 0.2 : cross,
  }

  // ---- Outcome, set by the player's timing before the moment plays
  const fallback = Number.parseFloat(stats.seasonBest) || fallbackMark(style, event.kind)
  let outcome: FieldOutcome = { mark: fallback, foul: false, rival: null }

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800)
  let baseFov = 60

  const towerRows = narrow ? [-8, 18, 44, 70] : [-8, 30, 70, 110]
  const towerD = narrow ? 22 : 40
  const towers: TowerSpec[] = towerRows.flatMap((s, i) => [
    { s, d: -towerD, bank: towerRows.length - i },
    { s, d: width + towerD, bank: towerRows.length - i },
  ])
  towers.push({ s: LINE + (narrow ? 35 : 110), d: -12, bank: 0 }, { s: LINE + (narrow ? 35 : 110), d: width + 12, bank: 0 })

  const standGap = highJump ? 11 : narrow ? 9 : 34
  const stands = [
    { from: -50, to: LINE + (narrow ? 180 : 160), inner: -standGap, outer: -standGap - 27 },
    { from: -50, to: LINE + (narrow ? 180 : 160), inner: width + standGap, outer: width + standGap + 27 },
  ]
  // The triple jump's board: 13 m from the pit for the best, 11 m (or 9 m) for the rest, as meets set it
  const BOARD_GAP = tripleJump ? (fallback >= 14.5 ? 13 : fallback >= 12 ? 11 : 9) : 1
  const tripleLabels = Array.from({ length: 5 }, (_, i) => Math.max(BOARD_GAP + 1, Math.floor(fallback) - 2) + i)
  // The shot's arcs every 2 m round where you throw
  const shotLabels = Array.from({ length: 5 }, (_, i) => Math.max(4, Math.floor(fallback / 2) * 2 - 4) + i * 2)
  const markLabels = longJump
    ? [6, 7, 8, 9]
    : tripleJump
      ? tripleLabels
      : javelinThrow
        ? [40, 50, 60, 70, 80, 90]
        : discusThrow
          ? [30, 40, 50, 60, 70]
          : hammerThrow
            ? [30, 40, 50, 60, 70, 80]
            : shotPut
              ? shotLabels
              : []
  const markUnit = pitJump ? 1 : shotPut ? 2 : 10
  const PIT_START = LINE + BOARD_GAP
  const PIT_END = PIT_START + 9
  const PIT_HALF_WIDTH = 1.375

  const stadium = createStadium(scene, {
    layout,
    lanes,
    lineFrom: START - 14,
    // (The high jump's apron has no lanes)
    lineTo: highJump ? START - 14 : pitJump ? PIT_START : barJump ? LINE - 1 : circle ? LINE - 3.6 : LINE,
    finishS: javelinThrow ? LINE : undefined,
    towers,
    stands,
    labels: markLabels.map((metres) => ({
      text: String(metres),
      s: LINE + metres,
      d: pitJump ? centre + PIT_HALF_WIDTH + 1.3 : centre,
      size: pitJump ? 0.9 : shotPut ? 1.6 : 3.2,
    })),
    pit: pitJump ? { board: LINE, start: PIT_START, end: PIT_END, centre, halfWidth: PIT_HALF_WIDTH } : undefined,
    // The vault's runway runs under the mat; the walk to the discus circle stops at the cage
    trackEnd: barJump ? LINE + 5 : circle ? LINE - 3.3 : undefined,
    action: { from: RUN_FROM - 6, to: pitJump ? PIT_END : barJump ? LINE + 8 : LINE + 90, cameraD: centre },
    gun,
    burst: land,
  })

  const disposables: Array<{ dispose(): void }> = []

  // ---- Throws: the sector and its distance arcs. The javelin's fans out from 8m behind the arc,
  // the circle throws' from the centre of the circle.
  const sectorMaterial = new THREE.MeshBasicMaterial({ color: NEON.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  disposables.push(sectorMaterial)
  const sectorBack = javelinThrow ? 8 : 0
  const origin = layout.at(LINE - sectorBack, centre)
  const half = (34.92 / 2) * (Math.PI / 180)
  if (javelinThrow || circle) {
    const startR = circle ? CIRCLE_R + 0.05 : 0
    for (const side of [-1, 1]) {
      const length = shotPut ? 30 : hammerThrow ? 95 : discusThrow ? 85 : 110
      const geometry = new THREE.PlaneGeometry(0.12, length)
      geometry.rotateX(-Math.PI / 2)
      geometry.translate(0, 0.02, -length / 2 - startR)
      disposables.push(geometry)
      const line = new THREE.Mesh(geometry, sectorMaterial)
      line.position.set(origin.x, 0, origin.z)
      line.rotation.y = side * half
      scene.add(line)
    }
    for (const metres of [...(javelinThrow ? [8] : []), ...markLabels.map((m) => m + sectorBack)]) {
      const geometry = new THREE.RingGeometry(metres - 0.06, metres + 0.06, 64, 1, Math.PI / 2 - half, half * 2)
      geometry.rotateX(-Math.PI / 2)
      disposables.push(geometry)
      const arc = new THREE.Mesh(geometry, sectorMaterial)
      arc.position.set(origin.x, 0.025, origin.z)
      scene.add(arc)
    }
  }

  // ---- The javelin
  const javelin = new THREE.Group()
  const javelinMaterials: THREE.MeshBasicMaterial[] = []
  let reading = 0
  let rivalShown = true
  if (javelinThrow) {
    const shaft = new THREE.CylinderGeometry(0.016, 0.012, 2.6, 8)
    shaft.rotateX(Math.PI / 2)
    const tip = new THREE.ConeGeometry(0.02, 0.26, 8)
    tip.rotateX(-Math.PI / 2)
    tip.translate(0, 0, -1.43)
    const grip = new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8)
    grip.rotateX(Math.PI / 2)
    grip.translate(0, 0, 0.1)
    const glow = new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(1.4), transparent: true })
    const dark = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true })
    javelinMaterials.push(glow, dark)
    disposables.push(shaft, tip, grip, glow, dark)
    javelin.add(new THREE.Mesh(shaft, glow), new THREE.Mesh(tip, glow), new THREE.Mesh(grip, dark))
    scene.add(javelin)
  }

  // ---- The circle throws: circle, cage, and what you throw
  const circleRig = circle ? createCircleRig(scene, layout, { s: LINE, centre, kind: style as 'discus' | 'shot' | 'hammer' }) : null
  if (circleRig) disposables.push(circleRig)

  // A neon trail behind what you threw, so you can follow it through the sky
  const TRAIL = 28
  const trailGeometry = new THREE.BufferGeometry()
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3))
  const trailShade = new Float32Array(TRAIL * 3)
  for (let i = 0; i < TRAIL; i++) trailShade.set(NEON.clone().multiplyScalar((i / (TRAIL - 1)) ** 1.5 * 1.3).toArray(), i * 3)
  trailGeometry.setAttribute('color', new THREE.BufferAttribute(trailShade, 3))
  const trailMaterial = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const trail = new THREE.Line(trailGeometry, trailMaterial)
  trail.frustumCulled = false
  trail.visible = false
  if (circle) scene.add(trail)
  disposables.push(trailGeometry, trailMaterial)

  // ---- The vault: box, uprights, bar, mat, and the pole (the high jump: no box, no pole)
  const vaultRig = barJump ? createVaultRig(scene, layout, vault ? { box: LINE, barS: BAR_S, centre } : { barS: BAR_S, centre: barD, high: true }) : null
  const matTop = vaultRig?.matTop ?? 0.8
  if (vaultRig) disposables.push(vaultRig)
  // Longer poles for higher bars
  const poleLength = THREE.MathUtils.clamp(fallback - 0.35, 4.2, 5.3)
  const pole = vault ? createPole(scene, poleLength) : null
  if (pole) disposables.push(pole)

  // ---- Markers after the landing: your mark and the line to beat
  const labelWidth = pitJump ? [2.2, 2.4] : barJump ? [1.7, 2.1] : shotPut ? [2.6, 3] : [4.2, 4.6]
  const yourLabel = { current: labelSprite(' ', NEON_CSS) }
  const rivalLabel = { current: labelSprite(' ', '#ffffff') }

  // ---- Triple jump: a neon footprint where the hop and the step land, and a word for each phase
  // beside the runway, lit up the moment you get there
  const phases: Array<{ at: number; s: () => number; word: ReturnType<typeof labelSprite>; glow: THREE.MeshBasicMaterial | null; foot: THREE.Mesh | null }> = []
  if (tripleJump) {
    const print = new THREE.CircleGeometry(0.34, 28)
    print.rotateX(-Math.PI / 2)
    disposables.push(print)
    const list: Array<[string, number, () => number, boolean]> = [
      ['HOP', hopEnd, () => LINE + outcome.mark * HOP, true],
      ['STEP', stepEnd, () => LINE + outcome.mark * (HOP + STEP), true],
      ['JUMP', land, () => PIT_START + 0.6, false],
    ]
    for (const [text, at, sOf, footprint] of list) {
      const word = labelSprite(text, NEON_CSS, 1.25)
      scene.add(word.sprite)
      disposables.push(word.material, word.texture)
      let glow: THREE.MeshBasicMaterial | null = null
      let foot: THREE.Mesh | null = null
      if (footprint) {
        glow = new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(1.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
        foot = new THREE.Mesh(print, glow)
        scene.add(foot)
        disposables.push(glow)
      }
      phases.push({ at, s: sOf, word, glow, foot })
    }
  }
  const wordScale = new THREE.Vector3(1.25, 1.25 * (160 / 512), 1)
  scene.add(yourLabel.current.sprite, rivalLabel.current.sprite)
  const rivalLineGeometry = new THREE.PlaneGeometry(pitJump ? PIT_HALF_WIDTH * 2 + 0.6 : 8, 0.08)
  rivalLineGeometry.rotateX(-Math.PI / 2)
  const rivalLineMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, opacity: 0, depthWrite: false })
  const rivalLine = new THREE.Mesh(rivalLineGeometry, rivalLineMaterial)
  scene.add(rivalLine)
  disposables.push(rivalLineGeometry, rivalLineMaterial)

  function relabel() {
    for (const holder of [yourLabel, rivalLabel]) {
      scene.remove(holder.current.sprite)
      holder.current.material.dispose()
      holder.current.texture.dispose()
    }
    const mine = outcome.foul ? (barJump ? 'BAR DOWN' : 'FOUL') : `${outcome.mark.toFixed(2)} m`
    yourLabel.current = labelSprite(mine, outcome.foul ? '#ff3b4f' : NEON_CSS, labelWidth[0])
    const rival = outcome.rival
    rivalLabel.current = labelSprite(rival ? `${rival.name.toUpperCase()} ${rival.mark.toFixed(2)}` : ' ', '#ffffff', labelWidth[1])
    scene.add(yourLabel.current.sprite, rivalLabel.current.sprite)
  }

  // ---- Sand spray (long jump), a burst of turf where a throw lands
  // (and sparks off the box as the pole sticks)
  const sandCount = pitJump || circle ? 600 : vault ? 260 : 0
  const sandVelocity = new Float32Array(sandCount * 3)
  const sandSeed = new Float32Array(sandCount)
  for (let i = 0; i < sandCount; i++) {
    const angle = (hash(i + 0.1) - 0.5) * Math.PI * 1.4
    const out = 1.0 + hash(i + 0.2) * 4.0
    sandVelocity.set([Math.sin(angle) * out, 1.8 + Math.pow(hash(i + 0.3), 1.5) * 5, -Math.cos(angle) * out * 0.9], i * 3)
    sandSeed[i] = hash(i + 0.4)
  }
  const sandGeometry = new THREE.BufferGeometry()
  sandGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sandCount * 3), 3))
  sandGeometry.setAttribute('aVelocity', new THREE.BufferAttribute(sandVelocity, 3))
  sandGeometry.setAttribute('aSeed', new THREE.BufferAttribute(sandSeed, 1))
  const sandUniforms = {
    uTime: { value: 0 },
    uLand: { value: vault ? cross - 0.02 : land },
    uOrigin: { value: new THREE.Vector3() },
    uScale: { value: 400 },
    uLight: { value: 0 },
    uColor: { value: vault ? new THREE.Vector3(0.95, 1.1, 0.15) : circle ? new THREE.Vector3(0.55, 1.0, 0.35) : new THREE.Vector3(0.8, 0.9, 0.62) },
    uSpread: { value: vault ? 0.3 : shotPut ? 0.35 : circle ? 0.45 : 1 },
  }
  const sandMaterial = new THREE.ShaderMaterial({
    uniforms: sandUniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity;
      attribute float aSeed;
      uniform float uTime;
      uniform float uLand;
      uniform vec3 uOrigin;
      uniform float uScale;
      uniform float uSpread;
      varying float vAlpha;
      void main() {
        float age = uTime - uLand - aSeed * 0.08;
        vec3 p = uOrigin + aVelocity * uSpread * max(age, 0.0) + vec3(0.0, -2.6, 0.0) * max(age, 0.0) * max(age, 0.0);
        p.y = max(p.y, 0.02);
        vAlpha = age > 0.0 ? exp(-age * 1.6) : 0.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = age > 0.0 ? clamp(uScale * (0.012 + aSeed * 0.018) / max(-mv.z, 0.01), 1.5, 3.5) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.2, d) * vAlpha;
        gl_FragColor = vec4(uColor * a * (0.4 + uLight) * 0.9, 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  const sand = new THREE.Points(sandGeometry, sandMaterial)
  sand.frustumCulled = false
  if (sandCount) scene.add(sand)
  disposables.push(sandGeometry, sandMaterial)

  // ---- Where you are along the approach, and after
  const runEnd = vault ? TAKE : circle ? BACK : LINE
  const span = runEnd - RUN_FROM

  /** High jump, the run-up: down the straight, then round the curve. Where you are, and which way you face. */
  const HJ_STRAIGHT = HJ_CURVE_S - RUN_FROM
  const HJ_RUN = HJ_STRAIGHT + HJ_R * HJ_TURN
  function approach(t: number) {
    const u = clamp01((t - gun) / (cross - gun))
    const along = HJ_RUN * (0.3 * u + 0.7 * u * u)
    if (along <= HJ_STRAIGHT) return { s: RUN_FROM + along, d: centre, heading: 0 }
    const a = (along - HJ_STRAIGHT) / HJ_R
    return { s: HJ_CURVE_S + HJ_R * Math.sin(a), d: centre - HJ_R * (1 - Math.cos(a)), heading: a }
  }
  /** High jump, the flight: on along the takeoff line, up over the bar, down onto the mat */
  function flopPath(t: number) {
    const top = vaultApexY()
    const u = progress(t, cross, land)
    const travel = HJ_FLIGHT * (u + 0.04 * easeOutCubic(progress(t, land, land + 0.4)))
    const s = HJ_TAKE_S + Math.cos(HJ_TURN) * travel
    const d = barD + HJ_OFF - Math.sin(HJ_TURN) * travel
    const bounce = t > land ? Math.exp(-(t - land) * 6) * Math.sin((t - land) * 18) * 0.1 : 0
    const y = u <= HJ_OVER ? lerp(1.55, top, easeOutCubic(u / HJ_OVER)) : lerp(top, matTop + 0.25, easeInQuad((u - HJ_OVER) / (1 - HJ_OVER))) + bounce
    return { s, y, d }
  }

  /** Pole vault after the plant (the high jump after the takeoff): up to the top, over the bar, down onto the mat */
  function vaultPath(t: number) {
    if (highJump) return flopPath(t)
    const top = vaultApexY()
    if (t <= apex) {
      const u = progress(t, cross, apex)
      return { s: lerp(TAKE, BAR_S - 0.2, 1 - (1 - u) * (1 - u)), y: lerp(1.55, top, easeInOutCubic(u)), d: centre }
    }
    if (t <= hang) {
      const u = progress(t, apex, hang)
      return { s: BAR_S - 0.2 + u * 0.2, y: top + Math.sin(u * Math.PI) * 0.05, d: centre }
    }
    const u = progress(t, hang, land)
    const bounce = t > land ? Math.exp(-(t - land) * 6) * Math.sin((t - land) * 18) * 0.12 : 0
    return { s: lerp(BAR_S, BAR_S + 1.9, u), y: lerp(top, matTop + 0.28, easeInQuad(u)) + bounce, d: centre + 0.5 * u }
  }
  // Eye height at the top: over the bar on the pole; the high jump's head just clears it, back arched
  const vaultApexY = () => outcome.mark + (outcome.foul ? -0.05 : highJump ? 0.22 : 0.55)

  function sAt(t: number) {
    if (t <= gun) return RUN_FROM
    if (circle) {
      if (t <= arrive) {
        // Walking in, slowing to a stop at the back of the circle
        const u = (t - gun) / (arrive - gun)
        return RUN_FROM + span * (0.3 * u + 0.7 * u * u * (3 - 2 * u))
      }
      if (t <= spinFrom) return BACK
      if (t <= cross) return BACK + ACROSS * ((t - spinFrom) / (cross - spinFrom)) ** 2
      return BACK + ACROSS + 0.2 * easeOutCubic(progress(t, cross, cross + 0.5))
    }
    if (highJump && t <= cross) return approach(t).s
    if (t <= cross) {
      const u = (t - gun) / (cross - gun)
      return RUN_FROM + span * (0.3 * u + 0.7 * u * u)
    }
    if (tripleJump && t <= land) {
      const m = outcome.mark
      if (t <= hopEnd) return LINE + m * HOP * ((t - cross) / (hopEnd - cross))
      if (t <= stepEnd) return LINE + m * HOP + m * STEP * ((t - hopEnd) / (stepEnd - hopEnd))
      return LINE + m * (HOP + STEP) + m * (1 - HOP - STEP) * ((t - stepEnd) / (land - stepEnd))
    }
    if (pitJump) {
      if (t <= land) return LINE + outcome.mark * ((t - cross) / flight)
      return LINE + outcome.mark + 0.3 * easeOutCubic(progress(t, land, land + 0.45))
    }
    if (barJump) return vaultPath(t).s
    // Two braking strides into the arc
    return LINE + OVERSHOOT * 0.25 * easeOutCubic(progress(t, cross, cross + 0.5))
  }

  /** Discus: which way you face. 0 is down the field; it grows as you turn left (counter-clockwise). */
  const SPIN_FROM = Math.PI - 0.7
  const SPIN_TO = 4 * Math.PI
  function spinYaw(t: number) {
    if (t <= arrive) return 0
    if (t <= turnEnd) return Math.PI * easeInOutCubic(progress(t, arrive, turnEnd))
    if (t <= spinFrom) {
      // The wind-up: a swing out and back, ending wound up
      const u = progress(t, turnEnd, spinFrom)
      return Math.PI - 0.7 * easeInOutCubic(u) + 0.35 * Math.sin(u * Math.PI * 2) * (1 - u)
    }
    // A turn and a bit, steady after the first push (the story stops slow it), to face the back again
    if (t <= lastTurn) return SPIN_FROM + (3 * Math.PI - SPIN_FROM) * Math.pow((t - spinFrom) / (lastTurn - spinFrom), 1.2)
    // The last half turn in slow motion: the field comes round, and that's the release
    if (t <= cross) return 3 * Math.PI + Math.PI * ((t - lastTurn) / (cross - lastTurn))
    return SPIN_TO + 0.5 * easeOutCubic(progress(t, cross, cross + 0.5))
  }
  /** 0..1: how fast you're spinning */
  function spinSpeed(t: number) {
    if (t < spinFrom || t > cross + 0.3) return 0
    const u = clamp01((t - spinFrom) / (cross - spinFrom))
    return t > cross ? 1 - progress(t, cross, cross + 0.3) : Math.pow(u, 0.7)
  }

  function speedAt(t: number) {
    if (circle) {
      if (t > gun && t < arrive) return 0.22 * Math.sin(Math.PI * progress(t, gun, arrive))
      return spinSpeed(t)
    }
    // The triple jump keeps its speed through the hop and the step
    if (tripleJump && t > cross && t < stepEnd + 0.3) return 0.55
    if (t <= gun || t >= cross) return t > cross && t < cross + 0.4 ? 0.4 : 0
    const u = (t - gun) / (cross - gun)
    return clamp01((0.3 + 1.4 * u) / 1.7)
  }
  /**
   * Discus story stops: the first on the walk in (you step through it into the circle), the second in
   * the wind-up pose, then the rest spread through the spin, each standing inside the cage wherever
   * you're facing at that moment. The last leaves time to see the prompt before the field comes round.
   */
  function stations(count: number): Station[] {
    const list: Station[] = []
    const facing = (time: number, distance: number) => {
      const yaw = spinYaw(time)
      const here = layout.at(sAt(time), centre)
      return { time, yaw, distance, x: here.x - Math.sin(yaw) * distance, y: 1.55 + distance * 0.06, z: here.z - Math.cos(yaw) * distance }
    }
    const spinCount = Math.max(0, count - 2)
    const spinTimes = Array.from({ length: spinCount }, (_, k) => spinFrom + ((lastTurn - spinFrom) * (k + 1)) / (spinCount + 0.6))
    const times = [gun + 1.0, spinFrom - 0.03, ...spinTimes].slice(0, count)
    times.forEach((time, i) => {
      const at = progressAt(time)
      if (i === 0) {
        const gateS = Math.min(sAt(time) + 3, BACK - 0.25)
        const p = layout.at(gateS, centre)
        const distance = gateS - sAt(time)
        // Shattered as soon as you walk on: up close it would fill the view
        list.push({ time, passTime: time + 0.15, at, x: p.x, y: 1.55 + distance * 0.06, z: p.z, yaw: 0, distance })
        return
      }
      const stop = facing(time, 2.0)
      // Gone once you've turned well away from it (or the next one lights up)
      let passTime = time
      while (passTime < cross && Math.abs(spinYaw(passTime) - stop.yaw) < 0.85) passTime += 0.01
      const next = times[i + 1]
      if (next !== undefined) passTime = Math.min(passTime, next - 0.05)
      list.push({ ...stop, passTime, at })
    })
    return list
  }
  /** Discus progress bar: through the walk and the spin, up to the release */
  function progressAt(t: number) {
    return clamp01((t - gun) / (lastTurn - gun))
  }

  function timeAtS(target: number) {
    let lo = gun
    let hi = cross
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (sAt(mid) < target) lo = mid
      else hi = mid
    }
    return hi
  }

  // ---- Throws: where it lands, and where it is along its flight
  const releasePoint = new THREE.Vector3()
  /** The discus flies straight down the sector, or (a foul) out to the left of it */
  const discusAngle = () => (outcome.foul ? 0.42 : -0.03)
  function landingPoint(target: THREE.Vector3) {
    if (circleRig) return target.copy(circleRig.around(discusAngle(), outcome.mark))
    const to = layout.at(LINE + outcome.mark, centre)
    return target.set(to.x, 0, to.z)
  }
  const throwFrom = () => layout.at(LINE - 0.3, centre)
  const landing = new THREE.Vector3()
  function flightAt(u: number, target: THREE.Vector3) {
    const from = throwFrom()
    landingPoint(landing)
    // The shot and the hammer go up steeper than the discus (the javelin: steeper still)
    const peak = discusThrow
      ? Math.max(4, outcome.mark * 0.17)
      : shotPut
        ? Math.max(2.5, outcome.mark * 0.26)
        : hammerThrow
          ? Math.max(6, outcome.mark * 0.22)
          : Math.max(6, outcome.mark * 0.24)
    target.set(
      lerp(releasePoint.x || from.x, landing.x, u),
      lerp(releasePoint.y || 1.9, circle ? 0.05 : 0.2, u) + 4 * peak * u * (1 - u),
      lerp(releasePoint.z || from.z, landing.z, u),
    )
    return target
  }
  const flightStart = circle ? cross + 0.03 : cross + 0.15

  const forward = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const lookBack = layout.at(LINE - 30, centre)
  const euler = new THREE.Euler(0, 0, 0, 'YXZ')
  const quaternion = new THREE.Quaternion()
  const settleQuaternion = new THREE.Quaternion()
  const lookMatrix = new THREE.Matrix4()
  const barTarget = new THREE.Vector3()

  // Pole vault scratch
  const boxPoint = (() => {
    const p = layout.at(LINE - 0.12, centre)
    return new THREE.Vector3(p.x, 0.03, p.z)
  })()
  // The sparks fly from the box even if the outcome comes late
  if (vault) sandUniforms.uOrigin.value.set(boxPoint.x, 0.05, boxPoint.z)
  const poleTip = new THREE.Vector3()
  const poleTop = new THREE.Vector3()
  const poleBow = new THREE.Vector3()
  const hands = new THREE.Vector3()
  const planted = new THREE.Vector3()
  const releaseTop = new THREE.Vector3()
  let releaseSet = false

  function update(t: number): FrameFx {
    stadium.setTime(t)
    sandUniforms.uTime.value = t
    const flood = stadium.floodlights(t, T.flood, 1 - 0.3 * fadeWindow(t, T.set, gun + 0.02, 0.5, 0.02), 0.26)
    sandUniforms.uLight.value = flood
    stadium.lines(t, T.lanes, 0.7)

    const moment = t > cross ? Math.exp(-(t - cross) * 5) * 2 : 0
    const landed = t > land ? Math.exp(-(t - land) * 2) * 2 : 0
    if (pitJump) {
      stadium.ground.uBoardLevel.value = ignite(t, T.lanes + 0.75, 5) * (1 + moment)
      stadium.ground.uPitLevel.value = ignite(t, T.lanes + 0.9, 6)
      stadium.ground.uMarkFront.value = t < T.lanes + 1.05 ? 0 : Math.min(PIT_END - LINE - 1, Math.floor((t - T.lanes - 1.05) / 0.07) + 1)
      stadium.ground.uLand.value.set(LINE + outcome.mark, centre, t - land, 0)
    } else if (javelinThrow || circle) {
      if (javelinThrow) stadium.ground.uFinishLine.value = ignite(t, T.lanes + 0.75, 42) * (0.8 + moment)
      sectorMaterial.color.copy(NEON).multiplyScalar(0.55 * ignite(t, T.lanes + 0.95, 9) * (1 + landed * 0.3))
    }
    const lit = 0.25 + 0.85 * flood
    circleRig?.setLight(lit)
    if (vaultRig) {
      vaultRig.setHeight(outcome.mark)
      vaultRig.update(lit, ignite(t, T.lanes + 0.75, 5) * (1 + moment), outcome.foul && t > apex + 0.1 ? t - apex - 0.1 : -1)
    }
    stadium.labels.forEach((level, i) => {
      const metres = markLabels[i]!
      const reached = Math.floor(outcome.mark / markUnit) * markUnit === metres && t > land ? landed : 0
      level.value = ignite(t, T.lanes + 1.25 + i * 0.08, i + 3, 0.18) * (1 + reached)
    })
    stadium.ground.uPulse.value = progress(t, land + 1, land + 2)

    // ---- Camera
    let s = sAt(t)
    let y = 1.55
    let lookAhead = 40
    let lookY = 0.8
    let yaw = 0
    const speed = speedAt(t)
    let d = centre
    let roll = 0
    let hjFocus = 0
    let impact = 0
    let direct = false

    if (t < gun) {
      s = lerp(RUN_FROM - 6, RUN_FROM, easeOutCubic(progress(t, 0, gun)))
      y = lerp(2.6, 1.6, easeInOutCubic(progress(t, T.marks - 0.4, T.marks + 0.6)))
      lookY = y * 0.6
    } else if (circle && t <= arrive) {
      // Walking in: a gentle sway, eyes on the cage
      y = 1.62 + Math.sin((t - gun) * 9) * 0.025
      lookAhead = 30
      lookY = 1.6
    } else if (!circle && t <= cross) {
      const penultimate = Math.exp(-(((t - (cross - 0.16)) / 0.07) ** 2))
      y = 1.55 - penultimate * (pitJump || highJump ? 0.15 : 0.08) + Math.abs(Math.sin((t - gun) * 14)) * speed * 0.05
      lookAhead = 30
      lookY = pitJump ? 0.6 : vault ? 1.5 : 1.2
      if (highJump) {
        // Down the straight, then round the curve, leaning into it, the bar swinging round in front
        // of you; eyes drawn to the bar as it comes
        const run = approach(t)
        d = run.d
        yaw = run.heading
        roll = 0.2 * Math.sin(Math.min(1, run.heading / HJ_TURN) * Math.PI * 0.75)
        lookAhead = 20
        lookY = lerp(1.3, outcome.mark * 0.85, progress(t, cross - 1.2, cross - 0.2))
        hjFocus = progress(t, cross - 1.4, cross - 0.5) * 0.55
      }
      if (vault) {
        // Eyes down to the box as the pole comes down into it
        const dip = easeInOutCubic(progress(t, cross - 0.34, cross - 0.08))
        lookAhead = lerp(30, 8, dip)
        lookY = lerp(1.5, 0.2, dip)
      }
    } else if (tripleJump && t < stepEnd) {
      // The hop and the step: two bounding arcs, eyes on the runway ahead, a jolt at each landing
      const hop = t < hopEnd
      const u = hop ? (t - cross) / (hopEnd - cross) : (t - hopEnd) / (stepEnd - hopEnd)
      y = 1.35 + 4 * (hop ? 0.95 : 0.7) * u * (1 - u)
      lookAhead = 18
      // Eyes up at the top of each bound, down to the runway as you come in to land on it
      lookY = hop
        ? keyed(u, [
            [0, 0.6],
            [0.45, 0.8],
            [1, -0.2],
          ])
        : keyed(u, [
            [0, -0.2],
            [0.45, 0.7],
            [1, 0],
          ])
      impact = hop ? 0 : Math.exp(-(t - hopEnd) * 9)
    } else if (pitJump) {
      if (t < land) {
        const u = (t - jumpFrom) / (land - jumpFrom)
        y = lerp(tripleJump ? 1.35 : 1.3, 0.5, u) + 4 * 1.1 * u * (1 - u)
        lookAhead = lerp(tripleJump ? 18 : 30, 6, easeInOutCubic(u))
        lookY = lerp(1.9, -0.6, easeInOutCubic(u))
        if (tripleJump) {
          // Off the step: eyes come up from the runway to the pit, then down into the sand
          impact = Math.exp(-(t - stepEnd) * 9)
          lookY = keyed(u, [
            [0, 0],
            [0.3, 1.1],
            [1, -0.6],
          ])
        }
      } else {
        impact = Math.exp(-(t - land) * 8)
        const rise = easeInOutCubic(progress(t, land + 0.55, land + 1.8))
        y = 0.5 - impact * 0.12 + rise * 2.7
        lookAhead = lerp(6, 40, rise)
        lookY = lerp(-0.6, 1.0, rise)
        yaw = Math.PI * easeInOutCubic(progress(t, land + 0.6, land + 1.8))
      }
    } else {
      direct = true
    }

    if (!direct) {
      const shake = speed * 0.04 + impact * 0.15
      d += (Math.sin(t * 37.1) + Math.sin(t * 23.3)) * 0.5 * shake
      y += (Math.sin(t * 41.7) + Math.sin(t * 19.9)) * 0.5 * shake
      const idle = Math.max(0, t - T.settled + 0.6)
      y += Math.sin(idle * 0.7) * 0.05 * clamp01(idle)
      aimCamera(camera, layout, {
        s,
        d,
        y,
        lookAhead,
        lookY,
        yaw,
        roll,
        focus:
          pitJump && t > land
            ? { x: lookBack.x, y: 1, z: lookBack.z, weight: progress(t, land + 0.6, land + 1.8) ** 2 }
            : hjFocus > 0 && vaultRig
              ? { x: vaultRig.barPoint.x, y: outcome.mark * 0.9, z: vaultRig.barPoint.z, weight: hjFocus }
              : undefined,
        fov: baseFov + speed * 14,
      })
    } else if (circle && t < flightStart) {
      // In the circle: turn to face the back, wind up, then spin, leaning into it
      const here = layout.at(sAt(t), centre)
      const spin = spinSpeed(t)
      camera.position.set(here.x, 1.6 - spin * 0.12, here.z)
      euler.set(-0.06 - spin * 0.05, spinYaw(t), -spin * 0.1)
      camera.quaternion.setFromEuler(euler)
      camera.fov = baseFov + spin * 10
      camera.updateProjectionMatrix()
    } else if (barJump) {
      vaultCamera(t)
    } else {
      throwCamera(t)
    }
    stadium.sky.position.copy(camera.position)
    camera.getWorldDirection(forward)
    stadium.hazeToward(forward.x, forward.z)
    stadium.streaks(t < cross ? speed : speed * 0.4)

    // ---- Triple jump: the footprints and the words
    for (const phase of phases) {
      const along = phase.s()
      const at = layout.at(along, centre)
      phase.foot?.position.set(at.x, 0.035, at.z)
      const side = layout.at(along, centre + 1.05)
      const hit = t > phase.at ? Math.exp(-(t - phase.at) * 5) : 0
      phase.word.sprite.position.set(side.x, 0.85 + hit * 0.25, side.z)
      phase.word.sprite.scale.copy(wordScale).multiplyScalar(1 + hit * 0.35)
      phase.word.material.opacity = progress(t, cross - 0.6, cross - 0.15) * (1 - progress(t, phase.at + 0.1, phase.at + 0.45))
      if (phase.glow) phase.glow.opacity = t < phase.at ? 0 : 0.3 + hit * 0.9
    }

    // ---- What's in your hands
    if (javelinThrow) updateJavelin(t)
    if (circleRig) updateImplement(t)
    if (pole) updatePole(t)

    // ---- The marks after landing
    const show = progress(t, land + 0.3, land + 0.8)
    const showRival = rivalShown ? show : 0
    if (barJump && vaultRig) {
      const bar = vaultRig.barPoint
      yourLabel.current.sprite.position.set(bar.x - 1.05, outcome.mark + 0.4, bar.z)
      yourLabel.current.material.opacity = show
      const rival = outcome.rival
      vaultRig.setGhost(rival ? rival.mark : null, showRival)
      if (rival) {
        rivalLabel.current.sprite.position.set(bar.x + 1.05, rival.mark + (rival.mark > outcome.mark || outcome.foul ? 0.4 : -0.4), bar.z)
        rivalLabel.current.material.opacity = showRival
      } else rivalLabel.current.material.opacity = 0
      rivalLineMaterial.opacity = 0
    } else {
      const where = pitJump ? layout.at(LINE + (outcome.foul ? 0 : outcome.mark), centre) : landingPoint(tmp2)
      yourLabel.current.sprite.position.set(where.x + (pitJump ? 0.9 : 2.6), pitJump ? 1.25 : 2.6, where.z)
      yourLabel.current.material.opacity = show
      const rival = outcome.rival
      if (rival) {
        const line = layout.at(LINE + rival.mark, centre)
        rivalLine.position.set(line.x, 0.03, line.z)
        rivalLineMaterial.opacity = showRival * 0.9
        rivalLabel.current.sprite.position.set(line.x - (pitJump ? 0.9 : 2.8), pitJump ? 0.85 : 1.4, line.z)
        rivalLabel.current.material.opacity = showRival
      } else {
        rivalLineMaterial.opacity = 0
        rivalLabel.current.material.opacity = 0
      }
    }

    const momentFlash = t > cross ? Math.exp(-(t - cross) * 8) : 0
    const landFlash = t > land ? Math.exp(-(t - land) * 7) : 0
    const spin = circle ? spinSpeed(t) : 0
    return {
      flash: momentFlash * 0.18 + landFlash * (barJump ? 0.18 : 0.3),
      zoomBlur: speed * 0.06,
      aberration: speed * 0.005 + impact * 0.006 + spin * 0.004,
      bloom: 0.6 + momentFlash * 0.6 + landFlash * 0.6,
    }
  }

  /** Throws: from where you threw, chase it through the sky, then look down on where it landed */
  function throwCamera(t: number) {
    const from = layout.at(sAt(t), centre)
    const u = progress(t, flightStart, land)
    flightAt(u, tmp)
    const end = flightAt(1, new THREE.Vector3())
    const chase = easeInOutCubic(progress(t, cross + 0.05, cross + 0.45))
    const settle = easeInOutCubic(progress(t, land - 0.1, land + 1.0))
    // Riding just behind and beside it, matching its flight
    const next = flightAt(Math.min(1, u + 0.02), new THREE.Vector3())
    const heading = next.clone().sub(tmp)
    if (heading.lengthSq() < 1e-6) heading.set(0, 0, -1)
    heading.normalize()
    const close = shotPut ? 2.2 : circle ? 2.6 : 3.2
    const chasePos = tmp.clone().addScaledVector(heading, -close).add(new THREE.Vector3(circle ? 0.7 : 0.9, circle ? 0.6 : 0.7, 0))
    // Settle back far enough to see it, your mark and the line to beat together (the shot's are close)
    const restPos = end.clone().add(shotPut ? new THREE.Vector3(2.5, 4.2, 9) : new THREE.Vector3(4, 6.5, 15))
    const standPos = new THREE.Vector3(from.x, circle ? 1.6 : 1.55, from.z)
    camera.position.copy(standPos).lerp(chasePos, chase).lerp(restPos, settle)
    const idle = Math.max(0, t - T.settled + 0.6)
    camera.position.x += Math.sin(idle * 0.45) * 0.4 * clamp01(idle)
    if (circle) {
      // Out of the spin you face down the field; the eyes follow the throw from there
      const far = layout.at(LINE + (shotPut ? 15 : 40), centre)
      ahead.set(far.x, 2, far.z).lerp(tmp, chase).lerp(end, settle)
    } else ahead.copy(tmp).lerp(end, settle)
    camera.up.set(0, 1, 0)
    camera.lookAt(ahead)
    camera.fov = baseFov + 8 * (1 - settle)
    camera.updateProjectionMatrix()
  }

  /**
   * Pole vault after the plant: first person up the pole (looking up as it bends), over the bar
   * (looking down on it, the mat beyond), then back onto the mat (looking up at the bar), then up
   * and round to see the bar, your height and your rival's.
   */
  function vaultCamera(t: number) {
    const path = vaultPath(t)
    const here = layout.at(path.s, path.d)
    // Up the pole looking up, over the bar looking down on it, onto your back looking up at it.
    // The high jump's flop: head back to the sky as you go up, over upside down (the runway behind
    // you, the bar under you), then onto your back looking up at the bar.
    // (Past PI/2 the view tips over backwards: PI looks back along the runway upside down, beyond
    // that down at the bar under you.)
    // The flop: off the ground you turn your back to the bar (facing back up the apron), then lie back
    // over it: the sky, then upside down the mat beyond and the far stands; the chin tucks and you
    // drop onto your shoulders, looking up past your knees at the bar.
    const pitch = highJump
      ? keyed(t, [
          [cross, 0.12],
          [cross + 0.2, 0.55],
          [apex, 2.0],
          [hang, 2.9],
          [land - 0.18, 2.2],
          [land, 1.05],
        ])
      : keyed(t, [
          // From looking down at the box (as the run-up camera ends), up the pole
          [cross, -0.16],
          [cross + 0.42, 0.8],
          [apex, -1.0],
          [hang, -1.15],
          [land, 2.0],
        ])
    // The high jump: the turn off the curve, on round until your back is to the bar
    const turn = highJump ? lerp(HJ_TURN, Math.PI, easeInOutCubic(progress(t, cross, apex))) : 0
    const lean = highJump ? 0.2 * (1 - progress(t, cross, cross + 0.3)) : 0
    const impact = t > land ? Math.exp(-(t - land) * 7) : 0
    // The jolt as the pole sticks in the box (or the plant of the takeoff foot)
    const jolt = t > cross ? Math.exp(-(t - cross) * 12) : 0
    camera.position.set(here.x, path.y - jolt * 0.05, here.z)
    euler.set(pitch + Math.sin(t * 53) * jolt * 0.03, turn, Math.sin(t * 31) * impact * 0.05 + Math.sin(t * 47) * jolt * 0.04 + lean)
    quaternion.setFromEuler(euler)
    // Then up off the mat and back down the runway, to look at the bar from where you took off
    // (the logo on the mat reads the right way from there)
    const settle = easeInOutCubic(progress(t, land + 0.25, land + 1.45))
    if (settle > 0 && vaultRig) {
      const bar = vaultRig.barPoint
      const restSpot = layout.at(highJump ? BAR_S - 5.5 : LINE - 6.8, barD + 0.9)
      const restY = outcome.mark * 0.55 + 1.1
      const idle = Math.max(0, t - T.settled + 0.6)
      tmp.set(restSpot.x + Math.sin(idle * 0.45) * 0.3 * clamp01(idle), restY, restSpot.z)
      camera.position.lerp(tmp, settle)
      barTarget.set(bar.x, outcome.mark * 0.74, bar.z)
      settleQuaternion.setFromRotationMatrix(lookMatrix.lookAt(tmp, barTarget, camera.up.set(0, 1, 0)))
      quaternion.slerp(settleQuaternion, settle)
    }
    camera.quaternion.copy(quaternion)
    camera.fov = baseFov + 6 * (1 - settle) * progress(t, cross, cross + 0.3)
    camera.updateProjectionMatrix()
  }

  function updateJavelin(t: number) {
    if (t <= cross) {
      camera.updateMatrixWorld()
      // Carried over the shoulder, point first, drawn back in the last strides
      const draw = easeInOutCubic(progress(t, cross - 0.5, cross))
      // While a gate is read, it drops low and out of the way
      javelin.position.copy(camera.localToWorld(tmp.set(0.32 + reading * 0.25, -0.08 + draw * 0.06 - reading * 0.45, -0.9 + draw * 0.5)))
      javelin.quaternion.copy(camera.quaternion)
      javelin.rotateX(0.32 + draw * 0.12)
      javelin.rotateY(-0.08)
      releasePoint.copy(javelin.position)
      for (const material of javelinMaterials) material.opacity = 1 - reading * 0.8
    } else {
      for (const material of javelinMaterials) material.opacity = 1
      const u = progress(t, cross + 0.15, land)
      flightAt(u, javelin.position)
      const next = flightAt(Math.min(1, u + 0.01), new THREE.Vector3())
      if (u < 1) javelin.lookAt(next)
      javelin.rotateY(Math.PI)
      if (u >= 1) {
        // Stuck in the turf, tail up
        const to = layout.at(LINE + outcome.mark, centre)
        javelin.position.set(to.x, 0.9, to.z + 0.8)
        javelin.rotation.set(-0.75, 0, 0)
      }
    }
  }

  /** The hammer's grip: your hands, out in front at waist height */
  const grip = new THREE.Vector3()
  const ballDir = new THREE.Vector3()

  /** What you throw: in your hand through the walk and the spin, then through the sky */
  function updateImplement(t: number) {
    if (!circleRig) return
    const thing = circleRig.implement
    if (t < flightStart) {
      camera.updateMatrixWorld()
      let pose: THREE.Vector3
      if (shotPut) {
        // Tucked at your neck, just in view at the bottom right; pushed out and up at the release
        pose = tmp.set(0.2 + reading * 0.2, -0.3 - reading * 0.4, -0.42)
        const push = easeInOutCubic(progress(t, cross - 0.16, cross))
        pose.lerp(tmp2.set(0.16, 0.04, -0.95), push)
      } else if (hammerThrow) {
        // Before the spin: the winds, the ball circling round your head, low in front, high behind.
        // Through the spin it rides out in front of you, low on one side of each turn, high on the other.
        const yawNow = spinYaw(t)
        if (t < spinFrom) {
          const w = t > arrive ? (t - arrive) * 6.2 : 0
          const swing = t > arrive ? easeInOutCubic(progress(t, arrive, arrive + 0.6)) : 0
          pose = tmp.set(Math.sin(w) * 1.3 * swing + 0.15, lerp(-0.75, -0.05 - 0.95 * Math.cos(w), swing), lerp(-0.7, -Math.cos(w) * 1.3, swing) - 0.25)
        } else {
          pose = tmp.set(0.1 * Math.sin(yawNow * 2), -0.6 + 0.45 * Math.sin(yawNow), -1.55)
        }
        pose.x += reading * 0.3
        pose.y -= reading * 0.5
        grip.copy(camera.localToWorld(tmp2.set(0.02, -0.42 - reading * 0.3, -0.45)))
      } else {
        // The discus: low in your right hand on the walk; out at arm's length behind you through the
        // spin, sweeping round into view at the release
        const hold = tmp.set(0.3 + reading * 0.2, -0.36 - reading * 0.45, -0.78)
        const behind = tmp2.set(0.95, -0.12, 0.4)
        pose = hold
        if (t > arrive) {
          const wind = easeInOutCubic(progress(t, arrive + 0.2, spinFrom - 0.25))
          pose = hold.clone().lerp(behind, wind)
          const sweep = easeInOutCubic(progress(t, cross - 0.16, cross))
          pose.lerp(new THREE.Vector3(0.28, 0.02, -0.95), sweep)
        }
      }
      thing.position.copy(camera.localToWorld(pose.clone()))
      thing.quaternion.copy(camera.quaternion)
      thing.rotateX(1.15)
      thing.rotateZ(0.35)
      releasePoint.copy(thing.position)
      if (hammerThrow) circleRig.setWire(grip, thing.position)
      circleRig.setImplementOpacity(1 - reading * 0.8)
      return
    }
    circleRig.setImplementOpacity(1)
    const u = progress(t, flightStart, land)
    // The trail: the last stretch of the flight, fading out after the landing
    trail.visible = t < land + 0.6
    const positions = trailGeometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < TRAIL; i++) {
      flightAt(Math.max(0, Math.min(1, u) - 0.12 * (1 - i / (TRAIL - 1))), tmp)
      positions.setXYZ(i, tmp.x, tmp.y, tmp.z)
    }
    positions.needsUpdate = true
    trailMaterial.opacity = 1 - progress(t, land, land + 0.6)
    if (u < 1) {
      flightAt(u, thing.position)
      const next = flightAt(Math.min(1, u + 0.01), tmp)
      const heading = Math.atan2(-(next.x - thing.position.x), -(next.z - thing.position.z))
      // Flat and spinning, nose up a little, wobbling as it slows (the balls just tumble)
      thing.rotation.set(0.32 - u * 0.2, heading, Math.sin(t * 7) * 0.05, 'YXZ')
      if (hammerThrow) {
        // The wire trails behind the ball
        ballDir.subVectors(next, thing.position).normalize()
        circleRig.setWire(tmp2.copy(thing.position).addScaledVector(ballDir, -1.2), thing.position)
      }
    } else {
      // The discus skids on along the turf; the shot thuds in and stays; the hammer digs in, wire flat
      landingPoint(landing)
      const skid = easeOutCubic(progress(t, land, land + 0.55)) * (discusThrow ? 1.6 : hammerThrow ? 0.4 : 0.1)
      const dir = tmp.copy(landing).sub(releasePoint).setY(0).normalize()
      thing.position.copy(landing).addScaledVector(dir, skid).setY(discusThrow ? 0.03 : 0.04)
      thing.rotation.set(0, 0, discusThrow ? 0.1 * (1 - skid / 1.6) + 0.06 : 0)
      if (hammerThrow) circleRig.setWire(tmp2.copy(thing.position).addScaledVector(dir, -1.2).setY(0.03), thing.position)
    }
  }

  function updatePole(t: number) {
    if (!pole) return
    camera.updateMatrixWorld()
    const fwd = tmp.set(0, 0, -1)
    if (t <= cross) {
      // Carried high, point up, all the way down the runway; lowered over the last strides (as the
      // slow motion starts), then the tip drops into the box and sticks
      const lower = easeInOutCubic(progress(t, cross - 0.42, cross - 0.12))
      const angle = lerp(0.68, 0.1, lower)
      const back = new THREE.Vector3(0.34, -0.36, -0.2)
      const dir = new THREE.Vector3(-0.09, Math.sin(angle), -Math.cos(angle)).normalize()
      const bottom = camera.localToWorld(back.clone().addScaledVector(dir, -0.25))
      const tip = camera.localToWorld(back.clone().addScaledVector(dir, poleLength - 0.25))
      // The plant: the tip drops into the box, then (once it's stuck) the hands go up over your head
      // and the pole starts to bend
      const plant = easeInQuad(progress(t, cross - 0.17, cross - 0.02))
      const raise = easeInOutCubic(progress(t, cross - 0.06, cross))
      hands.copy(camera.position).add(new THREE.Vector3(0.3, 0.45, 0)).addScaledVector(fwd, 0.3)
      poleTip.copy(tip).lerp(boxPoint, plant)
      poleTop.copy(bottom).lerp(hands, raise)
      poleBow.set(0, 1, 0)
      const length = poleTip.distanceTo(poleTop)
      const bend = raise * Math.sqrt(Math.max(0, poleLength * poleLength - length * length)) * 0.3
      // While a card is read it stays where it is (still held high), just dimmed behind the text
      pole.set(poleTip, poleTop, bend, poleBow, 1 - reading * 0.7)
      releaseSet = false
      return
    }
    poleTip.copy(boxPoint)
    if (t <= release) {
      // Hands above your head; the pole bends to keep its length, bowing forward and up
      hands.copy(camera.position).add(new THREE.Vector3(0.28, 0.4, 0)).addScaledVector(fwd, 0.3)
      const reach = hands.distanceTo(poleTip)
      planted.subVectors(hands, poleTip).normalize()
      if (reach > poleLength) poleTop.copy(poleTip).addScaledVector(planted, poleLength)
      else poleTop.copy(hands)
      const bend = Math.sqrt(Math.max(0, poleLength * poleLength - Math.min(reach, poleLength) ** 2)) * 0.42
      // Perpendicular to the pole, in the vertical plane along the runway, on the side away from you
      poleBow.set(0, planted.z, -planted.y).normalize()
      if (poleBow.z > 0) poleBow.negate()
      pole.set(poleTip, poleTop, bend, poleBow)
      releaseTop.copy(poleTop)
      releaseSet = true
      return
    }
    // Let go: it swings back and falls onto the runway behind you
    if (!releaseSet) releaseTop.copy(poleTip).add(new THREE.Vector3(0, poleLength, 0))
    const start = Math.atan2(releaseTop.y - poleTip.y, -(releaseTop.z - poleTip.z))
    const angle = lerp(start, Math.PI, easeInQuad(progress(t, release, release + 1.0)))
    poleTop.set(poleTip.x, poleTip.y + Math.sin(angle) * poleLength, poleTip.z - Math.cos(angle) * poleLength)
    poleTop.y = Math.max(0.04, poleTop.y)
    poleBow.set(0, 1, 0)
    pole.set(poleTip, poleTop, 0, poleBow)
  }

  return {
    race: {
      layout,
      scene,
      timeline: T,
      // The vault's story gates end well before the box, so the plant gets the whole slow-motion window
      // The high jump's end on the straight, before the curve
      finishS: vault ? TAKE - 5 : highJump ? HJ_CURVE_S - 2 : runEnd,
      cameraD: centre,
      sAt,
      timeAtS,
      startS: RUN_FROM,
      stands,
      ...(circle ? { stations, progressAt } : {}),
    },
    scene,
    camera,
    duration: T.settled,
    titleAt: T.title,
    calls: [],
    update,
    setReading(level: number) {
      reading = level
    },
    hideRival() {
      rivalShown = false
    },
    setOutcome(next: FieldOutcome) {
      outcome = next
      const spot = vault ? boxPoint : pitJump ? layout.at(LINE + next.mark + 1.1, centre) : landingPoint(tmp)
      sandUniforms.uOrigin.value.set(spot.x, 0.05, spot.z)
      relabel()
    },
    resize(widthPx: number, heightPx: number) {
      camera.aspect = widthPx / heightPx
      baseFov = baseFovFor(widthPx, heightPx)
      const scale = pointScaleFor(heightPx)
      stadium.pointScale(scale)
      sandUniforms.uScale.value = scale
    },
    dispose() {
      stadium.dispose()
      for (const thing of disposables) thing.dispose()
      for (const holder of [yourLabel, rivalLabel]) {
        holder.current.material.dispose()
        holder.current.texture.dispose()
      }
    },
  }
}
