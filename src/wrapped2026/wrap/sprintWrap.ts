import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../intro/engine'
import { easeInOutCubic, fadeWindow, ignite, lerp, progress } from '../intro/math'
import { createRace, type HurdleMotion, type RaceHandle } from '../intro/scenes/race'
import type { DisciplineScene as BaseScene } from '../intro/engine'
import { LANE_W, NEON } from '../intro/stadium/stadium'
import { createCrowd } from './crowd'
import { createBoards, type Boards } from './boards'
import { partner } from './partner'
import { cornerBrackets, fitFont, NEON_CSS, setFont } from './draw'
import { sbText, type WrapStats } from './stats'
import { buildStory, chaptersFor, type Chapter, type ChapterKind, type Mood, type SeasonCurve } from './story'
import type { WrapEvent } from './events'
import { createFieldRun, type FieldOutcome } from './fieldRun'

/*
 * The interactive 100m wrap: the race from the intro, plus the season staged on the track.
 * Each stat is a holographic gate standing across the lanes; the player bursts through them
 * one tap at a time. The nemesis runs beside you as a hologram in lane 6.
 */

export interface Checkpoint {
  kind: ChapterKind
  chapter: Chapter
  /** Where the camera slows down to read the gate */
  s: number
  time: number
  /** Where the gate stands; passing it is the smash */
  gateS: number
  passTime: number
  /** 0..1 along the progress bar */
  at: number
}

const GATE_W = 6.4
const GATE_H = 4.8
/** Sideways from the camera: the nemesis one lane to the right, past you one lane to the left */
const GHOST_OFFSET = 1.5 * LANE_W
const PAST_COLOR = new THREE.Color(0.7, 0.82, 1.0)
/** The athlete's own lane in the start list */
const OWN_LANE = 4
/** Lanes for the start list, nearest first: the nemesis gets lane 6, where their ghost will run */
const FIELD_LANES = [6, 5, 3, 7, 2, 8, 1]

// ---- Gate artwork

/** Accent colours per mood: the lows are the only red in the whole wrap */
export const MOOD_ACCENT: Record<Mood, string> = {
  high: NEON_CSS,
  calm: NEON_CSS,
  low: '#ff3b4f',
  quiet: '#9fb4c8',
}

/** The season line: faster is higher, the best in neon, the worst in red */
function drawCurve(ctx: CanvasRenderingContext2D, curve: SeasonCurve, x: number, y: number, w: number, h: number) {
  const times = curve.points.map((p) => Date.parse(p.date))
  const values = curve.points.map((p) => p.value)
  const t0 = Math.min(...times)
  const t1 = Math.max(...times)
  const fast = Math.min(...values)
  const slow = Math.max(...values)
  const px = (i: number) => x + (t1 > t0 ? ((times[i]! - t0) / (t1 - t0)) * w : w / 2)
  // Better is always higher: the fastest time, or the longest mark
  const py = (i: number) => {
    if (slow <= fast) return y + h / 2
    const t = (values[i]! - fast) / (slow - fast)
    return y + (curve.higherIsBetter ? 1 - t : t) * h
  }

  // Faint guides
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 2
  for (const g of [0, 0.5, 1]) {
    ctx.beginPath()
    ctx.moveTo(x, y + g * h)
    ctx.lineTo(x + w, y + g * h)
    ctx.stroke()
  }
  // The line
  ctx.strokeStyle = NEON_CSS
  ctx.lineWidth = 9
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  curve.points.forEach((_, i) => (i ? ctx.lineTo(px(i), py(i)) : ctx.moveTo(px(i), py(i))))
  ctx.stroke()
  curve.points.forEach((_, i) => {
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(px(i), py(i), 9, 0, Math.PI * 2)
    ctx.fill()
  })
  // Best and worst, labelled
  const label = (i: number, color: string, above: boolean) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(px(i), py(i), 20, 0, Math.PI * 2)
    ctx.fill()
    // Near the edges the label hangs inwards, clear of the dot
    const edge = px(i) < x + 90 ? 1 : px(i) > x + w - 90 ? -1 : 0
    ctx.textAlign = edge > 0 ? 'left' : edge < 0 ? 'right' : 'center'
    setFont(ctx, 900, 58, 0)
    const lx = px(i) + edge * 30
    const ly = above ? py(i) - 38 : py(i) + 84
    // A dark outline, so the line passes behind the number instead of through it
    ctx.strokeStyle = 'rgb(2, 7, 3)'
    ctx.lineWidth = 14
    ctx.lineJoin = 'round'
    ctx.strokeText(curve.points[i]!.mark, lx, ly)
    ctx.fillText(curve.points[i]!.mark, lx, ly)
  }
  label(curve.worst, MOOD_ACCENT.low, false)
  label(curve.best, NEON_CSS, true)
  // Month marks
  ctx.textAlign = 'left'
  setFont(ctx, 700, 26, 4)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  const month = (i: number) => new Date(curve.points[i]!.date).toLocaleString('en', { month: 'short', timeZone: 'UTC' }).toUpperCase()
  // Only where a time label isn't already hanging
  const last = curve.points.length - 1
  // The worst mark's label hangs below the line, where the month labels sit: keep clear of it
  const worstX = px(curve.worst)
  if (curve.best !== 0 && worstX > x + 170) ctx.fillText(month(0), x, y + h + 74)
  ctx.textAlign = 'right'
  if (curve.best !== last && worstX < x + w - 170) ctx.fillText(month(last), x + w, y + h + 74)
  ctx.textAlign = 'center'
}

/** One chapter as a gate: when and where, one big thing, one line. Readable in a glance. */
function drawGate(chapter: Chapter, index: number, total: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 768
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  const centre = W / 2
  const accent = MOOD_ACCENT[chapter.mood]

  // A solid dark panel: it has to stand out from the green-lit stadium behind it
  const inset = 14
  ctx.fillStyle = chapter.mood === 'low' ? 'rgb(10, 3, 4)' : chapter.mood === 'quiet' ? 'rgb(4, 6, 9)' : 'rgb(2, 7, 3)'
  ctx.beginPath()
  ctx.roundRect(inset, inset, W - inset * 2, canvas.height - inset * 2, 28)
  ctx.fill()
  ctx.strokeStyle = accent
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.strokeStyle = accent
  cornerBrackets(ctx, inset, inset, W - inset * 2, canvas.height - inset * 2, chapter.mood === 'high' ? 130 : 80, chapter.mood === 'high' ? 16 : 12)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = accent
  fitFont(ctx, chapter.eyebrow, 800, 50, W - 140, 26, 8)
  ctx.fillText(chapter.eyebrow, centre, 128)

  if (chapter.curve) {
    drawCurve(ctx, chapter.curve, 130, 240, W - 260, 160)
  } else {
    // Off-white keeps the hero just under the bloom threshold: crisp instead of smeared. Lows are greyed out.
    ctx.fillStyle = chapter.mood === 'low' || chapter.mood === 'quiet' ? 'rgb(190, 194, 200)' : 'rgb(226, 232, 222)'
    fitFont(ctx, chapter.hero, 900, 330, W - 120, 90, -6)
    ctx.fillText(chapter.hero, centre, 445)
  }

  ctx.fillStyle = accent
  fitFont(ctx, chapter.tag, 800, 56, W - 140, 26, 4)
  ctx.fillText(chapter.tag, centre, chapter.curve ? 625 : 560)

  setFont(ctx, 700, 30, 10)
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillText(`${index + 1} / ${total}`, centre, chapter.curve ? 705 : 680)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const gateFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uLevel;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    // A faint scanline sweep keeps it alive without hurting legibility
    float sweep = fract(vUv.y + uTime * 0.35) - 0.5;
    float band = 1.0 + 0.12 * exp(-sweep * sweep * 200.0);
    // Just under full white: crisp text with only a hint of bloom
    gl_FragColor = vec4(tex.rgb * band * 0.74, tex.a * uLevel);
  }
`

// ---- Hologram runner

const ghostVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`

const ghostFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float lengths = length(vNormal) * length(vView);
    float facing = lengths > 1e-6 ? abs(dot(vNormal, vView)) / lengths : 0.0;
    float rim = max(1.0 - facing, 0.0);
    float scan = 0.7 + 0.3 * sin(gl_FragCoord.y * 1.3 + uTime * 20.0);
    gl_FragColor = vec4(uColor * (0.2 + rim * rim * 2.6) * scan * uLevel, 1.0);
  }
`

function createGhost(color: THREE.Color) {
  const uniforms = { uColor: { value: color }, uLevel: { value: 0 }, uTime: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ghostVertex,
    fragmentShader: ghostFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  const geometries: THREE.BufferGeometry[] = []
  const capsule = (radius: number, length: number) => {
    const geometry = new THREE.CapsuleGeometry(radius, length, 4, 10)
    geometries.push(geometry)
    return geometry
  }
  /** A limb hanging down from its pivot */
  const limb = (radius: number, length: number) => {
    const pivot = new THREE.Group()
    const mesh = new THREE.Mesh(capsule(radius, length), material)
    mesh.position.y = -length / 2 - radius
    pivot.add(mesh)
    return pivot
  }

  const root = new THREE.Group()
  const hips = new THREE.Group()
  root.add(hips)
  const torso = new THREE.Group()
  hips.add(torso)
  const chest = new THREE.Mesh(capsule(0.15, 0.42), material)
  chest.position.y = 0.33
  torso.add(chest)
  const headGeometry = new THREE.SphereGeometry(0.12, 16, 12)
  geometries.push(headGeometry)
  const head = new THREE.Mesh(headGeometry, material)
  head.position.y = 0.78
  torso.add(head)

  const arms = [-1, 1].map((side) => {
    const upper = limb(0.05, 0.24)
    upper.position.set(side * 0.22, 0.58, 0)
    const fore = limb(0.045, 0.24)
    fore.position.y = -0.33
    upper.add(fore)
    torso.add(upper)
    return { upper, fore }
  })
  const legs = [-1, 1].map((side) => {
    const thigh = limb(0.075, 0.34)
    thigh.position.set(side * 0.11, 0, 0)
    const shin = limb(0.06, 0.36)
    shin.position.y = -0.48
    thigh.add(shin)
    hips.add(thigh)
    return { thigh, shin }
  })

  return {
    root,
    /** Pose for a given distance run (drives the stride cycle) */
    pose(s: number, level: number, t: number, hurdle?: HurdleMotion) {
      uniforms.uLevel.value = level
      uniforms.uTime.value = t
      root.visible = level > 0.001
      const phase = (s / 4.6) * Math.PI * 2
      // Over a hurdle: lifted, folded forward, lead leg straight out, trail leg tucked out to the side
      const over = hurdle?.over ?? 0
      hips.position.y = 0.98 + Math.abs(Math.sin(phase)) * 0.06 * (1 - over) + (hurdle?.lift ?? 0) * 0.55
      torso.rotation.x = -0.2 - over * 0.6
      legs.forEach(({ thigh, shin }, i) => {
        const p = phase + i * Math.PI
        const lead = i === 0
        thigh.rotation.x = lerp(0.85 * Math.sin(p), lead ? 1.55 : -0.25, over)
        thigh.rotation.z = lead ? 0 : lerp(0, 1.15, over)
        shin.rotation.x = lerp(-(0.25 + 1.2 * (0.5 + 0.5 * Math.sin(p - Math.PI * 0.6))), lead ? -0.05 : -1.7, over)
      })
      arms.forEach(({ upper, fore }, i) => {
        // The arm opposite the lead leg reaches for it
        upper.rotation.x = lerp(-0.9 * Math.sin(phase + i * Math.PI), i === 1 ? 1.5 : -0.6, over)
        fore.rotation.x = lerp(1.4, i === 1 ? 0.2 : 1.2, over)
      })
    },
    dispose() {
      material.dispose()
      for (const geometry of geometries) geometry.dispose()
    },
  }
}

// ---- Start list plates, floating over each lane like a TV graphic

function drawPlate(lane: number, entry: { name: string; country?: string | null; tag: string }, isYou: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 300
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = isYou ? 'rgb(16, 40, 6)' : 'rgb(2, 7, 3)'
  ctx.beginPath()
  ctx.roundRect(6, 6, 500, 288, 22)
  ctx.fill()
  ctx.strokeStyle = isYou ? NEON_CSS : 'rgba(125,255,30,0.55)'
  ctx.lineWidth = isYou ? 8 : 4
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.fillStyle = NEON_CSS
  setFont(ctx, 900, 150, -4)
  ctx.fillText(String(lane), 28, 170)

  const parts = entry.name.split(' ')
  const last = (parts.length > 1 ? parts.slice(1).join(' ') : entry.name).toUpperCase()
  const first = parts.length > 1 ? parts[0]! : ''
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  setFont(ctx, 600, 34, 2, false)
  ctx.fillText(`${first}${entry.country ? `  ·  ${entry.country}` : ''}`, 150, 86)
  ctx.fillStyle = '#fff'
  fitFont(ctx, last, 900, 64, 340, 28, 0)
  ctx.fillText(last, 150, 160)
  ctx.fillStyle = NEON_CSS
  fitFont(ctx, entry.tag.toUpperCase(), 800, 34, 470, 18, 3)
  ctx.fillText(entry.tag.toUpperCase(), 28, 250)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// ---- The composed wrap scene

export function createSprintWrap(
  stats: WrapStats,
  event: WrapEvent,
  /** A part of a medley: its share of the story, and where its gates fall in the whole count ("4 / 5") */
  options: { chapters?: Chapter[]; numbering?: { from: number; total: number } } = {},
) {
  const distance = event.distance
  // A slower run than the intro leaves room for a burst between each gate. Straights open on the
  // start list; laps pause behind the blocks for the profile instead. Jumps and throws have their own run-ups.
  let intro: BaseScene & { race: RaceHandle; setOutcome?: (outcome: FieldOutcome) => void; setReading?: (level: number) => void; hideRival?: () => void }
  if (event.kind === 'run') {
    intro = createRace({
      distance,
      bend: event.bend,
      hurdles: event.hurdles,
      steeple: event.steeple,
      runTime: event.runTime,
      startList: !event.bend && Boolean(stats.field?.length),
      profileHold: event.bend || !stats.field?.length,
    })
  } else {
    intro = createFieldRun(event, stats)
  }
  const { race } = intro
  const T = race.timeline
  const field = event.kind !== 'run'
  // The season's chapters in calendar order, spread along the run
  const chapters = options.chapters ?? buildStory(stats, field ? 8 : chaptersFor(distance), event.kind)
  const span = race.finishS - race.startS
  // Each gate must stand closer than the next stop, or you'd arrive at the next stop still facing it.
  // On a short runway they stand closer, and smaller, so they look the same size as on the track.
  // (A runway with only a few of them still spaces its gates as if it had eight, so they're never on top of the board)
  const spacing = (0.76 * span) / Math.max(1, (field ? Math.max(8, chapters.length) : chapters.length) - 1)
  const gateAhead = field ? Math.min(6, spacing * 0.75) : 9
  // A touch smaller on the runway: the field is narrow and the gate's edges would crop on a phone
  const gateScale = (gateAhead / 9) * (field ? 0.9 : 1)
  // Or wherever the scene puts them (the discus: one at each stage of the spin)
  const stations = race.stations?.(chapters.length) ?? null
  const runFrom = race.sAt(T.gun)
  const checkpoints: Checkpoint[] = chapters.map((chapter, i) => {
    const station = stations?.[i]
    if (station) return { kind: chapter.kind, chapter, s: race.sAt(station.time), time: station.time, gateS: Infinity, passTime: station.passTime, at: station.at }
    const s = race.startS + (0.06 + (i * 0.76) / Math.max(1, chapters.length - 1)) * span
    const gateS = s + gateAhead
    return { kind: chapter.kind, chapter, s, time: race.timeAtS(s), gateS, passTime: race.timeAtS(gateS), at: (s - runFrom) / (race.finishS - runFrom) }
  })

  const gateGeometry = new THREE.PlaneGeometry(GATE_W, GATE_H)
  const gates = checkpoints.map((checkpoint) => {
    const index = checkpoints.indexOf(checkpoint)
    const texture = drawGate(checkpoint.chapter, (options.numbering?.from ?? 0) + index, options.numbering?.total ?? checkpoints.length)
    const uniforms = { uMap: { value: texture }, uLevel: { value: 0 }, uTime: { value: 0 } }
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: gateFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(gateGeometry, material)
    mesh.renderOrder = 10
    race.scene.add(mesh)
    const station = stations?.[checkpoints.indexOf(checkpoint)]
    if (station) {
      mesh.scale.setScalar((station.distance / 9) * 0.9)
      mesh.position.set(station.x, station.y, station.z)
      mesh.rotation.y = station.yaw
      return { mesh, uniforms, texture, material }
    }
    // Straight down the camera's line of sight at the stop, so on a bend it isn't off to one side
    const from = race.layout.at(checkpoint.s, race.cameraD)
    const sight = race.layout.at(checkpoint.s + (event.bend ? 28 : 55), race.cameraD)
    const dx = sight.x - from.x
    const dz = sight.z - from.z
    const length = Math.hypot(dx, dz) || 1
    // Raised so the holograms running ahead pass below the text
    mesh.scale.setScalar(gateScale)
    mesh.position.set(from.x + (dx / length) * gateAhead, (0.85 + GATE_H / 2) * gateScale, from.z + (dz / length) * gateAhead)
    mesh.rotation.y = Math.atan2(-dx, -dz)
    // Drawn after the floodlight sprites so the opaque panel really covers them
    return { mesh, uniforms, texture, material }
  })

  const ghost = createGhost(NEON.clone())
  // The ghost runs in front of the gates, so it is drawn after their opaque panels
  ghost.root.traverse((object) => (object.renderOrder = 11))
  race.scene.add(ghost.root)
  // Your rival (or your SB) joins for the last chapter and races you to the line
  const nemesisAt = checkpoints[checkpoints.length - 1]?.time ?? Infinity

  // Start list: you in lane 4, real opponents around you
  const plateGeometry = new THREE.PlaneGeometry(1.12, 0.66)
  const plates: Array<{ lane: number; uniforms: { uMap: { value: THREE.Texture }; uLevel: { value: number }; uTime: { value: number } }; material: THREE.ShaderMaterial; texture: THREE.CanvasTexture }> = []
  if (stats.field?.length && T.sweep) {
    const entries = new Map<number, { name: string; country?: string | null; tag: string }>()
    entries.set(OWN_LANE, { name: stats.athleteName, country: stats.country ?? null, tag: `You · SB ${sbText(stats)}` })
    stats.field.slice(0, FIELD_LANES.length).forEach((entry, i) => entries.set(FIELD_LANES[i]!, entry))
    for (const [lane, entry] of entries) {
      const texture = drawPlate(lane, entry, lane === OWN_LANE)
      const uniforms = { uMap: { value: texture as THREE.Texture }, uLevel: { value: 0 }, uTime: { value: 0 } }
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        // Seen from close up, so a little dimmer than the gates to keep bloom off the names
        fragmentShader: gateFragment.replace('band * 0.74', 'band * 0.66'),
        transparent: true,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(plateGeometry, material)
      const p = race.layout.at(-0.7, (lane - 0.5) * LANE_W)
      mesh.position.set(p.x, 1.25, p.z)
      mesh.rotation.y = Math.atan2(-p.fx, -p.fz)
      mesh.renderOrder = 10
      race.scene.add(mesh)
      plates.push({ lane, uniforms, material, texture })
    }
  }

  // The crowd: fans in the stands, from behind the start to past the finish
  const crowdStands = race.stands.map((stand) =>
    // Straights: only the stretch the camera sees
    // (The discus flies far beyond where the walk ends)
    event.bend ? stand : { ...stand, from: Math.max(stand.from, race.startS - 30), to: Math.min(stand.to, race.finishS + (stations ? 120 : 90)) },
  )
  const crowd = createCrowd(race.scene, race.layout, crowdStands, stats)
  /** A partner's LED boards in front of the stands (the partner preview only), once their logo is in */
  let boards: Boards | null = null

  // Past you: a cold silver ghost, ahead by your real gap to your PB (scaled to the compressed race)
  const pastGhost = createGhost(PAST_COLOR)
  pastGhost.root.traverse((object) => (object.renderOrder = 11))
  race.scene.add(pastGhost.root)
  const bestDayAt = checkpoints.find((c) => c.kind === 'bestday')?.time ?? Infinity
  const bestDayPass = checkpoints.find((c) => c.kind === 'bestday')?.passTime ?? Infinity
  // "1:52.34" too
  const sbSeconds = String(stats.seasonBest ?? '').split(':').reduce((total, part) => total * 60 + Number.parseFloat(part), 0)
  const pastLead = stats.pastSelf && sbSeconds ? Math.min(0.32, Math.max(0.08, (stats.pastSelf.gap / sbSeconds) * 3.4 * 1.4)) : 0

  // Ghost's lead over the camera, in seconds of race time. It sits ahead (visible in the frame)
  // until the line, where the player's dip decides the photo finish.
  let finalLead = 0.03
  /** How loud the stands are, 0..1, for the crowd sound */
  let crowdNoise = 0
  const leadAt = (t: number) => lerp(0.24, finalLead, easeInOutCubic(progress(t, T.cross - 0.9, T.cross - 0.02)))

  function update(t: number): FrameFx {
    const fx = intro.update(t)
    const cameraS = t > T.gun ? race.sAt(t) : -Infinity

    let smash = 0
    // Mood of the chapter being read: lows drain the colour, highs pop and glow
    let mood = 0
    let pop = 0
    let quiet = 0
    let reading = 0
    checkpoints.forEach((checkpoint, i) => {
      const gate = gates[i]!
      const passed = checkpoint.gateS === Infinity ? t > checkpoint.passTime : cameraS > checkpoint.gateS - 0.4
      gate.uniforms.uTime.value = t
      // Lights up as you arrive, not before: the previous stop must have the screen to itself
      // Flickers on while slowing in and is fully lit by the stop (race time nearly freezes there)
      // Gone once passed, and in any case once the next gate starts to light: one gate at a time
      const next = checkpoints[i + 1]
      const handover = next ? 1 - progress(t, next.time - 0.2, next.time - 0.16) : 1
      gate.uniforms.uLevel.value = passed ? 0 : ignite(t, checkpoint.time - 0.16, i + 21, 0.1) * handover
      if (t > checkpoint.passTime) smash += Math.exp(-(t - checkpoint.passTime) * 9)
      const present = progress(t, checkpoint.time - 0.18, checkpoint.time - 0.02) * (1 - progress(t, checkpoint.passTime - 0.12, checkpoint.passTime + 0.05))
      const sign = { high: 1, low: -1, quiet: -0.55, calm: 0 }[checkpoint.chapter.mood]
      mood += present * sign
      if (checkpoint.chapter.mood === 'quiet') quiet += present
      reading = Math.max(reading, present)
      // The highs land with a flash as the race slows into them
      if (checkpoint.chapter.mood === 'high' && t > checkpoint.time - 0.12) pop += Math.exp(-(t - (checkpoint.time - 0.12)) * 30)
    })

    // Runs race the ghost to the line; on a runway it peels away at the board or the arc
    const runEnd = T.runEnd ?? T.cross
    const ghostGone = field ? progress(t, runEnd - 0.25, runEnd - 0.05) : progress(t, T.title - 0.4, T.title + 0.4)
    const ghostLevel = ignite(t, nemesisAt - 0.14, 31, 0.12) * (1 - ghostGone)
    const ghostS = race.sAt(t + leadAt(t))
    const p = race.layout.at(ghostS, race.cameraD + GHOST_OFFSET)
    ghost.root.position.set(p.x, 0, p.z)
    ghost.root.rotation.y = Math.atan2(-p.fx, -p.fz)
    ghost.pose(ghostS, ghostLevel, t, race.hurdleAt?.(ghostS, race.cameraD + GHOST_OFFSET))

    for (const plate of plates) {
      plate.uniforms.uTime.value = t
      const sweep = T.sweep
      plate.uniforms.uLevel.value = sweep
        ? ignite(t, sweep.start + 0.4 + plate.lane * 0.12, plate.lane + 50, 0.2) * (1 - progress(t, sweep.end - 0.5, sweep.end))
        : 0
    }

    if (stats.pastSelf && !stations) {
      // Past you shows up for the best day, then fades once that chapter is behind you
      const pastLevel = ignite(t, bestDayAt - 0.14, 41, 0.12) * (1 - progress(t, bestDayPass - 0.06, bestDayPass + 0.04))
      const pastS = race.sAt(t + pastLead)
      const q = race.layout.at(pastS, race.cameraD - GHOST_OFFSET)
      pastGhost.root.position.set(q.x, 0, q.z)
      pastGhost.root.rotation.y = Math.atan2(-q.fx, -q.fz)
      pastGhost.pose(pastS + 1.3, pastLevel, t, race.hurdleAt?.(pastS, race.cameraD - GHOST_OFFSET))
    } else {
      pastGhost.pose(0, 0, t)
    }

    // The crowd: lit with the floodlights, hushed on "set", wild for you in the start list,
    // on its feet for the highs, still for the lows, and gone in the quiet months
    const sweep = T.sweep
    let light = progress(t, T.flood + 0.2, T.flood + 1.4) * (1 - 0.35 * fadeWindow(t, T.set, T.gun + 0.02, 0.5, 0.02))
    light *= 1 + Math.min(mood, 0) * 0.45
    let cheer = t < T.gun ? 0.3 : t < T.cross ? 0.55 : 1
    if (sweep) cheer = Math.max(cheer, fadeWindow(t, sweep.hold - 0.25, sweep.resume + 0.2, 0.15, 0.2))
    cheer *= 1 - fadeWindow(t, T.marks, T.gun, 0.4, 0.02)
    cheer = Math.min(1, cheer + Math.max(mood, 0)) * (1 + Math.min(mood, 0))
    const waveAt = (from: number, to: number) => (t > from && t < to ? lerp(race.startS - 34, race.finishS + 94, progress(t, from, to)) : -1e4)
    const wave = t < T.gun ? waveAt(T.flood + 1.1, T.flood + 4.4) : waveAt(T.cross + 0.5, T.cross + 3.5)
    intro.setReading?.(reading)
    const presence = 1 - 0.85 * Math.min(1, quiet)
    crowd.set(performance.now() / 1000, light, cheer, wave, presence)
    if (!boards && partner.value) {
      // Straight races get a row across the far end too, behind where the camera stops
      const run = event.kind === 'run'
      const end = run && !event.bend ? { s: race.finishS + 36, from: -6, to: 8 * LANE_W + 6 } : undefined
      // The big screen over the far end of the finishing straight: low behind the boards on a straight,
      // up over the back of the stands on the oval
      const screen = run ? (event.bend ? { s: race.finishS + 92, d: 4 * LANE_W, y: 15 } : { s: race.finishS + 72, d: 4 * LANE_W, y: 5 }) : undefined
      boards = createBoards(race.scene, race.layout, crowdStands, partner.value, end, screen)
    }
    boards?.set(performance.now() / 1000, light)
    crowdNoise = light * presence * (0.35 + 0.65 * cheer)

    return {
      ...fx,
      flash: fx.flash + smash * 0.35 + pop * 0.55,
      bloom: fx.bloom + smash * 0.6 + pop * 0.8,
      mood,
      aberration: fx.aberration + smash * 0.008,
    }
  }

  const scene: DisciplineScene = {
    ...intro,
    update,
    dispose() {
      intro.dispose()
      gateGeometry.dispose()
      for (const gate of gates) {
        gate.texture.dispose()
        gate.material.dispose()
      }
      ghost.dispose()
      pastGhost.dispose()
      crowd.dispose()
      boards?.dispose()
      plateGeometry.dispose()
      for (const plate of plates) {
        plate.texture.dispose()
        plate.material.dispose()
      }
    },
  }

  return {
    scene,
    race,
    checkpoints,
    /** How loud the stands are right now, 0..1 */
    crowdNoise: () => crowdNoise,
    /** Positive: the nemesis takes the photo finish by that many seconds */
    setPhotoFinish(nemesisMargin: number) {
      finalLead = nemesisMargin
    },
    /** Jumps and throws: how far it went, and whether it counted */
    setOutcome(outcome: FieldOutcome) {
      intro.setOutcome?.(outcome)
    },
    /** Jumps and throws: take your rival's mark out of the picture (for the share cards' backdrop) */
    hideRival() {
      intro.hideRival?.()
    },
  }
}

export type SprintWrap = ReturnType<typeof createSprintWrap>
