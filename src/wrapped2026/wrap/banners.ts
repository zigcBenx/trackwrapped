import * as THREE from 'three'
import { drawLogo, drawMark } from '../brand/logo'
import type { TrackLayout } from '../intro/stadium/layout'
import { STAND_HIGH } from '../intro/stadium/stadium'
import { hash } from '../intro/math'
import { NEON_CSS } from './draw'
import type { CrowdStand } from './crowd'

/*
 * TrackWrapped flags on tall poles along the top of the stands. The wind blows out of the stadium,
 * so the cloth faces down the track, towards the camera.
 * One instanced cloth (a subdivided plane rippled in the vertex shader) and one instanced pole.
 */

const FLAG_W = 6.4
const FLAG_H = 3.8
const POLE = 9
const EVERY = 24

/** The cloth: black, the T⚡W mark big, the wordmark under it, a neon hem */
export function drawLogoFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  const cloth = ctx.createLinearGradient(x, y, x, y + h)
  cloth.addColorStop(0, '#141414')
  cloth.addColorStop(1, '#050505')
  ctx.fillStyle = cloth
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = NEON_CSS
  ctx.fillRect(x, y + h * 0.9, w, h * 0.1)
  const markH = h * 0.46
  drawMark(ctx, x + w / 2 - (markH * 259) / 200 / 2, y + h * 0.1, markH)
  drawLogo(ctx, x + w / 2, y + h * 0.72, h * 0.2, { align: 'center', show: 'word', plate: false })
  ctx.restore()
}

function flagTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 600
  drawLogoFlag(canvas.getContext('2d')!, 0, 0, canvas.width, canvas.height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const vertexShader = /* glsl */ `
  attribute vec3 aTop;
  attribute vec2 aDir;
  attribute float aSeed;
  uniform float uClock;
  varying vec2 vUv;
  varying float vShade;

  void main() {
    // position.xy in -0.5..0.5: u along the cloth from the pole, v up
    float u = position.x + 0.5;
    float v = position.y + 0.5;
    float phase = uClock * 3.2 - u * 6.5 + aSeed * 20.0;
    vec3 along = vec3(aDir.x, 0.0, aDir.y);
    vec3 side = vec3(-aDir.y, 0.0, aDir.x);
    vec3 p = aTop
      + along * u * ${FLAG_W.toFixed(2)}
      + vec3(0.0, (v - 1.0) * ${FLAG_H.toFixed(2)} - u * u * 0.35, 0.0)
      + side * sin(phase) * 0.38 * u;
    vUv = uv;
    // The folds catch the light unevenly
    vShade = 0.72 + 0.28 * cos(phase);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vShade *= exp(-pow(0.0085 * length(mv.xyz), 2.0));
    gl_Position = projectionMatrix * mv;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uCloth;
  uniform float uLight;
  varying vec2 vUv;
  varying float vShade;

  void main() {
    // Seen from behind, the print shows through mirrored, like real cloth
    vec2 uv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
    vec3 color = texture2D(uCloth, uv).rgb;
    gl_FragColor = vec4(color * vShade * (0.25 + 0.85 * uLight), 1.0);
  }
`

export function createBanners(scene: THREE.Scene, layout: TrackLayout, stands: CrowdStand[]) {
  const tops: number[] = []
  const dirs: number[] = []
  const seeds: number[] = []
  const poles: THREE.Matrix4[] = []
  let n = 0
  for (const stand of stands) {
    const sign = Math.sign(stand.outer - stand.inner)
    // Along the back edge, clear of the ends
    for (let s = stand.from + EVERY * 0.6; s < stand.to - 6; s += EVERY) {
      const base = layout.at(s, stand.outer - sign * 0.4)
      const ahead = layout.at(s + 1, stand.outer - sign * 0.4)
      const inside = layout.at(s, stand.inner)
      // Mostly outwards, a little down the track: faces the camera, still reads as wind
      const tx = ahead.x - base.x
      const tz = ahead.z - base.z
      const ox = base.x - inside.x
      const oz = base.z - inside.z
      const ol = Math.hypot(ox, oz) || 1
      const tl = Math.hypot(tx, tz) || 1
      const dx = (ox / ol) * 0.9 + (tx / tl) * 0.35
      const dz = (oz / ol) * 0.9 + (tz / tl) * 0.35
      const len = Math.hypot(dx, dz) || 1
      tops.push(base.x, STAND_HIGH + POLE, base.z)
      dirs.push(dx / len, dz / len)
      seeds.push(hash(++n * 3.1))
      poles.push(new THREE.Matrix4().makeTranslation(base.x, STAND_HIGH + POLE / 2, base.z))
    }
  }

  const cloth = new THREE.PlaneGeometry(1, 1, 18, 4)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = cloth.index
  geometry.setAttribute('position', cloth.getAttribute('position'))
  geometry.setAttribute('uv', cloth.getAttribute('uv'))
  geometry.setAttribute('aTop', new THREE.InstancedBufferAttribute(new Float32Array(tops), 3))
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dirs), 2))
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1))
  geometry.instanceCount = seeds.length

  const texture = flagTexture()
  const uniforms = { uCloth: { value: texture }, uClock: { value: 0 }, uLight: { value: 0 } }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide })
  const flags = new THREE.Mesh(geometry, material)
  flags.frustumCulled = false
  scene.add(flags)

  const poleGeometry = new THREE.CylinderGeometry(0.09, 0.12, POLE, 6)
  const poleMaterial = new THREE.MeshBasicMaterial({ color: 0x2a2a2a })
  const poleMesh = new THREE.InstancedMesh(poleGeometry, poleMaterial, Math.max(1, poles.length))
  poles.forEach((matrix, i) => poleMesh.setMatrixAt(i, matrix))
  poleMesh.count = poles.length
  scene.add(poleMesh)

  return {
    count: seeds.length,
    set(clock: number, light: number) {
      uniforms.uClock.value = clock
      uniforms.uLight.value = light
      poleMaterial.color.setScalar(0.04 + light * 0.12)
    },
    dispose() {
      scene.remove(flags, poleMesh)
      cloth.dispose()
      geometry.dispose()
      material.dispose()
      texture.dispose()
      poleGeometry.dispose()
      poleMaterial.dispose()
    },
  }
}
