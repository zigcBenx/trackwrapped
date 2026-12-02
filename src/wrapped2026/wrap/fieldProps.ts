import * as THREE from 'three'
import { drawLogo } from '../brand/logo'
import type { TrackLayout } from '../intro/stadium/layout'
import { NEON } from '../intro/stadium/stadium'

/*
 * The kit the pole vault and the discus need on top of the stadium: the pole (it bends), the box,
 * the uprights, the bar and the mat; the circle, the cage and the discus.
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
  /** Back of the box: where the pole's tip stops */
  box: number
  /** Where the bar stands, along the runway */
  barS: number
  centre: number
}

export const MAT_TOP = 0.8
const BAR_LENGTH = 4.5
const UPRIGHT_GAP = 2.4

/** The box, the uprights, the bar (yours, and your rival's as a ghost) and the mat */
export function createVaultRig(scene: THREE.Scene, layout: TrackLayout, spec: VaultSpec) {
  const lit = new Lit()
  const disposables: Disposable[] = [lit]
  const group = new THREE.Group()
  scene.add(group)
  const at = (s: number, d: number, y = 0) => {
    const p = layout.at(s, d)
    return new THREE.Vector3(p.x, y, p.z)
  }

  // The box: a dark slot in the runway, outlined in neon, glowing brighter for the plant
  const boxGeometry = new THREE.PlaneGeometry(0.62, 1.0)
  boxGeometry.rotateX(-Math.PI / 2)
  const boxMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x050505 }))
  const box = new THREE.Mesh(boxGeometry, boxMaterial)
  box.position.copy(at(spec.box - 0.5, spec.centre, 0.014))
  const boxEdges = new THREE.EdgesGeometry(boxGeometry)
  const boxLineMaterial = new THREE.LineBasicMaterial({ color: NEON.clone(), transparent: true })
  const boxLine = new THREE.LineSegments(boxEdges, boxLineMaterial)
  boxLine.position.copy(box.position).add(new THREE.Vector3(0, 0.004, 0))
  group.add(box, boxLine)
  disposables.push(boxGeometry, boxEdges, boxLineMaterial)

  // The mat: a big dark block, neon edges, the logo on top
  const matDepth = 5.6
  const matWidth = 5.2
  const matGeometry = new THREE.BoxGeometry(matWidth, MAT_TOP, matDepth)
  const matMaterial = lit.add(new THREE.MeshBasicMaterial({ color: 0x0a1222 }))
  const mat = new THREE.Mesh(matGeometry, matMaterial)
  mat.position.copy(at(spec.box + matDepth / 2 + 0.05, spec.centre, MAT_TOP / 2))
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
  top.position.copy(mat.position).add(new THREE.Vector3(0, MAT_TOP / 2 + 0.004, 0))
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
    upright.position.copy(at(spec.barS + 0.15, spec.centre + side * UPRIGHT_GAP))
    const strip = new THREE.Mesh(stripGeometry, stripMaterial)
    strip.position.copy(upright.position).add(new THREE.Vector3(0, 0, 0.05))
    group.add(upright, strip)
    uprights.push(upright)
    strips.push(strip)
  }
  disposables.push(uprightGeometry, stripGeometry)

  // The bar: striped, bright. The ghost bar: your rival's height, translucent white.
  const barGeometry = new THREE.CylinderGeometry(0.02, 0.02, BAR_LENGTH, 10)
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
      for (const upright of uprights) upright.scale.y = Math.max(5.2, next + 0.7)
      for (const strip of strips) strip.scale.y = Math.max(5.2, next + 0.7)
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
        const fall = Math.min(height - MAT_TOP - 0.03, 0.5 * 7.5 * knocked * knocked)
        const done = fall >= height - MAT_TOP - 0.03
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
    uprightGap: UPRIGHT_GAP,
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

export interface DiscusSpec {
  /** The circle's centre, along the walk */
  s: number
  centre: number
}

export const CIRCLE_R = 1.25
const CAGE_R = 3.3
const CAGE_H = 4.6

/** The circle, the cage around it (open to the field, with a gap at the back to walk in) and the discus */
export function createDiscusRig(scene: THREE.Scene, layout: TrackLayout, spec: DiscusSpec) {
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

  // The cage: poles round the back and sides, netting between them, a neon line along the top
  const poleAngles = [50, 78, 106, 134, 162, 198, 226, 254, 282, 310].map((deg) => (deg * Math.PI) / 180)
  const poleGeometry = new THREE.CylinderGeometry(0.05, 0.05, CAGE_H, 8)
  poleGeometry.translate(0, CAGE_H / 2, 0)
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
    const geometry = new THREE.PlaneGeometry(width, CAGE_H)
    const uv = geometry.attributes.uv as THREE.BufferAttribute
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * width * 3, uv.getY(k) * CAGE_H * 3)
    disposables.push(geometry)
    const panel = new THREE.Mesh(geometry, netMaterial)
    panel.position.set((from.x + to.x) / 2, CAGE_H / 2, (from.z + to.z) / 2)
    panel.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x)
    panel.renderOrder = 7
    group.add(panel)
    topPoints.push(from.clone().setY(CAGE_H), to.clone().setY(CAGE_H))
  }
  const topGeometry = new THREE.BufferGeometry().setFromPoints(topPoints)
  const topMaterial = lit.add(new THREE.LineBasicMaterial({ color: NEON.clone().multiplyScalar(0.9) }))
  group.add(new THREE.LineSegments(topGeometry, topMaterial))
  disposables.push(poleGeometry, net, netMaterial, topGeometry)

  // The discus: a dark metal plate, a neon rim, a bright hub
  const discus = new THREE.Group()
  const plateGeometry = new THREE.CylinderGeometry(0.11, 0.11, 0.04, 32)
  const plateMaterial = new THREE.MeshBasicMaterial({ color: 0x2a2d2a, transparent: true })
  const rimDiscGeometry = new THREE.TorusGeometry(0.108, 0.011, 8, 40)
  rimDiscGeometry.rotateX(Math.PI / 2)
  const glowMaterial = new THREE.MeshBasicMaterial({ color: NEON.clone().multiplyScalar(1.4), transparent: true })
  const hubGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.046, 20)
  const hubMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.1, 1.1), transparent: true })
  discus.add(new THREE.Mesh(plateGeometry, plateMaterial), new THREE.Mesh(rimDiscGeometry, glowMaterial), new THREE.Mesh(hubGeometry, hubMaterial))
  discus.renderOrder = 9
  scene.add(discus)
  disposables.push(plateGeometry, plateMaterial, rimDiscGeometry, glowMaterial, hubGeometry, hubMaterial)

  return {
    centre,
    around,
    discus,
    setLight(level: number) {
      lit.set(level)
      netMaterial.color.copy(netBase).multiplyScalar(level)
    },
    setDiscusOpacity(opacity: number) {
      plateMaterial.opacity = opacity
      glowMaterial.opacity = opacity
      hubMaterial.opacity = opacity
    },
    dispose() {
      scene.remove(group, discus)
      for (const thing of disposables) thing.dispose()
    },
  }
}
