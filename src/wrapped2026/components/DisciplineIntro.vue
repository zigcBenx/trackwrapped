<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { createIntroPlayer, type IntroCall, type IntroPlayer } from '../intro/engine'
import { resolveIntro } from '../intro/disciplines'
import { clamp01, easeOutCubic, easeOutExpo, fadeWindow, progress } from '../intro/math'
import { SEASON } from '../config/season'
import { ensureFonts } from '../wrap/draw'

const props = defineProps<{
  /** Slug, World Athletics name or code of the athlete's main discipline */
  discipline: string
  athleteName?: string
  /** Enables the tuning scrubber (hidden until you press T) */
  debug?: boolean
  /** Hold a single frame at this time (seconds), for screenshots and tuning */
  at?: number
}>()

const emit = defineEmits<{ complete: [] }>()

const intro = computed(() => resolveIntro(props.discipline))

// Long labels ("110MH", "LONG\nJUMP") shrink so the title still fits the screen
const titleScale = computed(() => {
  const lines = intro.value.label.split('\n')
  const longest = Math.max(...lines.map((line) => line.length))
  return Math.min(1, 4.2 / longest) * (lines.length > 1 ? 0.85 : 1)
})

const canvas = ref<HTMLCanvasElement>()
const callEls: HTMLElement[] = []
const eyebrow = ref<HTMLElement>()
const title = ref<HTMLElement>()
const subtitle = ref<HTMLElement>()
const tagline = ref<HTMLElement>()
const hint = ref<HTMLElement>()

const calls = shallowRef<IntroCall[]>([])
const duration = ref(0)
const scrub = ref(0)
const webglFailed = ref(false)
const done = ref(false)
const showTimeline = ref(false)

let player: IntroPlayer | null = null
let titleAt = 0

function style(el: HTMLElement | undefined, opacity: number, transform = '', blur = 0) {
  if (!el) return
  el.style.opacity = String(opacity)
  el.style.transform = transform
  el.style.filter = blur > 0.05 ? `blur(${blur}px)` : ''
}

function renderOverlay(t: number) {
  calls.value.forEach((call, i) => {
    // Short calls (a clap) snap in; long ones ("On your marks") fade
    const length = call.until - call.at
    const visible = fadeWindow(t, call.at, call.until, Math.min(0.25, length * 0.15), Math.min(0.08, length * 0.3))
    const spread = easeOutCubic(progress(t, call.at, call.at + Math.min(0.9, length * 1.5)))
    style(callEls[i], visible, `scale(${1.08 - spread * 0.08})`)
    callEls[i]?.style.setProperty('letter-spacing', `${0.5 - spread * 0.18}em`)
  })

  const appear = (offset: number, length = 0.45) => easeOutExpo(progress(t, titleAt + offset, titleAt + offset + length))
  const slam = appear(0.1, 0.5)
  style(eyebrow.value, appear(0), `translateY(${(1 - appear(0)) * 12}px)`)
  style(title.value, clamp01(slam * 1.6), `scale(${1.4 - slam * 0.4})`, (1 - slam) * 14)
  style(subtitle.value, appear(0.3), `translateY(${(1 - appear(0.3)) * 24}px)`, (1 - appear(0.3)) * 6)
  style(tagline.value, appear(0.6, 0.8), `translateY(${(1 - appear(0.6, 0.8)) * 10}px)`)
  style(hint.value, t < titleAt - 0.5 ? fadeWindow(t, 1.2, titleAt - 0.5, 0.8, 0.3) * 0.6 : 0)

  if (props.debug) scrub.value = Math.min(t, duration.value + 2)

  if (!done.value && t >= duration.value) {
    done.value = true
    emit('complete')
  }
}

function skip() {
  if (!player || props.at !== undefined || player.time >= titleAt) return
  player.seek(titleAt)
}

function replay() {
  done.value = false
  player?.play()
}

// Dragging the scrubber holds the frame; releasing plays on from there
function onScrub(event: Event) {
  player?.freeze(Number((event.target as HTMLInputElement).value))
}

function endScrub() {
  player?.freeze(null)
}

onMounted(async () => {
  // The lane numbers are painted into a texture, so the font must be ready first
  await ensureFonts()
  if (!canvas.value) return

  try {
    const scene = intro.value.create()
    calls.value = scene.calls
    titleAt = scene.titleAt
    duration.value = scene.duration
    player = createIntroPlayer(canvas.value, scene, renderOverlay)
  } catch (error) {
    console.error('Intro could not start WebGL', error)
    webglFailed.value = true
    done.value = true
    emit('complete')
    return
  }

  if (props.at !== undefined) player.freeze(props.at)
  else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) player.seek(duration.value)
})

function onKey(event: KeyboardEvent) {
  if (props.debug && event.key.toLowerCase() === 't') showTimeline.value = !showTimeline.value
}
window.addEventListener('keydown', onKey)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  player?.dispose()
})

defineExpose({ replay })
</script>

<template>
  <div class="intro" :class="{ fallback: webglFailed }" @click="skip">
    <canvas ref="canvas" class="stage" />

    <div class="calls" aria-live="polite">
      <p
        v-for="(call, i) in calls"
        :key="i"
        :ref="(el) => (callEls[i] = el as HTMLElement)"
        class="call" :class="{ big: call.text.length < 6 }">
        {{ call.text }}
      </p>
    </div>

    <header class="card">
      <p ref="eyebrow" class="eyebrow">TrackWrapped {{ SEASON }}</p>
      <h1 ref="title" class="title" :style="{ '--title-scale': titleScale }">{{ intro.label }}</h1>
      <p ref="subtitle" class="subtitle">Wrapped.</p>
      <p ref="tagline" class="tagline">
        <template v-if="athleteName">{{ athleteName }} · </template>{{ intro.tagline }}
      </p>
    </header>

    <p ref="hint" class="hint">Tap to skip</p>

    <div v-if="debug && showTimeline" class="debug" @click.stop>
      <input type="range" min="0" :max="duration + 2" step="0.01" :value="scrub" @input="onScrub" @change="endScrub" />
      <span>{{ scrub.toFixed(2) }}s</span>
      <button type="button" @click="replay">Replay</button>
    </div>
  </div>
</template>

<style scoped>
.intro {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #000;
  color: #fff;
  font-family: 'Archivo', system-ui, sans-serif;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.calls,
.card {
  position: absolute;
  left: 16px;
  right: 16px;
  text-align: center;
  pointer-events: none;
}

.calls {
  top: 24%;
}

.call {
  position: absolute;
  inset: 0 0 auto;
  margin: 0;
  opacity: 0;
  font-size: clamp(0.95rem, 3.6vw, 1.5rem);
  font-weight: 700;
  font-stretch: 125%;
  text-transform: uppercase;
  color: var(--color-neon);
  text-shadow: 0 0 18px rgba(125, 255, 30, 0.55);
  white-space: nowrap;
}

.call.big {
  font-size: clamp(2.2rem, 11vw, 4.5rem);
  font-weight: 900;
  color: #fff;
  text-shadow: 0 0 30px rgba(255, 255, 255, 0.25);
}

.card {
  top: 11%;
}

.eyebrow,
.title,
.subtitle,
.tagline {
  margin: 0;
  opacity: 0;
  will-change: transform, opacity, filter;
}

.eyebrow {
  font-size: clamp(0.75rem, 2.6vw, 1rem);
  font-weight: 600;
  font-stretch: 112%;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.title {
  margin-top: 0.15em;
  font-size: calc(var(--title-scale, 1) * clamp(4rem, min(27vw, 17vh), 12rem));
  white-space: pre-line;
  line-height: 0.9;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.04em;
  text-shadow: 0 6px 40px rgba(0, 0, 0, 0.6);
}

.subtitle {
  font-size: clamp(2.2rem, min(13vw, 8.5vh), 6rem);
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.03em;
  text-transform: uppercase;
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.45);
}

.tagline {
  margin-top: 1.1em;
  font-size: clamp(0.95rem, 3.6vw, 1.25rem);
  font-weight: 500;
  color: rgba(255, 255, 255, 0.88);
}

.hint {
  position: absolute;
  bottom: max(24px, env(safe-area-inset-bottom));
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
  font-size: 0.75rem;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.7);
  opacity: 0;
  pointer-events: none;
}

.fallback .eyebrow,
.fallback .title,
.fallback .subtitle,
.fallback .tagline {
  opacity: 1;
}

.debug {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 56px;
  display: flex;
  gap: 12px;
  align-items: center;
  font: 12px/1 ui-monospace, monospace;
  color: #aaa;
}

.debug input {
  flex: 1;
  min-width: 0;
  accent-color: var(--color-neon);
}

.debug button {
  padding: 6px 10px;
  font: inherit;
  color: #fff;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 6px;
}
</style>
