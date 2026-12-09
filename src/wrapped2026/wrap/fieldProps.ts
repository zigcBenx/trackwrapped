import * as THREE from 'three'
import { drawLogo } from '../brand/logo'
import type { TrackLayout } from '../intro/stadium/layout'
import { NEON } from '../intro/stadium/stadium'

/*
 * The kit the bar events and the circle throws need on top of the stadium: the pole (it bends), the
 * box, the uprights, the bar and the mat (the high jump: no pole, no box, a lower mat); the circle,
 * the cage and the discus (the shot: a smaller circle with a stop board, no cage; the hammer: the
 * smaller circle in a taller cage, the ball on its wire).
 * Unlit like the rest of the stadium: dark shapes, neon edges, dimmed with the floodlights.
 */

type Disposable = { dispose(): void }

/** Materials whose colour follows the floodlights */
class Lit {
  private items: Array<{ material: THREE.MeshBasicMaterial | THREE.LineBasicMaterial; base: THREE.Color }> = []
  add<M extends THREE.MeshBasicMaterial | THREE.LineBasicMaterial>(material: M) {
    this.items.push({ material, base: material.color.clone() })
    return material
  }
  set(level: number) {
    for (const { material, base } of this.items) material.color.copy(base).multiplyScalar(level)
  }
  dispose() {
    for (const { material } of this.items) material.dispose()
  }
}

const UP = new THREE.Vector3(0, 1, 0)

/**
 * The pole: a chain of short cylinders along a curve from the tip to the top hand, so it can bend.
 * `bend` is how far the middle bows out (metres), towards `bow`.
 */
export function createPole(scene: THREE.Scene, length: number) {
  const SEGMENTS = 22
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)
  // Glass fibre: a dim green, with a brighter stripe (the bloom picks out the stripe, not the pole)
  const material = new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(0.42), transparent: true })
  const mesh = new THREE.InstancedMesh(geometry, material, SEGMENTS)
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  scene.add(mesh)
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const mid = new THREE.Vector3()
  const control = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3())

  return {
    length,
    /** Lays the pole from `tip` to `top`, bowed by `bend` metres towards `bow` (a unit vector) */
    set(tip: THREE.Vector3, top: THREE.Vector3, bend: number, bow: THREE.Vector3, opacity = 1) {
      control.copy(tip).add(top).multiplyScalar(0.5).addScaledVector(bow, bend * 2)
      curve.v0.copy(tip)
      curve.v1.copy(control)
      curve.v2.copy(top)
      for (let i = 0; i < SEGMENTS; i++) {
        curve.getPoint(i / SEGMENTS, a)
        curve.getPoint((i + 1) / SEGMENTS, b)
        direction.subVectors(b, a)
        const span = direction.length()
        direction.normalize()
        quaternion.setFromUnitVectors(UP, direction)
        mid.addVectors(a, b).multiplyScalar(0.5)
        // Thicker at the top hand, as poles are
        const radius = 0.011 + 0.006 * (i / SEGMENTS)
        scale.set(radius, span * 1.04, radius)
        matrix.compose(mid, quaternion, scale)
        mesh.setMatrixAt(i, matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      material.opacity = opacity
      mesh.visible = opacity > 0.01
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}

function stripedBarTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 8
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#9dff3d'
    ctx.fillRect(i * 16, 0, 16, 8)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** The mat's top: dark blue, the logo big across it, read from the runway */
function matTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0b1424'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.strokeStyle = 'rgba(125,255,30,0.5)'
  ctx.lineWidth = 10
  ctx.strokeRect(24, 24, 976, 976)
  drawLogo(ctx, 512, 560, 150, { align: 'center', plate: false })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export interface VaultSpec {
  /** Back of the box: where the pole's tip stops (the high jump has none) */
  box?: number
  /** Where the bar stands, along the runway */
  barS: number
  centre: number
  /** The high jump's smaller set: a lower, shallower mat, uprights a few metres tall */
  high?: boolean
}

const MAT_TOP = 0.8
const HIGH_MAT_TOP = 0.7
const BAR_LENGTH = 4.5
const UPRIGHT_GAP = 2.4
const HIGH_BAR_LENGTH = 4.1
const HIGH_UPRIGHT_GAP = 2.08

/** The box, the uprights, the bar (yours, and your rival's as a ghost) and the mat */
export function createVaultRig(scene: THREE.Scene, layout: TrackLayout, spec: VaultSpec) {
  const high = Boolean(spec.high)
  const matTop = high ? HIGH_MAT_TOP : MAT_TOP
  const gap = high ? HIGH_UPRIGHT_GAP : UPRIGHT_GAP
  const barLength = high ? HIGH_BAR_LENGTH : BAR_LENGTH
  /** The uprights stand at least this tall */
  const minUpright = high ? 2.6 : 5.2
  const lit = new Lit()
  const disposables: Disposable[] = [lit]
  const group = new THREE.Group()
  scene.add(group)
  const at = (s: number, d: number, y = 0) => {
    const p = layout.at(s, d)
    return new THREE.Vector3(p.x, y, p.z)
  }

  // The box: a dark slot in the runway, outlined in neon, glowing brighter for the plant
  const boxLineMaterial = new THREE.LineBasicMaterial({ color: NEON.clone(), transparent: true })
  disposables.push(boxLineMaterial)
  if (spec.box !== undefined) {
    const boxGeometry = new THREE.PlaneGeometry(0.62, 1.0)
    boxGeometry.rotateX(-Math.PI / 2)
    const boxMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x050505 }))
    const box = new THREE.Mesh(boxGeometry, boxMaterial)
    box.position.copy(at(spec.box - 0.5, spec.centre, 0.014))
    const boxEdges = new THREE.EdgesGeometry(boxGeometry)
    const boxLine = new THREE.LineSegments(boxEdges, boxLineMaterial)
    boxLine.position.copy(box.position).add(new THREE.Vector3(0, 0.004, 0))
    group.add(box, boxLine)
    disposables.push(boxGeometry, boxEdges)
  }

  // The mat: a big dark block, neon edges, the logo on top. The vault's starts at the box; the high
  // jump's just short of the bar, wider than it is deep
  const matDepth = high ? 4 : 5.6
  const matWidth = high ? 6 : 5.2
  const matFrom = high ? spec.barS - 0.45 : spec.box! + 0.05
  const matGeometry = new THREE.BoxGeometry(matWidth, matTop, matDepth)
  const matMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x0a1222 }))
  const mat = new THREE.Mesh(matGeometry, matMaterial)
  mat.position.copy(at(matFrom + matDepth / 2, spec.centre, matTop / 2))
  const matEdges = new THREE.EdgesGeometry(matGeometry)
  const matLineMaterial = lit.add(new THREE.LineBasicMaterial({ color: NEON.clone().multiplyScalar(0.7) }))
  const matLine = new THREE.LineSegments(matEdges, matLineMaterial)
  matLine.position.copy(mat.position)
  const topTexture = matTexture()
  const topGeometry = new THREE.PlaneGeometry(matWidth - 0.1, matDepth - 0.1)
  topGeometry.rotateX(-Math.PI / 2)
  // Read from the runway: the logo's top points away from it
  const topMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0xffffff, map: topTexture }))
  const top = new THREE.Mesh(topGeometry, topMaterial)
  top.position.copy(mat.position).add(new THREE.Vector3(0, matTop / 2 + 0.004, 0))
  group.add(mat, matLine, top)
  disposables.push(matGeometry, matEdges, topTexture, topGeometry)

  // The uprights: tall and dark, a neon strip down the front, as high as the bar needs
  const uprightGeometry = new THREE.BoxGeometry(0.09, 1, 0.09)
  uprightGeometry.translate(0, 0.5, 0)
  const uprightMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x2b2f2b }))
  const stripGeometry = new THREE.PlaneGeometry(0.025, 1)
  stripGeometry.translate(0, 0.5, 0)
  const stripMaterial = lit.add(new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(0.8) }))
  const uprights: THREE.Mesh[] = []
  const strips: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    const upright = new THREE.Mesh(uprightGeometry, uprightMaterial)
    upright.position.copy(at(spec.barS + 0.15, spec.centre + side * gap))
    const strip = new THREE.Mesh(stripGeometry, stripMaterial)
    strip.position.copy(upright.position).add(new THREE.Vector3(0, 0, 0.05))
    group.add(upright, strip)
    uprights.push(upright)
    strips.push(strip)
  }
  disposables.push(uprightGeometry, stripGeometry)

  // The bar: striped, bright. The ghost bar: your rival's height, translucent white.
  const barGeometry = new THREE.CylinderGeometry(0.02, 0.02, barLength, 10)
  barGeometry.rotateZ(Math.PI / 2)
  const barTexture = stripedBarTexture()
  const barMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3), map: barTexture })
  const bar = new THREE.Mesh(barGeometry, barMaterial)
  const ghostMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
  const ghost = new THREE.Mesh(barGeometry, ghostMaterial)
  ghost.renderOrder = 8
  group.add(bar, ghost)
  disposables.push(barGeometry, barTexture, barMaterial, ghostMaterial)
  const barHome = at(spec.barS, spec.centre)

  let height = 5
  return {
    /** The bar's height; the uprights grow to hold it */
    setHeight(next: number) {
      height = next
      for (const upright of uprights) upright.scale.y = Math.max(minUpright, next + 0.7)
      for (const strip of strips) strip.scale.y = Math.max(minUpright, next + 0.7)
    },
    /**
     * Each frame: the light level, the box's glow, and the bar. `knocked` is seconds since you hit
     * the bar (negative: not yet, or never).
     */
    update(light: number, boxGlow: number, knocked: number) {
      lit.set(light)
      boxLineMaterial.color.copy(NEON).multiplyScalar(0.5 + boxGlow)
      barMaterial.color.setScalar(0.4 + light)
      if (knocked < 0) {
        bar.position.set(barHome.x, height, barHome.z)
        bar.rotation.set(0, 0, 0)
      } else {
        // Off the pegs: it drops, tumbling a little, and comes to rest on the mat beyond
        const fall = Math.min(height - matTop - 0.03, 0.5 * 7.5 * knocked * knocked)
        const done = fall >= height - matTop - 0.03
        bar.position.set(barHome.x + Math.sin(knocked * 3) * 0.06, height - fall, barHome.z - Math.min(0.8, knocked * 1.1))
        bar.rotation.set(0, done ? 0.18 : knocked * 0.4, done ? 0.05 : Math.sin(knocked * 9) * 0.12)
      }
    },
    /** Your rival's height as a ghost bar (or nothing) */
    setGhost(mark: number | null, opacity: number) {
      ghost.visible = mark !== null && opacity > 0.01
      if (mark !== null) ghost.position.set(barHome.x, mark, barHome.z + 0.02)
      ghostMaterial.opacity = opacity * 0.55
    },
    barPoint: barHome,
    uprightGap: gap,
    matTop,
    dispose() {
      scene.remove(group)
      for (const thing of disposables) thing.dispose()
    },
  }
}

function netTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = 'rgba(220,255,200,0.9)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(128, 128)
  ctx.moveTo(128, 0)
  ctx.lineTo(0, 128)
  ctx.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  return texture
}

export type CircleKind = 'discus' | 'shot' | 'hammer'

export interface CircleSpec {
  /** The circle's centre, along the walk */
  s: number
  centre: number
  kind: CircleKind
}

/** The circle's radius: 2.5 m across for the discus, 2.135 m for the shot and the hammer */
export const circleRadius = (kind: CircleKind) => (kind === 'discus' ? 1.25 : 1.0675)
const CAGE_R = 3.3
/** The hammer's cage stands taller, and wraps further round */
const CAGE_H = { discus: 4.6, hammer: 7, shot: 0 }
const CAGE_ANGLES = {
  discus: [50, 78, 106, 134, 162, 198, 226, 254, 282, 310],
  hammer: [38, 66, 94, 122, 150, 162, 198, 210, 238, 266, 294, 322],
  shot: [],
}

/**
 * The circle, the cage around it (open to the field, with a gap at the back to walk in; the shot has
 * none, but a stop board along the front) and what you throw
 */
export function createCircleRig(scene: THREE.Scene, layout: TrackLayout, spec: CircleSpec) {
  const CIRCLE_R = circleRadius(spec.kind)
  const cageH = CAGE_H[spec.kind]
  const lit = new Lit()
  const disposables: Disposable[] = [lit]
  const group = new THREE.Group()
  scene.add(group)
  const p = layout.at(spec.s, spec.centre)
  const centre = new THREE.Vector3(p.x, 0, p.z)
  /** A point on a ring round the circle, `angle` from straight down the field (positive: to the left) */
  const around = (angle: number, radius: number, y = 0) => new THREE.Vector3(centre.x - Math.sin(angle) * radius, y, centre.z - Math.cos(angle) * radius)

  // Concrete and a white rim
  const padGeometry = new THREE.CircleGeometry(CIRCLE_R, 48)
  padGeometry.rotateX(-Math.PI / 2)
  const padMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x1b1d1b }))
  const pad = new THREE.Mesh(padGeometry, padMaterial)
  pad.position.copy(centre).setY(0.012)
  const rimGeometry = new THREE.RingGeometry(CIRCLE_R, CIRCLE_R + 0.05, 64)
  rimGeometry.rotateX(-Math.PI / 2)
  const rimMaterial = lit.add(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.2, 1.2) }))
  const rim = new THREE.Mesh(rimGeometry, rimMaterial)
  rim.position.copy(centre).setY(0.016)
  group.add(pad, rim)
  disposables.push(padGeometry, rimGeometry)

  // The shot's stop board: a raised white arc round the front of the circle
  if (spec.kind === 'shot') {
    const span = 1.21 / CIRCLE_R
    const boardGeometry = new THREE.CylinderGeometry(CIRCLE_R + 0.06, CIRCLE_R + 0.06, 0.1, 24, 1, true, Math.PI - span / 2, span)
    boardGeometry.translate(0, 0.05, 0)
    const boardTop = new THREE.RingGeometry(CIRCLE_R + 0.005, CIRCLE_R + 0.115, 24, 1, Math.PI / 2 - span / 2, span)
    boardTop.rotateX(-Math.PI / 2)
    boardTop.translate(0, 0.1, 0)
    const boardMaterial = lit.add(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.15, 1.15), side: THREE.DoubleSide }))
    const board = new THREE.Mesh(boardGeometry, boardMaterial)
    const top = new THREE.Mesh(boardTop, boardMaterial)
    board.position.copy(centre)
    top.position.copy(centre)
    group.add(board, top)
    disposables.push(boardGeometry, boardTop)
  }

  // The cage: poles round the back and sides, netting between them, a neon line along the top
  const poleAngles = CAGE_ANGLES[spec.kind].map((deg) => (deg * Math.PI) / 180)
  const poleGeometry = new THREE.CylinderGeometry(0.05, 0.05, cageH || 1, 8)
  poleGeometry.translate(0, (cageH || 1) / 2, 0)
  const poleMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x3a3f3a }))
  for (const angle of poleAngles) {
    const pole = new THREE.Mesh(poleGeometry, poleMaterial)
    pole.position.copy(around(angle, CAGE_R))
    group.add(pole)
  }
  const net = netTexture()
  const netMaterial = new THREE.MeshBasicMaterial({
    map: net,
    color: new THREE.Color(0.75, 0.85, 0.75),
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const netBase = netMaterial.color.clone()
  const topPoints: THREE.Vector3[] = []
  for (let i = 0; i < poleAngles.length - 1; i++) {
    const a = poleAngles[i]!
    const b = poleAngles[i + 1]!
    if (b - a > 0.6) continue // the way in, at the back
    const from = around(a, CAGE_R)
    const to = around(b, CAGE_R)
    const width = from.distanceTo(to)
    const geometry = new THREE.PlaneGeometry(width, cageH)
    const uv = geometry.attributes.uv as THREE.BufferAttribute
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * width * 3, uv.getY(k) * cageH * 3)
    disposables.push(geometry)
    const panel = new THREE.Mesh(geometry, netMaterial)
    panel.position.set((from.x + to.x) / 2, cageH / 2, (from.z + to.z) / 2)
    panel.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x)
    panel.renderOrder = 7
    group.add(panel)
    topPoints.push(from.clone().setY(cageH), to.clone().setY(cageH))
  }
  const topGeometry = new THREE.BufferGeometry().setFromPoints(topPoints)
  const topMaterial = lit.add(new THREE.LineBasicMaterial({ color: NEON.clone().multiplyScalar(0.9) }))
  group.add(new THREE.LineSegments(topGeometry, topMaterial))
  disposables.push(poleGeometry, net, netMaterial, topGeometry)

  // What you throw. The discus: a dark metal plate, a neon rim, a bright hub. The shot and the
  // hammer's head: a dark metal ball with a neon band round it (the hammer's on a glowing wire).
  const implement = new THREE.Group()
  const darkMaterial = new THREE.MeshBasicMaterial({ color: 0x2a2d2a, transparent: true })
  const glowMaterial = new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(1.4), transparent: true })
  const hubMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.1, 1.1), transparent: true })
  disposables.push(darkMaterial, glowMaterial, hubMaterial)
  if (spec.kind === 'discus') {
    const plateGeometry = new THREE.CylinderGeometry(0.11, 0.11, 0.04, 32)
    const rimDiscGeometry = new THREE.TorusGeometry(0.108, 0.011, 8, 40)
    rimDiscGeometry.rotateX(Math.PI / 2)
    const hubGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.046, 20)
    implement.add(new THREE.Mesh(plateGeometry, darkMaterial), new THREE.Mesh(rimDiscGeometry, glowMaterial), new THREE.Mesh(hubGeometry, hubMaterial))
    disposables.push(plateGeometry, rimDiscGeometry, hubGeometry)
  } else {
    const radius = spec.kind === 'shot' ? 0.06 : 0.055
    const ballGeometry = new THREE.SphereGeometry(radius, 24, 16)
    const bandGeometry = new THREE.TorusGeometry(radius * 1.01, radius * 0.14, 8, 40)
    bandGeometry.rotateX(Math.PI / 2)
    // Polished steel: light enough to read as a ball against the night, the band keeps it neon
    implement.add(new THREE.Mesh(ballGeometry, hubMaterial), new THREE.Mesh(bandGeometry, glowMaterial))
    disposables.push(ballGeometry, bandGeometry)
  }
  implement.renderOrder = 9
  scene.add(implement)

  // The hammer's wire and grip: a line from your hands to the ball, set each frame
  const wireGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
  const wireMaterial = new THREE.LineBasicMaterial({ color: new THREE.Color(0.9, 1.1, 0.8), transparent: true })
  const wire = new THREE.Line(wireGeometry, wireMaterial)
  wire.frustumCulled = false
  wire.renderOrder = 9
  if (spec.kind === 'hammer') scene.add(wire)
  disposables.push(wireGeometry, wireMaterial)

  return {
    centre,
    around,
    radius: CIRCLE_R,
    implement,
    setLight(level: number) {
      lit.set(level)
      netMaterial.color.copy(netBase).multiplyScalar(level)
    },
    setImplementOpacity(opacity: number) {
      darkMaterial.opacity = opacity
      glowMaterial.opacity = opacity
      hubMaterial.opacity = opacity
      wireMaterial.opacity = opacity
    },
    /** The hammer's wire, from the grip to the ball */
    setWire(from: THREE.Vector3, to: THREE.Vector3) {
      const positions = wireGeometry.attributes.position as THREE.BufferAttribute
      positions.setXYZ(0, from.x, from.y, from.z)
      positions.setXYZ(1, to.x, to.y, to.z)
      positions.needsUpdate = true
    },
    dispose() {
      scene.remove(group, implement, wire)
      for (const thing of disposables) thing.dispose()
    },
  }
}
