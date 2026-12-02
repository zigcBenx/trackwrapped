import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'

/** Screen effects a scene asks for on a given frame */
export interface FrameFx {
  /** White flash added on top, 0..1 */
  flash: number
  /** Radial zoom blur amount, ~0..0.08 */
  zoomBlur: number
  /** Chromatic aberration, ~0..0.01 */
  aberration: number
  bloom: number
  /** Colour grade: -1 drains the frame to cold grey (only reds survive), +1 lifts and saturates */
  mood?: number
}

/** A discipline intro: a scene that renders deterministically for any time t (seconds) */
export interface IntroScene {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** Time at which the intro has settled on its final frame */
  duration: number
  update(t: number): FrameFx
  resize(width: number, height: number): void
  dispose(): void
}

/** A pre-race call shown over the scene, e.g. "ON YOUR MARKS" */
export interface IntroCall {
  text: string
  at: number
  until: number
}

/** An intro scene plus the text beats the overlay shows on top of it */
export interface DisciplineScene extends IntroScene {
  calls: IntroCall[]
  /** When the title card starts appearing */
  titleAt: number
}

const gradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uFlash: { value: 0 },
    uMood: { value: 0 },
    uZoom: { value: 0 },
    uAberr: { value: 0 },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uFlash;
    uniform float uMood;
    uniform float uZoom;
    uniform float uAberr;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 sampleSplit(vec2 uv, vec2 dir) {
      return vec3(
        texture2D(tDiffuse, uv + dir * uAberr).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv - dir * uAberr).b
      );
    }

    void main() {
      vec2 dir = vUv - 0.5;
      vec3 col = vec3(0.0);
      // Radial zoom blur toward the vanishing point for the sprint
      for (int i = 0; i < 8; i++) {
        float s = 1.0 - uZoom * float(i) / 7.0;
        col += sampleSplit(0.5 + dir * s, dir);
      }
      col /= 8.0;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      if (uMood < 0.0) {
        // The lows: colour drains to a cold grey, except anything red
        float red = smoothstep(0.04, 0.2, col.r - max(col.g, col.b));
        float drain = -uMood * (1.0 - red);
        col = mix(col, vec3(luma) * vec3(0.86, 0.93, 1.06), drain * 0.9);
        col *= 1.0 + uMood * 0.38;
      } else {
        // The highs: richer colour, no extra brightness (that would bloom the text away)
        col = mix(vec3(luma), col, 1.0 + uMood * 0.3);
      }

      float vignette = smoothstep(0.95, 0.25, length(dir * vec2(1.0, 0.85)));
      col *= mix(0.35 + min(uMood, 0.0) * 0.2, 1.0, vignette);

      col += uFlash * vec3(0.92, 1.0, 0.88);

      float grain = hash(vUv * uResolution + fract(uTime * 7.31) * 100.0) - 0.5;
      col += grain * 0.035;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

// Bloom spreads every pixel over a wide area, so a single NaN/Inf pixel (a GPU pow() of a
// tiny negative, a half-float overflow) turns into flickering black blocks. Zero them first.
const sanitizeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: gradeShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = any(notEqual(c, c)) || any(greaterThan(abs(c), vec4(6.0e4)));
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : c;
    }
  `,
}

export interface IntroPlayer {
  /** Restart from black */
  play(): void
  /** Jump to time t (seconds). Seeking past the duration shows the settled frame */
  seek(t: number): void
  /** Hold the frame at time t; null resumes playback from there */
  freeze(t: number | null): void
  /** Playback speed: 1 is real time, 0.3 bullet time, 0 holds */
  setRate(rate: number): void
  /** A copy of the next rendered frame */
  snapshot(): Promise<HTMLCanvasElement>
  /** Stop drawing frames (true) to free the phone for other work, or start again (false) */
  hold(on: boolean): void
  readonly time: number
  dispose(): void
}

/** The softest the scene gets on a struggling phone (in device pixels per CSS pixel) */
const MIN_RATIO = 0.75
const QUALITY_KEY = 'tw-quality'
function readQuality() {
  try {
    const value = Number.parseFloat(localStorage.getItem(QUALITY_KEY) ?? '')
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}
function writeQuality(value: number) {
  try {
    localStorage.setItem(QUALITY_KEY, String(value))
  } catch {
    // Private mode: the phone just finds its level again next time
  }
}

/**
 * Renders an IntroScene into a canvas with neon bloom and a cinematic grade.
 * The clock only drives `t`; the scene decides what the world looks like at that time.
 */
export function createIntroPlayer(
  canvas: HTMLCanvasElement,
  intro: IntroScene,
  onFrame?: (t: number) => void,
): IntroPlayer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.setClearColor(0x000000, 1)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(intro.scene, intro.camera))
  composer.addPass(new ShaderPass(sanitizeShader))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.0, 0.7)
  // Weight the bloom toward its finest mips: the glow hugs the neon instead of tinting the whole frame
  const bloomFactors = bloom.compositeMaterial.uniforms.bloomFactors!.value as number[]
  bloomFactors.splice(0, bloomFactors.length, 1.0, 0.55, 0.22, 0.08, 0.03)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const grade = new ShaderPass(gradeShader)
  composer.addPass(grade)

  // Resolution follows the phone: sharp where it keeps up, softer (and smooth) where it doesn't.
  // The level a phone settles on is remembered, so the next run starts there.
  const maxRatio = Math.min(window.devicePixelRatio || 1, 2)
  let ratio = Math.max(MIN_RATIO, Math.min(maxRatio, readQuality() ?? maxRatio))

  function resize() {
    const width = canvas.clientWidth || window.innerWidth
    const height = canvas.clientHeight || window.innerHeight
    const pixelRatio = ratio
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    composer.setPixelRatio(pixelRatio)
    composer.setSize(width, height)
    // Bloom at reduced resolution: it is blurry anyway and this keeps phones smooth
    bloom.resolution.set(width / 2, height / 2)
    grade.uniforms.uResolution!.value.set(width * pixelRatio, height * pixelRatio)
    intro.resize(width, height)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  // Compile every shader now, not the first time each thing comes into view mid-run
  renderer.compile(intro.scene, intro.camera)

  // Frame times in the first seconds at full speed (the stadium lighting up, the walk to the blocks):
  // if the typical frame misses ~48fps, step the resolution down, at most twice, then leave it alone
  // for the rest of the run. Resizing mid-race (or in bullet time) is never worth the risk of a hitch.
  // A step that doesn't make frames faster (the phone is busy elsewhere, not drawing) is undone.
  const LEVELS = [2, 1.5, 1, 0.75].filter((level) => level < maxRatio)
  const samples: number[] = []
  let warmup = 60
  /** Frames left in which a decision may still be made */
  let budget = 600
  let steps = 0
  let before: { ratio: number; typical: number } | null = null
  function adapt(dtMs: number) {
    if (budget <= 0) return
    // Only at full speed, and not on one-off stalls (a tab switch, a card printing)
    if (rate !== 1 || frozenAt !== null || dtMs > 150) return
    budget--
    if (warmup > 0) {
      warmup--
      return
    }
    samples.push(dtMs)
    if (samples.length < 40) return
    samples.sort((a, b) => a - b)
    const typical = samples[samples.length >> 1]!
    samples.length = 0
    if (before && typical > before.typical * 0.88) {
      ratio = before.ratio
      budget = 0
      writeQuality(ratio)
      resize()
      return
    }
    const next = LEVELS.find((level) => level < ratio - 0.01)
    if (typical <= 21 || next === undefined || steps >= 2) {
      before = null
      if (steps) budget = 0
      return
    }
    before = { ratio, typical }
    ratio = next
    steps++
    writeQuality(ratio)
    resize()
    // Give the new size a moment before judging it
    warmup = 20
  }

  // Time accumulates at `rate`, so interactive scenes can play in bullet time or hold a moment
  let time = 0
  let rate = 1
  let last = performance.now()
  let frame = 0
  let frozenAt: number | null = null
  let snapshotRequest: ((canvas: HTMLCanvasElement) => void) | null = null

  function render() {
    const now = performance.now()
    const rawMs = now - last
    const dt = Math.min(rawMs / 1000, 0.1)
    last = now
    adapt(rawMs)
    if (frozenAt === null) time += dt * rate
    else time = frozenAt

    const fx = intro.update(time)
    // Motion blur only makes sense while time is actually flowing
    const motion = frozenAt === null ? Math.min(1, rate * 1.2) : 1
    bloom.strength = fx.bloom
    grade.uniforms.uFlash!.value = fx.flash
    grade.uniforms.uMood!.value = Math.max(-1, Math.min(1, fx.mood ?? 0))
    grade.uniforms.uZoom!.value = fx.zoomBlur * motion
    grade.uniforms.uAberr!.value = fx.aberration * motion
    grade.uniforms.uTime!.value = time
    composer.render()

    // Copy right after rendering, while the WebGL drawing buffer is still valid
    if (snapshotRequest) {
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      copy.getContext('2d')!.drawImage(canvas, 0, 0)
      snapshotRequest(copy)
      snapshotRequest = null
    }

    onFrame?.(time)
    frame = requestAnimationFrame(render)
  }
  frame = requestAnimationFrame(render)

  return {
    play() {
      frozenAt = null
      rate = 1
      time = 0
    },
    seek(t: number) {
      time = t
      if (frozenAt !== null) frozenAt = t
    },
    freeze(t: number | null) {
      frozenAt = t
      if (t !== null) time = t
    },
    setRate(next: number) {
      rate = next
    },
    snapshot() {
      return new Promise<HTMLCanvasElement>((resolve) => (snapshotRequest = resolve))
    },
    hold(on: boolean) {
      cancelAnimationFrame(frame)
      if (on) return
      last = performance.now()
      frame = requestAnimationFrame(render)
    },
    get time() {
      return time
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      intro.dispose()
      composer.dispose()
      renderer.dispose()
    },
  }
}
