import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../engine'
import { clamp01, easeInOutCubic, easeOutCubic, hash, ignite, lerp, progress } from '../math'
import { straightLayout } from '../stadium/layout'
import { LANE_W, aimCamera, baseFovFor, createStadium, pointScaleFor } from '../stadium/stadium'

/*
 * Long jump, first person down the runway:
 *
 *   black → floodlights → runway lines shoot to the board → board, pit outline and metre marks light up
 *   → the crowd claps the rhythm (accelerating) → run-up → penultimate step lowers, board flashes on take-off
 *   → slow-motion flight → land in the sand: spray, crater ring, crowd flashes
 *   → rise and turn back to look down the runway → title card
 */

const BOARD = 40
const PIT_START = BOARD + 1
const PIT_END = BOARD + 10
const PIT_HALF_WIDTH = 1.375
const RUNWAY_CENTRE = LANE_W / 2
const JUMP = 8.35

const T = {
  flood: 0.6,
  lines: 1.9,
  board: 2.65,
  pit: 2.8,
  marks: 2.95,
  claps: [3.5, 4.05, 4.5, 4.85],
  go: 5.15,
  takeoff: 7.1,
  land: 8.55,
  title: 9.85,
  settled: 10.95,
}

const RUN_FROM = -4.5

export function createLongJump(): DisciplineScene {
  const layout = straightLayout(LANE_W, -40, 140)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800)
  let baseFov = 60

  const along = [-8, 18, 44, 70]
  const towers = along.flatMap((s, i) => [
    { s, d: -22, bank: along.length - i },
    { s, d: LANE_W + 22, bank: along.length - i },
  ])
  towers.push({ s: PIT_END + 25, d: -12, bank: 0 }, { s: PIT_END + 25, d: LANE_W + 12, bank: 0 })

  const markLabels = [6, 7, 8, 9]
  const stadium = createStadium(scene, {
    layout,
    lanes: 1,
    lineFrom: -14,
    lineTo: PIT_START,
    towers,
    stands: [
      { from: -50, to: 220, inner: -9, outer: -36 },
      { from: -50, to: 220, inner: LANE_W + 9, outer: LANE_W + 36 },
    ],
    labels: markLabels.map((metres) => ({
      text: String(metres),
      s: BOARD + metres,
      d: RUNWAY_CENTRE + PIT_HALF_WIDTH + 1.3,
      size: 0.9,
    })),
    pit: { board: BOARD, start: PIT_START, end: PIT_END, centre: RUNWAY_CENTRE, halfWidth: PIT_HALF_WIDTH },
    action: { from: RUN_FROM, to: PIT_END, cameraD: RUNWAY_CENTRE },
    gun: T.go,
    burst: T.land,
  })

  // ---- Sand spray on landing
  // Sand is kicked up by the feet, just ahead of where the camera comes to rest
  const landing = layout.at(BOARD + JUMP + 1.1, RUNWAY_CENTRE)
  const sandCount = 700
  const sandVelocity = new Float32Array(sandCount * 3)
  const sandSeed = new Float32Array(sandCount)
  for (let i = 0; i < sandCount; i++) {
    const angle = (hash(i + 0.1) - 0.5) * Math.PI * 1.4
    const out = 1.0 + hash(i + 0.2) * 4.0
    // Mostly thrown forward (-z) and to the sides, some kicked high
    sandVelocity.set([Math.sin(angle) * out, 1.8 + Math.pow(hash(i + 0.3), 1.5) * 5, -Math.cos(angle) * out * 0.9], i * 3)
    sandSeed[i] = hash(i + 0.4)
  }
  const sandGeometry = new THREE.BufferGeometry()
  sandGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sandCount * 3), 3))
  sandGeometry.setAttribute('aVelocity', new THREE.BufferAttribute(sandVelocity, 3))
  sandGeometry.setAttribute('aSeed', new THREE.BufferAttribute(sandSeed, 1))
  const sandUniforms = {
    uTime: { value: 0 },
    uLand: { value: T.land },
    uOrigin: { value: new THREE.Vector3(landing.x, 0.05, landing.z) },
    uScale: { value: 400 },
    uLight: { value: 0 },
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
      varying float vAlpha;
      void main() {
        float age = uTime - uLand - aSeed * 0.08;
        // Low gravity: the landing plays in slow motion
        vec3 p = uOrigin + aVelocity * max(age, 0.0) + vec3(0.0, -2.6, 0.0) * max(age, 0.0) * max(age, 0.0);
        p.y = max(p.y, 0.02);
        vAlpha = age > 0.0 ? exp(-age * 1.6) : 0.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        // At least ~2px so distant grains don't vanish below a pixel
        gl_PointSize = age > 0.0 ? clamp(uScale * (0.012 + aSeed * 0.018) / max(-mv.z, 0.01), 1.5, 3.5) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.2, d) * vAlpha;
        gl_FragColor = vec4(vec3(0.8, 0.9, 0.62) * a * (0.4 + uLight) * 0.9, 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  const sand = new THREE.Points(sandGeometry, sandMaterial)
  // Positions are computed in the shader; the zeroed attribute would make three.js cull it
  sand.frustumCulled = false
  scene.add(sand)

  const forward = new THREE.Vector3()

  function update(t: number): FrameFx {
    stadium.setTime(t)
    sandUniforms.uTime.value = t

    // Each clap pulses the stadium lights
    let clapPulse = 0
    for (const clap of T.claps) if (t > clap) clapPulse += Math.exp(-(t - clap) * 9)
    const flood = stadium.floodlights(t, T.flood, 1 + clapPulse * 0.35, 0.26)
    sandUniforms.uLight.value = flood

    stadium.lines(t, T.lines, 0.7)
    const takeoffFlare = t > T.takeoff ? Math.exp(-(t - T.takeoff) * 5) * 2 : 0
    stadium.ground.uBoardLevel.value = ignite(t, T.board, 5) * (1 + takeoffFlare)
    stadium.ground.uPitLevel.value = ignite(t, T.pit, 6)
    stadium.ground.uMarkFront.value = t < T.marks ? 0 : Math.min(9, Math.floor((t - T.marks) / 0.07) + 1)
    stadium.ground.uLand.value.set(BOARD + JUMP, RUNWAY_CENTRE, t - T.land, 0)
    stadium.labels.forEach((level, i) => {
      const metres = markLabels[i]!
      // The mark nearest the landing flares when it is reached
      const reached = Math.floor(JUMP) === metres && t > T.land ? Math.exp(-(t - T.land) * 2) * 2 : 0
      level.value = ignite(t, T.marks + 0.35 + i * 0.08, i + 3, 0.18) * (1 + reached)
    })
    stadium.ground.uPulse.value = progress(t, T.land + 1, T.land + 2)

    // ---- Camera
    let s: number
    let y: number
    let lookAhead = 50
    let lookY: number
    let yaw = 0
    let speed = 0
    let impact = 0
    let d = RUNWAY_CENTRE

    if (t < T.go) {
      s = lerp(-6, RUN_FROM, easeOutCubic(progress(t, 0, T.go)))
      y = lerp(2.6, 1.55, easeInOutCubic(progress(t, T.claps[0]! - 0.3, T.claps[0]! + 0.5)))
      for (const clap of T.claps) if (t > clap) y -= Math.exp(-(t - clap) * 14) * 0.06
      lookY = y * 0.55
    } else if (t < T.takeoff) {
      // The approach accelerates all the way to the board
      const u = progress(t, T.go, T.takeoff)
      s = lerp(RUN_FROM, BOARD, Math.pow(u, 1.7))
      speed = Math.pow(u, 0.7)
      const penultimate = Math.exp(-(((t - (T.takeoff - 0.18)) / 0.08) ** 2))
      y = lerp(1.55, 1.3, easeOutCubic(progress(t, T.go, T.go + 0.4))) - penultimate * 0.15
      y += Math.abs(Math.sin((t - T.go) * 15)) * speed * 0.05
      lookAhead = 30
      lookY = 0.6
    } else if (t < T.land) {
      // Slow-motion flight: steady horizontal travel along a parabola, looking down into the pit
      const u = progress(t, T.takeoff, T.land)
      s = BOARD + JUMP * u
      y = lerp(1.3, 0.5, u) + 4 * 1.1 * u * (1 - u)
      speed = 0.25
      lookAhead = lerp(30, 6, easeInOutCubic(u))
      lookY = lerp(1.9, -0.6, easeInOutCubic(u))
    } else {
      impact = Math.exp(-(t - T.land) * 8)
      const rise = easeInOutCubic(progress(t, T.land + 0.55, T.land + 1.8))
      s = BOARD + JUMP + 0.3 * easeOutCubic(progress(t, T.land, T.land + 0.45))
      y = 0.5 - impact * 0.12 + rise * 2.7
      lookAhead = lerp(6, 40, rise)
      lookY = lerp(-0.6, 1.0, rise)
      yaw = Math.PI * easeInOutCubic(progress(t, T.land + 0.6, T.land + 1.8))
      const idle = Math.max(0, t - T.settled + 0.6)
      d += Math.sin(idle * 0.45) * 0.2 * clamp01(idle)
      y += Math.sin(idle * 0.7) * 0.05 * clamp01(idle)
    }

    const kick = t > T.takeoff && t < T.land ? Math.exp(-(t - T.takeoff) * 6) : 0
    const shake = speed * 0.04 + impact * 0.15
    d += (Math.sin(t * 37.1) + Math.sin(t * 23.3)) * 0.5 * shake
    y += (Math.sin(t * 41.7) + Math.sin(t * 19.9)) * 0.5 * shake

    aimCamera(camera, layout, { s, d, y, lookAhead, lookY, yaw, fov: baseFov + speed * 14 + kick * 6 })
    stadium.sky.position.copy(camera.position)
    camera.getWorldDirection(forward)
    stadium.hazeToward(forward.x, forward.z)
    stadium.streaks(t < T.takeoff ? speed : speed * 0.4)

    const takeoffFlash = t > T.takeoff ? Math.exp(-(t - T.takeoff) * 8) : 0
    const landFlash = t > T.land ? Math.exp(-(t - T.land) * 7) : 0
    return {
      flash: takeoffFlash * 0.18 + landFlash * 0.3 + clapPulse * 0.04,
      zoomBlur: speed * 0.06,
      aberration: speed * 0.005 + impact * 0.006,
      bloom: 0.6 + takeoffFlash * 0.6 + landFlash * 0.6,
    }
  }

  return {
    scene,
    camera,
    duration: T.settled,
    titleAt: T.title,
    calls: T.claps.map((at) => ({ text: 'Clap', at, until: at + 0.32 })),
    update,
    resize(width: number, height: number) {
      camera.aspect = width / height
      baseFov = baseFovFor(width, height)
      const scale = pointScaleFor(height)
      stadium.pointScale(scale)
      sandUniforms.uScale.value = scale
    },
    dispose() {
      stadium.dispose()
      sandGeometry.dispose()
      sandMaterial.dispose()
    },
  }
}
