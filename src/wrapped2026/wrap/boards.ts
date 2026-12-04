import * as THREE from 'three'
import { drawLogo } from '../brand/logo'
import type { TrackLayout } from '../intro/stadium/layout'
import type { CrowdStand } from './crowd'
import { NEON_CSS } from './draw'
import { SEASON } from '../config/season'
import { drawPartnerLogo, type Partner } from './partner'

/*
 * LED advertising boards along the front of the stands, as in a real stadium: a low glowing strip
 * between the track and the first row, the partner's logo alternating with TrackWrapped. Every few
 * seconds the whole ring slides on one panel, the way the real ones rotate their adverts.
 * One mesh per stand, a ribbon that follows the track round the bends.
 */

/** A panel's length along the track, metres: short, so the logo fills it as on the real boards */
const PANEL = 4.5
/** Taller than the real ones (about 0.9 m): on a phone they're only a few pixels otherwise */
const HEIGHT = 1.3
/** In front of the stands' first row, towards the track (2.5 m off the outside lane) */
const GAP = 4.5
/** The row across the far end, behind the finish: taller, it's seen head on for the whole race */
const END_HEIGHT = 1.9
/** Seconds each panel shows before the boards roll on */
const HOLD = 4.2
const ROLL = 0.55

const PX_W = 1400
const PX_H = Math.round((PX_W * HEIGHT) / PANEL)

function boardTexture(partner: Partner) {
  const canvas = document.createElement('canvas')
  canvas.width = PX_W * 2
  canvas.height = PX_H
  const ctx = canvas.getContext('2d')!
  const panel = (x: number, accent: string, draw: () => void) => {
    const shade = ctx.createLinearGradient(0, 0, 0, PX_H)
    shade.addColorStop(0, '#0c0c0c')
    shade.addColorStop(1, '#020202')
    ctx.fillStyle = shade
    ctx.fillRect(x, 0, PX_W, PX_H)
    // Trim top and bottom in the brand's colour
    ctx.fillStyle = accent
    ctx.fillRect(x, 0, PX_W, PX_H * 0.05)
    ctx.fillRect(x, PX_H * 0.95, PX_W, PX_H * 0.05)
    draw()
    // The seam between two panels
    ctx.fillStyle = '#000'
    ctx.fillRect(x, 0, 4, PX_H)
  }
  panel(0, partner.accent, () => drawPartnerLogo(ctx, partner.logo, PX_W / 2, PX_H / 2, PX_W * 0.8, PX_H * 0.7))
  panel(PX_W, NEON_CSS, () => drawLogo(ctx, PX_W * 1.5, PX_H * 0.52, PX_H * 0.5, { align: 'center', plate: false }))
  // LED rows: faint dark lines, so it reads as a screen rather than a printed sign
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  for (let y = 0; y < PX_H; y += 4) ctx.fillRect(0, y, canvas.width, 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

/** A standing ribbon through these ground points, the texture running along u (one period per 2 panels) */
function ribbon(points: Array<{ x: number; z: number; u: number }>, height: number) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  points.forEach((p, i) => {
    positions.push(p.x, 0.04, p.z, p.x, 0.04 + height, p.z)
    uvs.push(p.u, 0, p.u, 1)
    if (i > 0) {
      const a = (i - 1) * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

/** Along the front of a stand, reading left to right as seen from the track */
function standRibbon(layout: TrackLayout, stand: CrowdStand) {
  const sign = Math.sign(stand.outer - stand.inner) || 1
  const d = stand.inner - sign * GAP
  const points: Array<{ x: number; z: number; u: number }> = []
  for (let s = stand.from; s <= stand.to + 1e-6; s += 1) {
    const p = layout.at(s, d)
    // The boards right of the running direction read against it
    points.push({ x: p.x, z: p.z, u: (-sign * (s - stand.from)) / (PANEL * 2) })
  }
  return ribbon(points, HEIGHT)
}

/** Across the track at s, from d0 to d1, facing back down the track */
function endRibbon(layout: TrackLayout, s: number, d0: number, d1: number) {
  const points: Array<{ x: number; z: number; u: number }> = []
  // Scaled with the height, so the panels keep their shape
  const period = PANEL * 2 * (END_HEIGHT / HEIGHT)
  // Centred: a panel's middle on the middle of the track
  const mid = (d0 + d1) / 2
  for (let d = d0; d <= d1 + 1e-6; d += 0.5) {
    const p = layout.at(s, d)
    points.push({ x: p.x, z: p.z, u: (d - mid) / period + 0.25 })
  }
  return ribbon(points, END_HEIGHT)
}

// ---- The big screen

const SCREEN_W = 24
const SCREEN_H = 10.5

/** The partner's logo, big, on the stadium's video screen */
function screenTexture(partner: Partner) {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = Math.round((1600 * SCREEN_H) / SCREEN_W)
  const ctx = canvas.getContext('2d')!
  const { width: w, height: h } = canvas
  const bg = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.6)
  bg.addColorStop(0, '#161616')
  bg.addColorStop(1, '#030303')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  drawPartnerLogo(ctx, partner.logo, w / 2, h * 0.44, w * 0.78, h * 0.56)
  // A strip along the bottom, like the broadcast graphics on the real screens
  ctx.fillStyle = partner.accent
  ctx.fillRect(0, h * 0.84, w, h * 0.16)
  ctx.fillStyle = '#000'
  ctx.font = `900 ${Math.round(h * 0.075)}px 'Archivo', sans-serif`
  ctx.letterSpacing = `${Math.round(h * 0.02)}px`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${partner.role.toUpperCase()}  ·  TRACKWRAPPED ${SEASON}`, w / 2, h * 0.92 + 1)
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/**
 * end: a row of boards across the far end, behind the finish (straight races only: on the oval
 * that's the stands, and the javelin flies through it).
 * screen: the video screen high over the far end, in the middle of the frame for the whole race,
 * so it reads even on a phone where the boards along the sides are a few pixels tall.
 */
export function createBoards(
  scene: THREE.Scene,
  layout: TrackLayout,
  stands: CrowdStand[],
  partner: Partner,
  end?: { s: number; from: number; to: number },
  screen?: { s: number; d: number; y: number },
) {
  const texture = boardTexture(partner)
  // Self-lit, a touch under full so the logo stays sharp through the bloom; and LED cuts through the
  // haze, so no fog: the whole ring glows, down to the far end
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, fog: false })
  const geometries = stands.map((stand) => standRibbon(layout, stand))
  if (end) geometries.push(endRibbon(layout, end.s, end.from, end.to))
  const meshes: THREE.Object3D[] = geometries.map((geometry) => {
    const mesh = new THREE.Mesh(geometry, material)
    scene.add(mesh)
    return mesh
  })

  let screenMaterial: THREE.MeshBasicMaterial | null = null
  const screenTextureMap = screen ? screenTexture(partner) : null
  if (screen && screenTextureMap) {
    const at = layout.at(screen.s, screen.d)
    const group = new THREE.Group()
    group.position.set(at.x, screen.y, at.z)
    // Facing back down the track, towards the runners
    group.rotation.y = Math.atan2(-at.fx, -at.fz)
    screenMaterial = new THREE.MeshBasicMaterial({ map: screenTextureMap, fog: false })
    const face = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), screenMaterial)
    face.position.set(0, SCREEN_H / 2, 0.36)
    const housing = new THREE.Mesh(new THREE.BoxGeometry(SCREEN_W + 0.8, SCREEN_H + 0.8, 0.6), new THREE.MeshBasicMaterial({ color: 0x050505 }))
    housing.position.set(0, SCREEN_H / 2, 0)
    group.add(face, housing)
    // Two legs down to the ground
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, screen.y, 0.7), housing.material)
      leg.position.set((side * SCREEN_W) / 3, -screen.y / 2, -0.2)
      group.add(leg)
    }
    scene.add(group)
    meshes.push(group)
  }

  return {
    /** clock: seconds of real time; light: the floodlights, 0..1 (LED boards glow before them) */
    set(clock: number, light: number) {
      const cycle = clock / (HOLD + ROLL)
      const into = (cycle % 1) * (HOLD + ROLL)
      const roll = THREE.MathUtils.smootherstep(into, HOLD, HOLD + ROLL)
      texture.offset.x = (Math.floor(cycle) + roll) * 0.5
      material.color.setScalar(0.62 + 0.26 * light)
      // The screen breathes a little, like a live picture
      screenMaterial?.color.setScalar(0.8 + 0.06 * Math.sin(clock * 2.1))
    },
    dispose() {
      for (const mesh of meshes) {
        scene.remove(mesh)
        mesh.traverse((object) => {
          if (object instanceof THREE.Mesh && object.geometry) object.geometry.dispose()
          if (object instanceof THREE.Mesh && object.material !== material && object.material !== screenMaterial) (object.material as THREE.Material).dispose()
        })
      }
      screenMaterial?.dispose()
      screenTextureMap?.dispose()
      for (const geometry of geometries) geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

export type Boards = ReturnType<typeof createBoards>
