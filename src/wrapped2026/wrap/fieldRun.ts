import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../intro/engine'
import { clamp01, easeInOutCubic, easeOutCubic, fadeWindow, hash, ignite, lerp, progress } from '../intro/math'
import type { RaceHandle, RaceTimeline } from '../intro/scenes/race'
import { straightLayout } from '../intro/stadium/layout'
import { LANE_W, NEON, aimCamera, baseFovFor, createStadium, pointScaleFor, type TowerSpec } from '../intro/stadium/stadium'
import { NEON_CSS, fitFont } from './draw'
import type { WrapEvent } from './events'
import type { WrapStats } from './stats'

/*
 * The run-up events, staged like the sprint: a run-up with the season's gates along it, then the
 * decisive moment at the line (T.cross) and what follows from the player's timing.
 *
 *   Long jump: the board, a slow-motion flight, sand, and your mark against your rival's line.
 *   Javelin:   the javelin in your hand on the run-up, then a chase camera through the sky over the
 *              sector, and the javelin sticking into the turf at your mark.
 *
 * The scene exposes the same RaceHandle as the race engine, so the wrap's gates, ghosts and crowd
 * work unchanged. setOutcome() decides how far it went, before the moment plays out.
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

export function createFieldRun(event: WrapEvent, stats: WrapStats): DisciplineScene & {
  race: RaceHandle
  setOutcome(outcome: FieldOutcome): void
  /** 0..1 while a story gate is being read: the javelin in hand steps back out of the way */
  setReading(level: number): void
} {
  const jump = event.kind === 'jump'
  const LINE = START + event.distance
  const lanes = jump ? 1 : 3
  const width = lanes * LANE_W
  const centre = width / 2
  const layout = straightLayout(width, -40, jump ? 140 : 220)

  // ---- Timeline: like a race with a profile pause, but the "gun" is the first stride
  const delay = 1.6
  const gun = 6.0 + delay
  const cross = gun + event.runTime
  const flight = jump ? 1.45 : 2.5
  const land = cross + flight
  const title = land + 1.2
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
  }

  // ---- Outcome, set by the player's timing before the moment plays
  const fallback = Number.parseFloat(stats.seasonBest) || (jump ? 6.5 : 55)
  let outcome: FieldOutcome = { mark: fallback, foul: false, rival: null }

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800)
  let baseFov = 60

  const towerRows = jump ? [-8, 18, 44, 70] : [-8, 30, 70, 110]
  const towerD = jump ? 22 : 40
  const towers: TowerSpec[] = towerRows.flatMap((s, i) => [
    { s, d: -towerD, bank: towerRows.length - i },
    { s, d: width + towerD, bank: towerRows.length - i },
  ])
  towers.push({ s: LINE + (jump ? 35 : 110), d: -12, bank: 0 }, { s: LINE + (jump ? 35 : 110), d: width + 12, bank: 0 })

  const standGap = jump ? 9 : 34
  const stands = [
    { from: -50, to: LINE + (jump ? 180 : 160), inner: -standGap, outer: -standGap - 27 },
    { from: -50, to: LINE + (jump ? 180 : 160), inner: width + standGap, outer: width + standGap + 27 },
  ]
  const markLabels = jump ? [6, 7, 8, 9] : [40, 50, 60, 70, 80, 90]
  const PIT_START = LINE + 1
  const PIT_END = LINE + 10
  const PIT_HALF_WIDTH = 1.375

  const stadium = createStadium(scene, {
    layout,
    lanes,
    lineFrom: START - 14,
    lineTo: jump ? PIT_START : LINE,
    finishS: jump ? undefined : LINE,
    towers,
    stands,
    labels: markLabels.map((metres) => ({
      text: String(metres),
      s: LINE + metres,
      d: jump ? centre + PIT_HALF_WIDTH + 1.3 : centre,
      size: jump ? 0.9 : 3.2,
    })),
    pit: jump ? { board: LINE, start: PIT_START, end: PIT_END, centre, halfWidth: PIT_HALF_WIDTH } : undefined,
    action: { from: RUN_FROM - 6, to: jump ? PIT_END : LINE + 90, cameraD: centre },
    gun,
    burst: land,
  })

  const disposables: Array<{ dispose(): void }> = []

  // ---- Javelin: the sector, distance arcs and the javelin itself
  const sectorMaterial = new THREE.MeshBasicMaterial({ color: NEON.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  disposables.push(sectorMaterial)
  const origin = layout.at(LINE - 8, centre)
  const half = (34.92 / 2) * (Math.PI / 180)
  if (!jump) {
    // Sector lines fan out from 8m behind the arc, as the rules draw them
    for (const side of [-1, 1]) {
      const length = 110
      const geometry = new THREE.PlaneGeometry(0.12, length)
      geometry.rotateX(-Math.PI / 2)
      geometry.translate(0, 0.02, -length / 2)
      disposables.push(geometry)
      const line = new THREE.Mesh(geometry, sectorMaterial)
      line.position.set(origin.x, 0, origin.z)
      line.rotation.y = side * half
      scene.add(line)
    }
    for (const metres of [8, ...markLabels.map((m) => m + 8)]) {
      const geometry = new THREE.RingGeometry(metres - 0.06, metres + 0.06, 64, 1, Math.PI / 2 - half, half * 2)
      geometry.rotateX(-Math.PI / 2)
      disposables.push(geometry)
      const arc = new THREE.Mesh(geometry, sectorMaterial)
      arc.position.set(origin.x, 0.025, origin.z)
      scene.add(arc)
    }
  }

  const javelin = new THREE.Group()
  const javelinMaterials: THREE.MeshBasicMaterial[] = []
  let reading = 0
  if (!jump) {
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

  // ---- Markers after the landing: your mark and the line to beat
  const yourLabel = { current: labelSprite(' ', NEON_CSS) }
  const rivalLabel = { current: labelSprite(' ', '#ffffff') }
  scene.add(yourLabel.current.sprite, rivalLabel.current.sprite)
  const rivalLineGeometry = new THREE.PlaneGeometry(jump ? PIT_HALF_WIDTH * 2 + 0.6 : 8, 0.08)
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
    const mine = outcome.foul ? 'FOUL' : `${outcome.mark.toFixed(2)} m`
    yourLabel.current = labelSprite(mine, outcome.foul ? '#ff3b4f' : NEON_CSS, jump ? 2.2 : 4.2)
    const rival = outcome.rival
    rivalLabel.current = labelSprite(rival ? `${rival.name.toUpperCase()} ${rival.mark.toFixed(2)}` : ' ', '#ffffff', jump ? 2.4 : 4.6)
    scene.add(yourLabel.current.sprite, rivalLabel.current.sprite)
  }

  // ---- Sand spray (long jump)
  const sandCount = jump ? 600 : 0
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
  const sandUniforms = { uTime: { value: 0 }, uLand: { value: land }, uOrigin: { value: new THREE.Vector3() }, uScale: { value: 400 }, uLight: { value: 0 } }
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
        vec3 p = uOrigin + aVelocity * max(age, 0.0) + vec3(0.0, -2.6, 0.0) * max(age, 0.0) * max(age, 0.0);
        p.y = max(p.y, 0.02);
        vAlpha = age > 0.0 ? exp(-age * 1.6) : 0.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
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
  sand.frustumCulled = false
  if (jump) scene.add(sand)
  disposables.push(sandGeometry, sandMaterial)

  // ---- The run-up: accelerating to the line, then (jump) the flight or (throw) braking at the arc
  const span = LINE - RUN_FROM
  function sAt(t: number) {
    if (t <= gun) return RUN_FROM
    if (t <= cross) {
      const u = (t - gun) / (cross - gun)
      return RUN_FROM + span * (0.3 * u + 0.7 * u * u)
    }
    if (jump) {
      if (t <= land) return LINE + outcome.mark * ((t - cross) / flight)
      return LINE + outcome.mark + 0.3 * easeOutCubic(progress(t, land, land + 0.45))
    }
    // Two braking strides into the arc
    return LINE + OVERSHOOT * 0.25 * easeOutCubic(progress(t, cross, cross + 0.5))
  }
  function speedAt(t: number) {
    if (t <= gun || t >= cross) return t > cross && t < cross + 0.4 ? 0.4 : 0
    const u = (t - gun) / (cross - gun)
    return clamp01((0.3 + 1.4 * u) / 1.7)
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

  /** Where the javelin is, a fraction u through its flight */
  const releasePoint = new THREE.Vector3()
  const throwFrom = () => layout.at(LINE - 0.3, centre)
  function javelinAt(u: number, target: THREE.Vector3) {
    const from = throwFrom()
    const to = layout.at(LINE + outcome.mark, centre)
    const peak = Math.max(6, outcome.mark * 0.24)
    target.set(lerp(releasePoint.x || from.x, to.x, u), lerp(releasePoint.y || 1.9, 0.2, u) + 4 * peak * u * (1 - u), lerp(releasePoint.z || from.z, to.z, u))
    return target
  }

  const forward = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const lookBack = layout.at(LINE - 30, centre)

  function update(t: number): FrameFx {
    stadium.setTime(t)
    sandUniforms.uTime.value = t
    const flood = stadium.floodlights(t, T.flood, 1 - 0.3 * fadeWindow(t, T.set, gun + 0.02, 0.5, 0.02), 0.26)
    sandUniforms.uLight.value = flood
    stadium.lines(t, T.lanes, 0.7)

    const moment = t > cross ? Math.exp(-(t - cross) * 5) * 2 : 0
    const landed = t > land ? Math.exp(-(t - land) * 2) * 2 : 0
    if (jump) {
      stadium.ground.uBoardLevel.value = ignite(t, T.lanes + 0.75, 5) * (1 + moment)
      stadium.ground.uPitLevel.value = ignite(t, T.lanes + 0.9, 6)
      stadium.ground.uMarkFront.value = t < T.lanes + 1.05 ? 0 : Math.min(9, Math.floor((t - T.lanes - 1.05) / 0.07) + 1)
      stadium.ground.uLand.value.set(LINE + outcome.mark, centre, t - land, 0)
    } else {
      stadium.ground.uFinishLine.value = ignite(t, T.lanes + 0.75, 42) * (0.8 + moment)
      sectorMaterial.color.copy(NEON).multiplyScalar(0.55 * ignite(t, T.lanes + 0.95, 9) * (1 + landed * 0.3))
    }
    stadium.labels.forEach((level, i) => {
      const metres = markLabels[i]!
      const reached = Math.floor(outcome.mark / (jump ? 1 : 10)) * (jump ? 1 : 10) === metres && t > land ? landed : 0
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
    let impact = 0
    let direct = false

    if (t < gun) {
      s = lerp(RUN_FROM - 6, RUN_FROM, easeOutCubic(progress(t, 0, gun)))
      y = lerp(2.6, 1.6, easeInOutCubic(progress(t, T.marks - 0.4, T.marks + 0.6)))
      lookY = y * 0.6
    } else if (t <= cross) {
      const penultimate = Math.exp(-(((t - (cross - 0.16)) / 0.07) ** 2))
      y = 1.55 - penultimate * (jump ? 0.15 : 0.08) + Math.abs(Math.sin((t - gun) * 14)) * speed * 0.05
      lookAhead = 30
      lookY = jump ? 0.6 : 1.2
    } else if (jump) {
      if (t < land) {
        const u = (t - cross) / flight
        y = lerp(1.3, 0.5, u) + 4 * 1.1 * u * (1 - u)
        lookAhead = lerp(30, 6, easeInOutCubic(u))
        lookY = lerp(1.9, -0.6, easeInOutCubic(u))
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
        focus: jump && t > land ? { x: lookBack.x, y: 1, z: lookBack.z, weight: progress(t, land + 0.6, land + 1.8) ** 2 } : undefined,
        fov: baseFov + speed * 14,
      })
    } else {
      // Throw: brake at the arc, then chase the javelin through the sky, then look down on where it landed
      const from = layout.at(sAt(t), centre)
      const u = progress(t, cross + 0.15, land)
      javelinAt(u, tmp)
      const end = javelinAt(1, new THREE.Vector3())
      const chase = easeInOutCubic(progress(t, cross + 0.05, cross + 0.45))
      const settle = easeInOutCubic(progress(t, land - 0.1, land + 1.0))
      // Riding just behind and beside the javelin, matching its flight
      const next = javelinAt(Math.min(1, u + 0.02), new THREE.Vector3())
      const heading = next.clone().sub(tmp)
      if (heading.lengthSq() < 1e-6) heading.set(0, 0, -1)
      heading.normalize()
      const chasePos = tmp.clone().addScaledVector(heading, -3.2).add(new THREE.Vector3(0.9, 0.7, 0))
      // Settle back far enough to see the javelin, your mark and the line to beat together
      const restPos = end.clone().add(new THREE.Vector3(4, 6.5, 15))
      const standPos = new THREE.Vector3(from.x, 1.55, from.z)
      camera.position.copy(standPos).lerp(chasePos, chase).lerp(restPos, settle)
      const idle = Math.max(0, t - T.settled + 0.6)
      camera.position.x += Math.sin(idle * 0.45) * 0.4 * clamp01(idle)
      ahead.copy(tmp).lerp(end, settle)
      camera.up.set(0, 1, 0)
      camera.lookAt(ahead)
      camera.fov = baseFov + 8 * (1 - settle)
      camera.updateProjectionMatrix()
    }
    stadium.sky.position.copy(camera.position)
    camera.getWorldDirection(forward)
    stadium.hazeToward(forward.x, forward.z)
    stadium.streaks(t < cross ? speed : speed * 0.4)

    // ---- The javelin: in your hand on the run-up, then in flight, then in the turf
    if (!jump) {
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
        javelinAt(u, javelin.position)
        const next = javelinAt(Math.min(1, u + 0.01), new THREE.Vector3())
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

    // ---- The marks after landing
    const show = progress(t, land + 0.3, land + 0.8)
    const where = layout.at(LINE + (outcome.foul && jump ? 0 : outcome.mark), centre)
    yourLabel.current.sprite.position.set(where.x + (jump ? 0.9 : 2.6), jump ? 1.25 : 2.6, where.z)
    yourLabel.current.material.opacity = show
    const rival = outcome.rival
    if (rival) {
      const line = layout.at(LINE + rival.mark, centre)
      rivalLine.position.set(line.x, 0.03, line.z)
      rivalLineMaterial.opacity = show * 0.9
      rivalLabel.current.sprite.position.set(line.x - (jump ? 0.9 : 2.8), jump ? 0.85 : 1.4, line.z)
      rivalLabel.current.material.opacity = show
    } else {
      rivalLineMaterial.opacity = 0
      rivalLabel.current.material.opacity = 0
    }

    const momentFlash = t > cross ? Math.exp(-(t - cross) * 8) : 0
    const landFlash = t > land ? Math.exp(-(t - land) * 7) : 0
    return {
      flash: momentFlash * 0.18 + landFlash * 0.3,
      zoomBlur: speed * 0.06,
      aberration: speed * 0.005 + impact * 0.006,
      bloom: 0.6 + momentFlash * 0.6 + landFlash * 0.6,
    }
  }

  return {
    race: {
      layout,
      scene,
      timeline: T,
      finishS: LINE,
      cameraD: centre,
      sAt,
      timeAtS,
      startS: RUN_FROM,
      stands,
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
    setOutcome(next: FieldOutcome) {
      outcome = next
      const spot = layout.at(LINE + next.mark + 1.1, centre)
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
