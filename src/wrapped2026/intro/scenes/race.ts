import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../engine'
import { clamp01, easeInOutCubic, easeInQuad, easeOutCubic, fadeWindow, ignite, lerp, progress } from '../math'
import { BEND_RADIUS, STRAIGHT_LENGTH, ovalLayout, straightLayout } from '../stadium/layout'
import { LANE_W, NEON, aimCamera, baseFovFor, createStadium, pointScaleFor, type TowerSpec } from '../stadium/stadium'

/*
 * Sprint and hurdle races, first person from the blocks:
 *
 *   black → floodlight banks clunk on → dark track emerges → neon lane lines shoot down the track
 *   → start line, lane numbers (and hurdles) light up → "ON YOUR MARKS" (crouch) → "SET" (hips up, stadium hushes)
 *   → gun: flash, launch → (lean into the bend / clear the hurdles) → slow-motion dip across the finish line
 *   → brake, rise and turn around to look back at the glowing finish → title card
 *
 * Past one lap (800m to 10,000m, the steeplechase) it's a standing start on the kerb in lane 1, and the
 * early laps fly by in a time-lapse; the bell lap runs at the sprint's pace, kick and dip. The
 * steeplechase has its barriers every lap, one of them the water jump: cleared for real on the last lap.
 */

export interface HurdleSpec {
  count: number
  /** Distance from the start to the first hurdle */
  first: number
  spacing: number
  height: number
}

export interface RaceOptions {
  distance: number
  /** Start on the bend of a full oval (200m) instead of a straight */
  bend?: boolean
  hurdles?: HurdleSpec
  /** Seconds from the gun to the line (default scales with distance) */
  runTime?: number
  /** A broadcast-style sweep across the lanes before "On your marks" (straights only) */
  startList?: boolean
  /** A pause behind the blocks for the athlete profile, when there's no start-list sweep (bends) */
  profileHold?: boolean
  /** The steeplechase: barrier height */
  steeple?: { height: number }
}

/** Distance races: seconds for the bell lap (the laps before it are a time-lapse) */
const LAST_LAP_SECONDS = 6.2

const LANES = 8
const TRACK_W = LANES * LANE_W
const CAMERA_LANE = 3
/** How far past the line the camera brakes to a stop */
const OVERSHOOT = 18
/** Hurdling: take off this far before the bar, land this far past it (metres) */
const TAKEOFF = 2.1
const LANDING = 1.1

export interface RaceTimeline {
  flood: number
  lanes: number
  marks: number
  set: number
  gun: number
  cross: number
  title: number
  settled: number
  /** The camera's sweep across the lanes, when there is a start list. It rests on lane 4 from `hold` to `resume`. */
  sweep: { start: number; hold: number; resume: number; end: number } | null
  /** When the race pauses for the athlete profile, if it does */
  profile: number | null
  /** Field events: when the run-up (or the walk to the circle) is over, if before `cross` */
  runEnd?: number
}

/** Lane the start-list sweep stops on: the athlete's own */
export const SWEEP_LANE = 4

function raceTimeline(o: RaceOptions): RaceTimeline {
  // The start list sweep (or the profile pause) pushes the calls back
  const delay = o.startList ? 4.8 : o.profileHold ? 1.6 : 0
  const gun = 6.0 + delay
  // Compressed, but longer races take longer and hurdles cost a little rhythm
  const cross = gun + (o.runTime ?? 0.9 + o.distance * 0.013 + (o.hurdles ? 0.3 : 0))
  const title = cross + 1.3
  return {
    flood: 0.7,
    lanes: 2.2,
    marks: 3.8 + delay,
    set: 5.0 + delay,
    gun,
    cross,
    title,
    settled: title + 1.1,
    sweep: o.startList ? { start: 3.5, hold: 5.4, resume: 6.4, end: 3.5 + delay } : null,
    profile: o.startList ? 5.52 : o.profileHold ? 4.3 : null,
  }
}

/**
 * Camera progress along the track after the gun: explosive start, top speed, a slow-motion
 * dip across the line at exactly `cross`, then braking to a stop `overshoot` past it.
 */
function buildRun(gun: number, cross: number, from: number, finish: number, overshoot: number, hurdles: number[] = [], lastLap?: number) {
  const step = 1 / 240
  const tauCross = cross - gun
  /**
   * Distance races: a time-lapse boost from just after the start until the bell, so the laps before
   * it fly by and the last `lastLap` metres take LAST_LAP_SECONDS at the sprint's pace
   */
  const tauBell = lastLap ? Math.max(1.4, tauCross - LAST_LAP_SECONDS) : 0
  const warp = (tau: number) => (lastLap ? easeInOutCubic(progress(tau, 0.5, 1.2)) * (1 - easeInOutCubic(progress(tau, tauBell - 0.9, tauBell))) : 0)
  const base = (tau: number) => {
    const accel = easeOutCubic(clamp01(tau / 0.55))
    const slowMotion = 1 - 0.82 * Math.exp(-(((tau - tauCross) / 0.2) ** 2))
    const braking = tau > tauCross ? 1 - easeInOutCubic(progress(tau, tauCross + 0.1, tauCross + 1.35)) : 1
    return accel * slowMotion * braking
  }
  let boost = 0
  if (lastLap) {
    let all = 0
    let last = 0
    let boosted = 0
    for (let tau = step / 2; tau < tauCross; tau += step) {
      all += base(tau) * step
      boosted += base(tau) * warp(tau) * step
      if (tau > tauBell) last += base(tau) * step
    }
    const scale = lastLap / Math.max(1e-6, last)
    boost = Math.max(0, ((finish - from) / scale - all) / Math.max(1e-6, boosted))
  }
  const velocity = (tau: number) => base(tau) * (1 + boost * warp(tau))
  /**
   * Over each hurdle the run eases off by half, so the clearance lasts long enough to see (the race
   * is compressed: at full speed a hurdle would pass in a tenth of a second). The race still crosses
   * the line at `cross`: the strides between hurdles make up for it.
   */
  const ease = (s: number) => {
    let k = 1
    for (const h of hurdles) k = Math.min(k, 1 - 0.5 * Math.exp(-(((s - (h - 0.5)) / 1.7) ** 2)))
    return k
  }
  const steps = Math.ceil((tauCross + 1.5) / step)
  const distance = new Float64Array(steps + 1)
  const crossIndex = tauCross / step
  const at = (x: number) => {
    const i = Math.min(Math.floor(x), steps - 1)
    return lerp(distance[i]!, distance[i + 1]!, Math.min(1, x - i))
  }
  // Where a hurdle falls depends on the scale, and the scale on the hurdles: a few passes settle it
  let before = 1
  let atCross = 1
  for (let pass = 0; pass < (hurdles.length ? 5 : 1); pass++) {
    for (let i = 0; i < steps; i++) {
      const tau = (i + 0.5) * step
      const slow = pass && tau < tauCross ? ease(from + distance[i]! * before) : 1
      distance[i + 1] = distance[i]! + velocity(tau) * slow * step
    }
    atCross = at(crossIndex)
    before = (finish - from) / atCross
  }
  const after = overshoot / (distance[steps]! - atCross)

  return {
    s(t: number) {
      if (t <= gun) return from
      const x = Math.min((t - gun) / step, steps)
      return x <= crossIndex ? from + at(x) * before : finish + (at(x) - atCross) * after
    },
    /** 0..1 of top speed */
    speed(t: number) {
      if (t <= gun) return 0
      const tau = t - gun
      return clamp01(velocity(tau) * (tau <= tauCross ? 1 : after / before))
    },
    /** 0..1: how deep in the time-lapse (distance races) */
    warp(t: number) {
      return t <= gun ? 0 : warp(t - gun)
    },
  }
}

/** The running line in a lane: 30cm in from the kerb in lane 1, 20cm from the line elsewhere */
const runningLine = (lane: number) => lane * LANE_W + (lane === 0 ? 0.3 : 0.2)

/**
 * Walks along a lane's running line from s by `metres` (negative walks backwards) and returns the
 * track coordinate reached. On the bends a lane is longer than lane 1's kerb, which is what makes
 * staggered starts and hurdle marks differ between lanes.
 */
function walkLane(layout: { curvature(s: number): number }, lane: number, from: number, metres: number) {
  const step = 0.05 * Math.sign(metres)
  const d = runningLine(lane)
  let s = from
  let run = 0
  while (Math.abs(run) < Math.abs(metres)) {
    s += step
    run += step * (1 + layout.curvature(s) * d)
  }
  return s
}

/** Staggered starts: every lane runs the same distance to the common finish */
function staggeredStarts(layout: { curvature(s: number): number }, distance: number, finish: number) {
  return Array.from({ length: LANES }, (_, lane) => walkLane(layout, lane, finish, -distance))
}

/** What an interactive layer (the wrap) needs to stage things along the race */
export interface RaceHandle {
  layout: ReturnType<typeof straightLayout>
  scene: THREE.Scene
  timeline: RaceTimeline
  finishS: number
  cameraD: number
  /** Camera position along the track at time t (after the gun) */
  sAt(t: number): number
  /** First time after the gun the camera reaches s */
  timeAtS(s: number): number
  /** Where the camera's lane starts (s can run negative on a full lap: layouts wrap it) */
  startS: number
  /** The stands, for anything that fills them */
  stands: Array<{ from: number; to: number; inner: number; outer: number }>
  /**
   * Story stops that don't lie along the run (the discus spin): when each one is read, where its gate
   * stands and which way it faces. Without this the stops are spread along the run.
   */
  stations?(count: number): Station[]
  /** 0..1 through the approach, for the progress bar (otherwise the distance covered) */
  progressAt?(t: number): number
  /** Hurdle races: how a runner at (s, d) is clearing a hurdle, for the holograms running beside you */
  hurdleAt?(s: number, d: number): HurdleMotion
  /** Distance races: laps left to run at time t (1 on the bell lap, 0 once over the line) */
  lapsLeftAt?(t: number): number
  /** Distance races: when the bell goes, and 0..1 how deep in the time-lapse */
  bellAt?: number
  warpAt?(t: number): number
  /** The steeplechase: when you take off for the bell lap's water jump; tell it whether you made it */
  waterJump?: {
    at: number
    /** Falling in: when you hit the water, and when you're out of it */
    splashAt: number
    fallUntil: number
    /** Leaping it: when you're down on the far side */
    leapUntil: number
    setFall(fall: boolean): void
  }
}

/** Clearing a hurdle, each 0..1 (see hurdleMotion in createRace) */
export interface HurdleMotion {
  attack: number
  lift: number
  over: number
  land: number
}

/** A story stop placed by the scene itself */
export interface Station {
  /** When it is read (the scene slows to a stop here) */
  time: number
  /** When it is gone (passed through, or turned away from) */
  passTime: number
  /** 0..1 along the progress bar */
  at: number
  /** The gate's centre */
  x: number
  y: number
  z: number
  /** The gate's rotation about y: it faces back along this direction, towards the camera */
  yaw: number
  /** How far from the camera it stands, which sets its size */
  distance: number
}

export function createRace(o: RaceOptions): DisciplineScene & { race: RaceHandle } {
  const T = raceTimeline(o)
  const bend = !!o.bend
  /** More than a lap: the time-lapse, the bell, a standing start on the kerb */
  const distanceRace = bend && o.distance > 400
  const layout = bend ? ovalLayout(TRACK_W) : straightLayout(TRACK_W, -40, o.distance + 80)
  const finishS = bend ? STRAIGHT_LENGTH : o.distance
  const loop = 2 * STRAIGHT_LENGTH + 2 * Math.PI * BEND_RADIUS
  // Distance races start together on one line, everyone cutting in to the kerb
  const startS = distanceRace
    ? new Array<number>(LANES).fill(walkLane(layout, 0, finishS, -o.distance))
    : bend
      ? staggeredStarts(layout, o.distance, finishS)
      : new Array<number>(LANES).fill(0)
  /** Into the range the ground shader works in, for anything it draws (start lines) */
  const wrapS = (value: number) => {
    let v = value
    while (v <= -Math.PI * BEND_RADIUS) v += loop
    return v
  }
  // On the line between lanes 4 and 5 for the symmetric straight; lane 4 when there are hurdles or a stagger
  const cameraD = distanceRace ? runningLine(0) + 0.3 : bend || o.hurdles ? (CAMERA_LANE + 0.5) * LANE_W : 4 * LANE_W
  const setS = startS[CAMERA_LANE]! - 8
  const creepFrom = setS - 2.5
  const loopEnd = 2 * STRAIGHT_LENGTH + Math.PI * BEND_RADIUS

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800)
  let baseFov = 60

  let towers: TowerSpec[]
  if (bend) {
    // Ring of towers around the oval, switched on from the far side toward the camera
    // Dense around the starting bend so they fill the opening shot
    const ring = [-100, -82, -64, -46, -28, 10, 70, 140, 200, 265]
    const start = layout.at(setS, cameraD)
    towers = ring
      .map((s) => ({ s, d: TRACK_W + 24, height: 26, distance: 0 }))
      .map((tower) => {
        const p = layout.at(tower.s, tower.d)
        return { ...tower, distance: Math.hypot(p.x - start.x, p.z - start.z) }
      })
      .sort((a, b) => b.distance - a.distance)
      .map((tower, i) => ({ s: tower.s, d: tower.d, height: tower.height, bank: Math.floor(i / 2) }))
  } else {
    const along = [-6, o.distance * 0.36, o.distance * 0.72, o.distance + 14]
    towers = along.flatMap((s, i) => [
      { s, d: -24, bank: along.length - i },
      { s, d: TRACK_W + 24, bank: along.length - i },
    ])
    // A pair behind the finish frames the final shot
    towers.push({ s: o.distance + 55, d: -13, bank: 0 }, { s: o.distance + 55, d: TRACK_W + 13, bank: 0 })
  }

  const stands = bend
    ? [{ from: -Math.PI * BEND_RADIUS + 0.01, to: loopEnd - 0.01, inner: TRACK_W + 7, outer: TRACK_W + 34 }]
    : [
        { from: -40, to: o.distance + 300, inner: -7, outer: -34 },
        { from: -40, to: o.distance + 300, inner: TRACK_W + 7, outer: TRACK_W + 34 },
      ]
  const stadium = createStadium(scene, {
    layout,
    lanes: LANES,
    lineFrom: bend ? -Math.PI * BEND_RADIUS : -16,
    lineTo: bend ? loopEnd : o.distance + 30,
    startS: startS.map(wrapS),
    finishS,
    towers,
    stands,
    labels: distanceRace ? [] : startS.map((s, lane) => ({ text: String(lane + 1), s: s - 1.6, d: (lane + 0.5) * LANE_W })),
    action: { from: setS, to: finishS + OVERSHOOT, cameraD },
    gun: T.gun,
    burst: T.cross,
  })

  // ---- Hurdles: dark frames whose top bars light up neon, row by row
  /** Where each row stands in the camera's lane (for clearing them) */
  const hurdleRows: number[] = []
  /** Per row, per lane: around the bends every lane has its own marks */
  const hurdleMarks: number[][] = []
  let hurdleBars: THREE.InstancedMesh | null = null
  let hurdleFrameMaterial: THREE.MeshBasicMaterial | null = null
  const hurdleGeometries: THREE.BufferGeometry[] = []
  if (o.hurdles) {
    const h = o.hurdles
    for (let i = 0; i < h.count; i++) {
      const marks = startS.map((start, lane) => (bend ? walkLane(layout, lane, start, h.first + i * h.spacing) : start + h.first + i * h.spacing))
      hurdleMarks.push(marks)
      hurdleRows.push(marks[CAMERA_LANE]!)
    }
    const count = h.count * LANES
    const barGeometry = new THREE.BoxGeometry(1.1, 0.07, 0.025)
    const legGeometry = new THREE.BoxGeometry(0.035, h.height, 0.035)
    const footGeometry = new THREE.BoxGeometry(0.035, 0.03, 0.7)
    hurdleGeometries.push(barGeometry, legGeometry, footGeometry)
    hurdleBars = new THREE.InstancedMesh(barGeometry, new THREE.MeshBasicMaterial({ color: 0xffffff }), count)
    hurdleFrameMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 })
    const legs = new THREE.InstancedMesh(legGeometry, hurdleFrameMaterial, count * 2)
    const feet = new THREE.InstancedMesh(footGeometry, hurdleFrameMaterial, count * 2)
    const matrix = new THREE.Matrix4()
    const rotation = new THREE.Quaternion()
    const scale = new THREE.Vector3(1, 1, 1)
    const position = new THREE.Vector3()
    hurdleMarks.forEach((marks, row) => {
      for (let lane = 0; lane < LANES; lane++) {
        const s = marks[lane]!
        const index = row * LANES + lane
        const p = layout.at(s, (lane + 0.5) * LANE_W)
        rotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-p.fx, -p.fz))
        hurdleBars!.setMatrixAt(index, matrix.compose(position.set(p.x, h.height, p.z), rotation, scale))
        hurdleBars!.setColorAt(index, new THREE.Color(0, 0, 0))
        for (const side of [-1, 1]) {
          const leg = layout.at(s, (lane + 0.5) * LANE_W + side * 0.55)
          legs.setMatrixAt(index * 2 + (side + 1) / 2, matrix.compose(position.set(leg.x, h.height / 2, leg.z), rotation, scale))
          // Feet point back toward the start
          const foot = layout.at(s - 0.35, (lane + 0.5) * LANE_W + side * 0.55)
          feet.setMatrixAt(index * 2 + (side + 1) / 2, matrix.compose(position.set(foot.x, 0.015, foot.z), rotation, scale))
        }
      }
    })
    scene.add(hurdleBars, legs, feet)
  }

  // ---- The steeplechase, laid out as on a track with the water jump inside: five jumps a lap,
  // 12 m after the finish line and then 79 m apart, the water jump fourth, at the top of the second
  // bend, inside the kerb (the runners swing into the infield for it). The 3000m's opening part-lap
  // has no barriers; in the 2000m the first two are off on the first lap.
  const steepleRows: Array<{ s: number; water: boolean }> = []
  let steepleTops: THREE.MeshBasicMaterial | null = null
  let steepleFrame: THREE.MeshBasicMaterial | null = null
  let waterMaterial: THREE.MeshBasicMaterial | null = null
  let steepleBeam: THREE.MeshBasicMaterial | null = null
  let steepleBands: THREE.CanvasTexture | null = null
  const steepleGroup = new THREE.Group()
  /** The water pit's middle, inside the kerb */
  const WATER_D = -2.03
  const WATER_W = 3.66
  if (o.steeple) {
    const height = o.steeple.height
    const BARRIER_W = 3.94
    const spots = [12, 91, 170, 249, 328].map((fromFinish, i) => ({ s: finishS + fromFinish, water: i === 3 }))
    // The first time past the finish line, and where the barriers start counting from there
    const firstPassage = finishS - Math.floor((finishS - startS[0]!) / loop) * loop
    const skipUntil = o.distance >= 3000 ? firstPassage : firstPassage + 100
    for (const spot of spots) {
      for (let k = -40; k <= 2; k++) {
        const at = spot.s + k * loop
        if (at > skipUntil && at > startS[0]! && at < finishS - 4) steepleRows.push({ s: at, water: spot.water })
      }
    }
    steepleRows.sort((a, b) => a.s - b.s)
    steepleTops = new THREE.MeshBasicMaterial({ color: 0x000000 })
    steepleFrame = new THREE.MeshBasicMaterial({ color: 0x000000 })
    // The beam: white with dark bands, as the real ones are painted, so it reads from down the track
    const bands = document.createElement('canvas')
    bands.width = 256
    bands.height = 8
    const paint = bands.getContext('2d')!
    for (let i = 0; i < 8; i++) {
      paint.fillStyle = i % 2 ? '#1a1a1a' : '#ffffff'
      paint.fillRect(i * 32, 0, 32, 8)
    }
    steepleBands = new THREE.CanvasTexture(bands)
    steepleBands.colorSpace = THREE.SRGBColorSpace
    steepleBeam = new THREE.MeshBasicMaterial({ color: 0x000000, map: steepleBands })
    waterMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false })
    const beams = { track: new THREE.BoxGeometry(BARRIER_W, 0.127, 0.127), water: new THREE.BoxGeometry(WATER_W, 0.127, 0.127) }
    const tops = { track: new THREE.BoxGeometry(BARRIER_W, 0.045, 0.14), water: new THREE.BoxGeometry(WATER_W, 0.045, 0.14) }
    const leg = new THREE.BoxGeometry(0.06, height, 0.06)
    const foot = new THREE.BoxGeometry(0.06, 0.04, 0.9)
    const pool = new THREE.PlaneGeometry(WATER_W, 3.66)
    pool.rotateX(-Math.PI / 2)
    hurdleGeometries.push(beams.track, beams.water, tops.track, tops.water, leg, foot, pool)
    for (const spot of spots) {
      // Barriers stand across lanes 1 to 3; the water jump's over its pit inside the kerb
      const from = spot.water ? WATER_D - WATER_W / 2 : 0
      const width = spot.water ? WATER_W : BARRIER_W
      const middle = from + width / 2
      const p = layout.at(spot.s, middle)
      const yaw = Math.atan2(-p.fx, -p.fz)
      const add = (geometry: THREE.BufferGeometry, material: THREE.Material, s: number, d: number, y: number) => {
        const q = layout.at(s, d)
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.set(q.x, y, q.z)
        mesh.rotation.y = yaw
        steepleGroup.add(mesh)
      }
      add(spot.water ? beams.water : beams.track, steepleBeam, spot.s, middle, height - 0.0635)
      add(spot.water ? tops.water : tops.track, steepleTops, spot.s, middle, height + 0.022)
      for (const d of [from + 0.05, middle, from + width - 0.05]) {
        add(leg, steepleFrame, spot.s, d, height / 2)
        add(foot, steepleFrame, spot.s, d, 0.02)
      }
      if (spot.water) add(pool, waterMaterial, spot.s + 0.1 + 1.83, middle, 0.02)
    }
    scene.add(steepleGroup)
  }
  /** Over a barrier: take off and land a little further out than a hurdle; the water a long leap past it */
  const STEEPLE_TAKEOFF = 1.7
  const STEEPLE_LANDING = 1.3
  const WATER_LANDING = 3.1
  /** The bell lap's water jump: the one you have to tap for (the others are a time-lapse) */
  const lastWater = [...steepleRows].reverse().find((row) => row.water) ?? null
  /** Didn't tap in time: in you go (just for fun, the race goes on) */
  let waterFall = false
  function steepleMotion(s: number, ghost = false): HurdleMotion & { splash: number; sink: number } {
    const motion = { attack: 0, lift: 0, over: 0, land: 0, splash: 0, sink: 0 }
    for (const row of steepleRows) {
      if (Math.abs(s - row.s) > 12) continue
      if (row === lastWater && waterFall && !ghost) {
        // A stumble off the barrier, short of the far side: down into the deep end, then out again
        const w = row.s
        const u = (s - (w - STEEPLE_TAKEOFF)) / (STEEPLE_TAKEOFF + 0.9)
        if (u > 0 && u < 1) {
          motion.lift = Math.max(motion.lift, 4 * u * (1 - u) * 0.5)
          motion.over = Math.max(motion.over, Math.sin(Math.PI * u))
        }
        motion.attack = Math.max(motion.attack, easeInOutCubic(progress(s, w - 7, w - STEEPLE_TAKEOFF)))
        motion.sink = easeInQuad(progress(s, w + 0.3, w + 1.3)) * (1 - easeInOutCubic(progress(s, w + 3.4, w + 6.5)))
        if (s > w + 1.2) {
          motion.splash = Math.max(motion.splash, 1.6 * Math.exp(-(s - (w + 1.2)) * 0.8))
          motion.land = Math.max(motion.land, Math.exp(-(s - (w + 1.2)) * 2))
        }
        continue
      }
      const landing = row.water ? WATER_LANDING : STEEPLE_LANDING
      const u = (s - (row.s - STEEPLE_TAKEOFF)) / (STEEPLE_TAKEOFF + landing)
      if (u > 0 && u < 1) {
        // Up onto the water barrier (a foot on top) and a long leap off it
        motion.lift = Math.max(motion.lift, 4 * u * (1 - u) * (row.water ? 1.5 : 0.9))
        motion.over = Math.max(motion.over, Math.sin(Math.PI * u))
      }
      motion.attack = Math.max(motion.attack, easeInOutCubic(progress(s, row.s - 7, row.s - STEEPLE_TAKEOFF)) * (1 - easeInOutCubic(progress(s, row.s + landing, row.s + landing + 1.8))))
      const after = s - (row.s + landing)
      if (after > 0 && after < 2.5) {
        motion.land = Math.max(motion.land, Math.exp(-after * (row.water ? 2.5 : 4)))
        if (row.water) motion.splash = Math.max(motion.splash, Math.exp(-after * 1.6))
      }
    }
    return motion
  }
  /** Into the infield for the water jump, and back out to the kerb after it */
  function waterSwing(s: number) {
    let swing = 0
    for (const row of steepleRows) {
      if (!row.water || Math.abs(s - row.s) > 30) continue
      swing = Math.max(swing, easeInOutCubic(progress(s, row.s - 28, row.s - 8)) * (1 - easeInOutCubic(progress(s, row.s + 6, row.s + 26))))
    }
    return swing
  }
  /** The bell lap's obstacles slow the run over them, as the hurdles do (the time-lapse ones fly past) */
  const lastLapRows = steepleRows.filter((row) => row.s > finishS - loop).map((row) => row.s)

  const run = buildRun(T.gun, T.cross, setS, finishS, OVERSHOOT, o.steeple ? lastLapRows : hurdleRows, distanceRace ? Math.min(o.distance, loop) : undefined)
  const bellAt = distanceRace && o.distance > loop ? timeAtS(finishS - loop) : undefined
  /** When you take off for the bell lap's water jump, hit the water (falling in), and are out again */
  const waterAt = lastWater ? timeAtS(lastWater.s - STEEPLE_TAKEOFF) : undefined
  const waterTimes = lastWater
    ? { splashAt: timeAtS(lastWater.s + 1.2), leapUntil: timeAtS(lastWater.s + WATER_LANDING + 0.5), fallUntil: timeAtS(lastWater.s + 6.5) }
    : null

  /**
   * Clearing a hurdle at row positions `rows`, by where you are (s):
   *   attack  0..1  eyes dropping to the bar over the last strides in, back up after landing
   *   lift    0..1  off the ground: take off 2.1m before the bar, land 1.1m past it
   *   over    0..1  the moment over the bar (the lead leg out, the body folded)
   *   land    0..1  the jolt of touching down, fading over the next stride
   */
  function hurdleMotion(s: number, rows = hurdleRows): HurdleMotion {
    const motion = { attack: 0, lift: 0, over: 0, land: 0 }
    for (const h of rows) {
      const u = (s - (h - TAKEOFF)) / (TAKEOFF + LANDING)
      if (u > 0 && u < 1) {
        motion.lift = Math.max(motion.lift, 4 * u * (1 - u))
        motion.over = Math.max(motion.over, Math.sin(Math.PI * u))
      }
      const attack = easeInOutCubic(progress(s, h - 7, h - TAKEOFF)) * (1 - easeInOutCubic(progress(s, h + LANDING, h + LANDING + 1.8)))
      motion.attack = Math.max(motion.attack, attack)
      const after = s - (h + LANDING)
      if (after > 0 && after < 2) motion.land = Math.max(motion.land, Math.exp(-after * 4))
    }
    return motion
  }
  /** The same, for a runner at sideways position d (each lane has its own marks round a bend) */
  function hurdleAt(s: number, d: number): HurdleMotion {
    if (steepleRows.length) return steepleMotion(s, true)
    if (!hurdleMarks.length) return { attack: 0, lift: 0, over: 0, land: 0 }
    const lane = Math.max(0, Math.min(LANES - 1, Math.floor(d / LANE_W)))
    return hurdleMotion(s, hurdleMarks.map((marks) => marks[lane]!))
  }

  /** Curvature averaged around s so the lean eases in and out of bends */
  function smoothCurvature(s: number) {
    let sum = 0
    for (let i = -3; i <= 3; i++) sum += layout.curvature(s + i * 4)
    return sum / 7
  }

  const forward = new THREE.Vector3()
  // After braking the camera turns to look back down the finish straight
  const lookBack = layout.at(finishS - 40, cameraD)

  function update(t: number): FrameFx {
    stadium.setTime(t)

    // Stadium hushes while everyone holds "set", then blazes back with the gun
    const hush = 1 - 0.35 * fadeWindow(t, T.set, T.gun + 0.02, 0.5, 0.02)
    stadium.floodlights(t, T.flood, hush, bend ? 0.22 : 0.26)
    stadium.lines(t, T.lanes, bend ? 1.3 : 0.8)

    stadium.ground.uStartLine.value = ignite(t, T.lanes + 0.75, 42)
    stadium.labels.forEach((level, lane) => (level.value = ignite(t, T.lanes + 0.9 + lane * 0.06, lane + 7, 0.18)))
    const flare = t > T.cross - 0.05 ? Math.exp(-(t - T.cross + 0.05) * 3) * 3 : 0
    stadium.ground.uFinishLine.value = ignite(t, T.lanes + 1.1, 99) * 0.7 + flare
    stadium.ground.uPulse.value = progress(t, T.cross + 0.8, T.cross + 1.8)

    if (hurdleBars && hurdleFrameMaterial) {
      const color = new THREE.Color()
      hurdleRows.forEach((_, row) => {
        const level = ignite(t, T.lanes + 1.0 + row * 0.07, row + 11, 0.2)
        color.copy(NEON).multiplyScalar(level * 1.1)
        for (let lane = 0; lane < LANES; lane++) hurdleBars!.setColorAt(row * LANES + lane, color)
      })
      hurdleBars.instanceColor!.needsUpdate = true
      const flood = stadium.ground.uFlood.value
      hurdleFrameMaterial.color.setRGB(0.05 * flood, 0.06 * flood, 0.055 * flood)
    }

    let splash = 0
    if (steepleTops && steepleFrame && waterMaterial) {
      const level = ignite(t, T.lanes + 1.0, 13, 0.2)
      steepleTops.color.copy(NEON).multiplyScalar(level * 1.1)
      const flood = stadium.ground.uFlood.value
      steepleFrame.color.setRGB(0.07 * flood, 0.08 * flood, 0.07 * flood)
      steepleBeam?.color.setScalar(0.15 + 0.6 * flood)
      if (t > T.gun) splash = Math.min(1.6, steepleMotion(run.s(t)).splash) * (1 - run.warp(t))
      // Dark water with a neon-blue sheen, rippling; it flares as you land in it
      const ripple = 0.85 + 0.15 * Math.sin(t * 5.3) * Math.sin(t * 3.1)
      waterMaterial.color.setRGB(0.04, 0.26, 0.42).multiplyScalar((0.25 + 0.55 * flood) * ripple * (1 + splash * 1.1))
    }

    // ---- Camera
    let s: number
    let y: number
    let lookY: number
    let lookAhead = bend ? 28 : 60
    let yaw = 0
    let roll = 0
    let speed = 0
    let dip = 0
    let landing = 0
    let lean = 0
    let d = cameraD
    let turn = 0
    let sink = 0

    if (t < T.gun) {
      s = lerp(creepFrom, setS, easeOutCubic(progress(t, 0, T.gun)))
      if (distanceRace) {
        // A standing start: up to the line, then a lean forward on "marks"
        y = lerp(2.6, 1.68, easeInOutCubic(progress(t, T.marks, T.marks + 0.9)))
        y = lerp(y, 1.52, easeInOutCubic(progress(t, T.set, T.set + 0.45)))
        lookY = y * 0.7
      } else {
        // Crouch into the blocks on "marks", hips up on "set"
        y = lerp(2.6, 1.0, easeInOutCubic(progress(t, T.marks, T.marks + 0.9)))
        y = lerp(y, 1.35, easeInOutCubic(progress(t, T.set, T.set + 0.45)))
        lookY = y * 0.5
      }
      if (T.sweep) {
        // Broadcast shot: glide in behind the start line and track across lanes 1 → 8,
        // resting on the athlete's own lane on the way, pushed in on their plate
        const { start, hold, resume, end } = T.sweep
        const weight = easeInOutCubic(progress(t, start, start + 0.8)) * (1 - easeInOutCubic(progress(t, end - 0.8, end)))
        const own = (SWEEP_LANE - 1) / 7
        const across = t < resume ? own * easeInOutCubic(progress(t, start + 0.4, hold)) : lerp(own, 1, easeInOutCubic(progress(t, resume, end - 0.4)))
        const push = easeInOutCubic(progress(t, hold - 0.3, hold + 0.2)) * (1 - easeInOutCubic(progress(t, resume - 0.2, resume + 0.3)))
        s = lerp(s, setS + 4.2 + push * 0.5, weight)
        d = lerp(d, lerp(0.5 * LANE_W, 7.5 * LANE_W, across), weight)
        y = lerp(y, 1.45, weight)
        // Tilted down while resting, so the plate sits high and the commentator's notes fit below it
        lookY = lerp(lerp(lookY, 1.05, weight), -6, push)
        lookAhead = lerp(lookAhead, 22, weight)
      }
    } else {
      s = run.s(t)
      speed = run.speed(t)
      // In the time-lapse the barriers flash past: no clearing them
      const calm = 1 - run.warp(t)
      const raw = o.steeple ? steepleMotion(s) : { ...hurdleMotion(s), sink: 0 }
      const hurdle = { attack: raw.attack * calm, lift: raw.lift * calm, over: raw.over * calm, land: raw.land * calm }
      sink = raw.sink * calm
      if (o.steeple) d = lerp(cameraD, WATER_D, waterSwing(s))
      // The dip: throw the torso at the line, peaking just before the line passes underneath
      dip = Math.exp(-(((t - T.cross + 0.04) / 0.17) ** 2))
      const rise = easeInOutCubic(progress(t, T.cross + 0.25, T.cross + 1.6))
      // Over a hurdle: up off the takeoff, eyes down so the bar passes right underneath, a jolt on landing
      // In the water: down to the surface, eyes in it, tipped over
      y = lerp(distanceRace ? 1.52 : 1.35, 1.05, easeOutCubic(progress(t, T.gun, T.gun + 0.5))) + hurdle.lift * 0.6 - hurdle.land * 0.07 - Math.min(1, splash) * 0.12 - sink * 0.85 - dip * 0.38 + rise * 2.3
      lookY = lerp(0.6, 1.0, rise) - dip * 13 - hurdle.attack * 0.35 - hurdle.over * 0.9 - sink * 0.6
      lookAhead = lerp(lerp(bend ? 28 : 55, 14, hurdle.over), 40, rise)
      landing = hurdle.land
      lean = hurdle.over
      turn = easeInOutCubic(progress(t, T.cross + 0.45, T.cross + 1.65))
      yaw = Math.PI * turn
      roll = smoothCurvature(s) * BEND_RADIUS * speed * 0.08 + sink * 0.28

      // Settled: a slow breathing drift
      const idle = Math.max(0, t - T.settled + 0.6)
      d += Math.sin(idle * 0.45) * 0.25 * clamp01(idle)
      y += Math.sin(idle * 0.7) * 0.06 * clamp01(idle)
    }

    // Recoil from the gun plus stride shake while sprinting (and the jolt of landing off a hurdle)
    const kick = t > T.gun ? Math.exp(-(t - T.gun) * 7) : 0
    const shake = speed * 0.05 + kick * 0.12 + landing * 0.1
    // Hurdlers lean into the bar, the trail leg's side dropping a touch
    roll += lean * 0.05
    d += (Math.sin(t * 37.1) + Math.sin(t * 23.3)) * 0.5 * shake
    y += (Math.sin(t * 41.7) + Math.sin(t * 19.9)) * 0.5 * shake + Math.abs(Math.sin(t * 15)) * speed * 0.06

    aimCamera(camera, layout, {
      s,
      d,
      y,
      lookAhead,
      lookY,
      yaw,
      roll,
      focus: { x: lookBack.x, y: 1.0, z: lookBack.z, weight: turn * turn },
      fov: baseFov + speed * 16 - kick * 4 - dip * 6,
    })
    stadium.sky.position.copy(camera.position)
    camera.getWorldDirection(forward)
    stadium.hazeToward(forward.x, forward.z)
    stadium.streaks(speed)

    const gunFlash = t > T.gun ? Math.exp(-(t - T.gun) * 9) : 0
    const crossFlash = t > T.cross ? Math.exp(-(t - T.cross) * 7) : 0
    return {
      flash: gunFlash * 0.75 + crossFlash * 0.22,
      zoomBlur: speed * 0.07 + kick * 0.03,
      aberration: speed * 0.006 + kick * 0.006 + dip * 0.004 + sink * 0.012,
      bloom: 0.6 + gunFlash * 0.8 + crossFlash * 0.5,
    }
  }

  function timeAtS(target: number) {
    let lo = T.gun
    let hi = T.cross
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (run.s(mid) < target) lo = mid
      else hi = mid
    }
    return hi
  }

  return {
    race: {
      layout,
      scene,
      timeline: T,
      finishS,
      cameraD,
      sAt: (t: number) => run.s(t),
      timeAtS,
      startS: startS[CAMERA_LANE]!,
      stands,
      ...(o.hurdles || o.steeple ? { hurdleAt } : {}),
      ...(distanceRace
        ? {
            lapsLeftAt: (t: number) => (t >= T.cross ? 0 : Math.max(1, Math.ceil((finishS - run.s(t) - 0.5) / loop))),
            bellAt,
            warpAt: (t: number) => run.warp(t),
          }
        : {}),
      ...(waterAt !== undefined
        ? {
            waterJump: {
              at: waterAt,
              ...waterTimes!,
              setFall(fall: boolean) {
                waterFall = fall
              },
            },
          }
        : {}),
    },
    scene,
    camera,
    duration: T.settled,
    titleAt: T.title,
    calls: [
      { text: 'On your marks', at: T.marks, until: T.set - 0.05 },
      { text: 'Set', at: T.set, until: T.gun },
    ],
    update,
    resize(width: number, height: number) {
      camera.aspect = width / height
      baseFov = baseFovFor(width, height)
      stadium.pointScale(pointScaleFor(height))
    },
    dispose() {
      stadium.dispose()
      if (hurdleBars) (hurdleBars.material as THREE.Material).dispose()
      hurdleFrameMaterial?.dispose()
      for (const geometry of hurdleGeometries) geometry.dispose()
      steepleTops?.dispose()
      steepleBeam?.dispose()
      steepleBands?.dispose()
      steepleFrame?.dispose()
      waterMaterial?.dispose()
    },
  }
}
