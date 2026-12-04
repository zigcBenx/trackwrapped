<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Guess } from '../wrap/guess'
import type { createStadiumAudio } from '../wrap/audio'
import markUrl from '../brand/tw-mark.png'
import TwLogo from './TwLogo.vue'
import CardBack from './CardBack.vue'
import { partner } from '../wrap/partner'

/*
 * Between the finish line and the deck, one action per screen:
 *   1. a quick guess: slide to how long (or how far) your whole season was, then the real number slides in
 *   2. your most badass photo, for the cards (or skip)
 *   3. a sealed TrackWrapped card pack: swipe across the top (or tap) to tear it, the cards rise out of
 *      it face down, and the top one flies into the deck, landing exactly on the deck's first card
 * The deck itself (in WrapRun) flips each card as you swipe to it. The cards print meanwhile, so these
 * screens also hide that wait.
 * Everything that moves is transform and opacity (Web Animations), so it stays smooth on a phone.
 */

const props = defineProps<{
  guess: Guess | null
  /** Cards in the whole deck (0 until it's known) */
  total: number
  season: string | number
  name: string
  event: string
  audio: ReturnType<typeof createStadiumAudio>
  /** The photo on the cards, as a small preview */
  photo: string | null
  photoBusy: boolean
  photoError: string
  /** Where the deck's first card sits on screen, for the landing */
  target: () => DOMRect | null
}>()
const emit = defineEmits<{ photo: [file: File]; pro: []; landed: [] }>()

type Stage = 'guess' | 'photo' | 'pack'
const stage = ref<Stage>(props.guess ? 'guess' : 'photo')
const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)
const timers: number[] = []
const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)))
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- 1. The guess

const g = props.guess
const step = g?.step ?? 1
const snap = (value: number) => Math.round(value / step) * step
const pick = ref(g ? snap(g.max * 0.3) : 0)
const locked = ref(false)
const counted = ref(0)
const truthAt = ref(0)
let countFrame = 0
let lastTick = -1
const pct = (value: number) => (g ? Math.min(100, Math.max(0, (value / g.max) * 100)) : 0)
const fmt = (value: number, decimals = 0) => value.toFixed(decimals)
const off = computed(() => (g ? pick.value - g.value : 0))
const spotOn = computed(() => Boolean(g) && Math.abs(off.value) <= (g?.close ?? 0))
const verdict = computed(() => {
  if (!g) return ''
  if (spotOn.value) return 'Spot on!'
  return `Off by ${fmt(Math.abs(off.value))} ${g.short}`
})

function onSlide() {
  // A light tick every few percent, like a dial
  const notch = Math.floor(pct(pick.value) / 4)
  if (notch !== lastTick) {
    lastTick = notch
    vibrate(4)
  }
}

function lock() {
  if (!g || locked.value) return
  locked.value = true
  vibrate(25)
  props.audio.rise()
  truthAt.value = pct(pick.value)
  // The real number's flag slides from your guess to the truth while the number counts there
  requestAnimationFrame(() => requestAnimationFrame(() => (truthAt.value = pct(g.value))))
  const from = pick.value
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / 1500)
    counted.value = from + (g.value - from) * (1 - (1 - t) ** 4)
    if (t < 1) countFrame = requestAnimationFrame(tick)
    else if (spotOn.value) {
      props.audio.roar(0.5, 3)
      vibrate([30, 60, 30])
    } else props.audio.ping()
  }
  countFrame = requestAnimationFrame(tick)
}

function toPhoto() {
  cancelAnimationFrame(countFrame)
  stage.value = 'photo'
  props.audio.whoosh()
}

// ---- 2. The photo

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) emit('photo', file)
}

function toPack() {
  stage.value = 'pack'
  props.audio.whoosh()
}

// ---- 3. The pack

const dropEl = ref<HTMLElement>()
const bobEl = ref<HTMLElement>()
const tiltEl = ref<HTMLElement>()
const topEl = ref<HTMLElement>()
const stackEl = ref<HTMLElement>()
const burstEl = ref<HTMLElement>()
const flyerEl = ref<HTMLElement>()
const rootEl = ref<HTMLElement>()
const opened = ref(false)
const flyer = ref<{ left: number; top: number; width: number; height: number } | null>(null)
let bob: Animation | null = null
let dragFrom: { x: number; y: number } | null = null
let tear = 0
let tearNotch = 0

/** The pack drops in, then floats */
watch(
  () => stage.value,
  async (s) => {
    if (s !== 'pack') return
    // After the screen transition has put it in place
    await wait(10)
    await nextTick()
    if (!dropEl.value || !bobEl.value) return
    dropEl.value.animate(
      [
        { transform: 'translateY(55vh) rotate(-7deg) scale(0.82)', opacity: 0 },
        { transform: 'translateY(-10px) rotate(1deg) scale(1.01)', opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: reduced ? 1 : 950, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
    )
    if (!reduced)
      bob = bobEl.value.animate([{ transform: 'translateY(0) rotate(-1deg)' }, { transform: 'translateY(-9px) rotate(1deg)' }], {
        duration: 1900,
        delay: 950,
        direction: 'alternate',
        iterations: Infinity,
        easing: 'ease-in-out',
      })
  },
  { flush: 'post' },
)

function setTilt(x: number, y: number, smooth = false) {
  const el = tiltEl.value
  if (!el) return
  el.style.transition = smooth ? 'transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'transform 0.12s linear'
  el.style.transform = `perspective(1000px) rotateX(${x}deg) rotateY(${y}deg)`
}

function onDown(event: PointerEvent) {
  if (opened.value) return
  dragFrom = { x: event.clientX, y: event.clientY }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onMove(event: PointerEvent) {
  if (opened.value) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (!dragFrom) {
    // Not tearing: the pack leans towards the finger (or mouse)
    setTilt(((event.clientY - box.top) / box.height - 0.5) * -12, ((event.clientX - box.left) / box.width - 0.5) * 16)
    return
  }
  // Tearing: the strip peels up as the finger runs along it
  tear = Math.min(1, Math.max(0, (event.clientX - dragFrom.x) / (box.width * 0.55)))
  if (topEl.value) topEl.value.style.transform = `translate(${tear * 6}px, ${-tear * 14}px) rotate(${-tear * 14}deg)`
  const notch = Math.floor(tear * 8)
  if (notch > tearNotch) {
    tearNotch = notch
    vibrate(6)
  }
}

function onUp(event: PointerEvent) {
  if (opened.value || !dragFrom) return
  const moved = Math.hypot(event.clientX - dragFrom.x, event.clientY - dragFrom.y)
  dragFrom = null
  // A tap opens it too: no one should be stuck at a pack
  if (tear > 0.3 || moved < 10) {
    void open()
    return
  }
  const strip = topEl.value
  if (strip) {
    strip.animate([{ transform: strip.style.transform || 'none' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' })
    strip.style.transform = ''
  }
  tear = 0
  tearNotch = 0
}

function onLeave() {
  if (!opened.value && !dragFrom) setTilt(0, 0, true)
}

/** Stops an element's idle animation where it is and eases it back to rest */
function settle(el: HTMLElement | undefined, animation: Animation | null, ms = 320) {
  if (!el) return
  const now = getComputedStyle(el).transform
  animation?.cancel()
  el.animate([{ transform: now === 'none' ? 'none' : now }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' })
}

async function open() {
  if (opened.value) return
  opened.value = true
  settle(bobEl.value, bob)
  bob = null
  setTilt(0, 0, true)
  vibrate([12, 30, 70])
  props.audio.whoosh()

  // The strip tears off and spins away; light spills out of the opening
  const strip = topEl.value
  strip?.animate(
    [
      { transform: strip.style.transform || 'none', opacity: 1 },
      { transform: 'translate(40%, -120%) rotate(-24deg)', opacity: 1, offset: 0.45 },
      { transform: 'translate(95%, -260%) rotate(-52deg)', opacity: 0 },
    ],
    { duration: reduced ? 1 : 700, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'forwards' },
  )
  burstEl.value?.animate(
    [
      { opacity: 0, transform: 'scale(0.4, 0.2)' },
      { opacity: 1, transform: 'scale(1, 1)', offset: 0.25 },
      { opacity: 0, transform: 'scale(1.25, 1.8)' },
    ],
    { duration: 1100, easing: 'ease-out', fill: 'forwards' },
  )
  dropEl.value?.animate(
    [{ transform: 'none' }, { transform: 'translateY(6px) rotate(-1.2deg)' }, { transform: 'translateY(2px) rotate(0.8deg)' }, { transform: 'none' }],
    { duration: 420, easing: 'ease-out' },
  )
  await wait(reduced ? 0 : 380)

  // The cards rise out of the pack, the top one highest
  props.audio.rise()
  const stack = stackEl.value
  const top = stack?.querySelector<HTMLElement>('.top-card')
  if (stack && top) {
    const lift = stack.offsetHeight * 0.66
    stack.querySelectorAll<HTMLElement>('.under').forEach((card, i) => {
      const rest = card.style.transform
      card.animate([{ transform: rest }, { transform: `translateY(${-lift * (0.78 - i * 0.14)}px) ${rest}` }], {
        duration: reduced ? 1 : 1000,
        delay: 70 + i * 60,
        easing: 'cubic-bezier(0.22, 0.85, 0.25, 1)',
        fill: 'forwards',
      })
    })
    await top
      .animate([{ transform: 'none' }, { transform: `translateY(${-lift}px)` }], { duration: reduced ? 1 : 1000, easing: 'cubic-bezier(0.22, 0.85, 0.25, 1)', fill: 'forwards' })
      .finished.catch(() => undefined)
  }
  await wait(reduced ? 0 : 160)
  await fly()
}

/** The top card leaves the pack and lands on the deck's first card; the pack falls away */
async function fly() {
  const card = stackEl.value?.querySelector<HTMLElement>('.top-card')
  const root = rootEl.value
  if (!card || !root) {
    emit('landed')
    return
  }
  const from = card.getBoundingClientRect()
  const origin = root.getBoundingClientRect()
  flyer.value = { left: from.left - origin.left, top: from.top - origin.top, width: from.width, height: from.height }
  await nextTick()
  card.style.visibility = 'hidden'
  dropEl.value?.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(75vh) rotate(9deg) scale(0.9)', opacity: 0 }], {
    duration: reduced ? 1 : 800,
    easing: 'cubic-bezier(0.55, 0, 0.75, 0.2)',
    fill: 'forwards',
  })
  props.audio.whoosh()
  const to = props.target()
  const el = flyerEl.value
  if (el && to && to.width > 0) {
    const dx = to.left + to.width / 2 - (from.left + from.width / 2)
    const dy = to.top + to.height / 2 - (from.top + from.height / 2)
    const scale = to.width / from.width
    await el
      .animate(
        [
          { transform: 'none' },
          { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 50}px) scale(${(1 + scale) / 2 + 0.06}) rotate(-5deg)`, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        ],
        { duration: reduced ? 1 : 900, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)', fill: 'forwards' },
      )
      .finished.catch(() => undefined)
  }
  vibrate(20)
  emit('landed')
}

onBeforeUnmount(() => {
  cancelAnimationFrame(countFrame)
  for (const timer of timers) clearTimeout(timer)
})
</script>

<template>
  <div ref="rootEl" class="cp">
    <Transition name="screen" mode="out-in">
      <!-- 1. Slide to your guess -->
      <section v-if="stage === 'guess' && g" key="guess" class="screen q">
        <p class="eyebrow" :class="{ miss: locked && !spotOn }">{{ locked ? verdict : 'Quick guess' }}</p>
        <h2 class="title">{{ g.question }}</h2>
        <div class="reading" :class="{ locked }">
          <span class="num">{{ locked ? fmt(counted, g.decimals) : fmt(pick) }}</span>
          <span class="unit">{{ g.unit }}</span>
        </div>
        <p class="said" :class="{ on: locked }">You said {{ fmt(pick) }} {{ g.short }}</p>
        <div class="slider" :class="{ locked }">
          <input
            v-model.number="pick"
            class="range"
            type="range"
            min="0"
            :max="g.max"
            :step="g.step"
            :disabled="locked"
            :style="{ '--p': `${pct(pick)}%` }"
            :aria-label="`Your guess in ${g.unit}`"
            @input="onSlide"
          />
          <span v-if="locked" class="truth" :style="{ '--t': truthAt / 100 }">
            <span class="flag">Real</span>
          </span>
          <div class="ends"><span>0</span><span>{{ g.max }} {{ g.short }}</span></div>
        </div>
        <p class="line" :class="{ on: locked }">{{ g.line }}</p>
        <button type="button" class="go" @click="locked ? toPhoto() : lock()">{{ locked ? 'Next' : 'Lock it in' }}</button>
      </section>

      <!-- 2. Your most badass photo -->
      <section v-else-if="stage === 'photo'" key="photo" class="screen ph">
        <p class="eyebrow">Your cards</p>
        <h2 class="title">Your most badass photo</h2>
        <label class="frame" :class="{ has: photo, busy: photoBusy }">
          <input type="file" accept="image/*" class="file" :disabled="photoBusy" @change="onFile" />
          <img v-if="photo" :src="photo" alt="Your photo" />
          <template v-else>
            <span class="plus">＋</span>
            <span class="frame-text">Choose photo</span>
          </template>
          <span v-if="photo" class="change">↻ Change</span>
          <span v-else-if="photoBusy" class="change">Adding…</span>
        </label>
        <p class="tip" :class="{ bad: photoError }">{{ photoError || 'Full body, big background. Stays on your phone.' }}</p>
        <!-- The cards repaint with it meanwhile; one that isn't done yet stays face down a moment longer -->
        <button v-if="photo" type="button" class="go" @click="toPack">Open your pack</button>
        <button v-else type="button" class="skip" @click="toPack">Skip</button>
        <button type="button" class="ai" @click="emit('pro')">✦ No good photo? Make one with AI</button>
      </section>

      <!-- 3. The pack -->
      <section v-else key="pack" class="screen pk">
        <p class="hint" :class="{ gone: opened }">Your {{ season }} cards are inside</p>
        <div ref="dropEl" class="drop">
          <div ref="bobEl" class="bob">
            <div
              ref="tiltEl"
              class="pack"
              role="button"
              tabindex="0"
              aria-label="Open your card pack"
              @pointerdown="onDown"
              @pointermove="onMove"
              @pointerup="onUp"
              @pointercancel="onUp"
              @pointerleave="onLeave"
              @keydown.enter.space.prevent="open"
            >
              <span class="pack-back" />
              <span ref="stackEl" class="stack">
                <span class="card under" style="transform: rotate(-4deg) translateX(-5%)"><CardBack /></span>
                <span class="card under" style="transform: rotate(3.5deg) translateX(4%)"><CardBack /></span>
                <span class="card top-card"><CardBack /></span>
              </span>
              <span class="pack-front">
                <span class="holo" />
                <span class="lines" />
                <img :src="markUrl" alt="" class="watermark" />
                <span class="front-content">
                  <span class="logo">
                    <TwLogo :height="22" />
                    <span v-if="partner?.tier === 'main'" class="presented">
                      Presented by <img :src="partner.logoUrl" :alt="partner.name" />
                    </span>
                  </span>
                  <span class="big">
                    <span class="big-small">Your</span>
                    <span class="big-year">{{ season }}</span>
                    <span class="big-small">Season</span>
                  </span>
                  <span class="kind">Trading card pack</span>
                  <span class="who">{{ name }} · {{ event }}</span>
                  <span class="foot">
                    <span class="count">{{ total ? `${total} cards` : 'Cards' }}</span>
                    <span class="site">trackwrapped.com</span>
                  </span>
                </span>
                <span class="side">TRACKWRAPPED · {{ season }} · TRACKWRAPPED · {{ season }} ·</span>
                <span class="shade" />
                <span class="glare" />
                <span class="crimp bottom" />
              </span>
              <span ref="topEl" class="pack-top">
                <span class="holo" />
                <span class="shade" />
                <span class="crimp" />
                <span class="tear" />
                <span class="tear-arrow">›››</span>
              </span>
              <span ref="burstEl" class="burst" />
            </div>
          </div>
        </div>
        <p class="hint swipe" :class="{ gone: opened }">Swipe across the top to open</p>
      </section>
    </Transition>
    <div
      v-if="flyer"
      ref="flyerEl"
      class="flyer"
      :style="{ left: `${flyer.left}px`, top: `${flyer.top}px`, width: `${flyer.width}px`, height: `${flyer.height}px` }"
    >
      <CardBack />
    </div>
  </div>
</template>

<style scoped>
.cp {
  --neon: var(--color-neon);
  --pack-w: min(72vw, 42dvh, 350px);
  position: absolute;
  inset: 0;
  z-index: 5;
  overflow: hidden;
  color: #fff;
  text-align: center;
}

p,
h2 {
  margin: 0;
}

.screen {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 12px;
  padding: max(28px, calc(env(safe-area-inset-top) + 20px)) 20px max(24px, env(safe-area-inset-bottom));
}

.screen-enter-active,
.screen-leave-active {
  transition:
    opacity 0.35s ease,
    transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.screen-enter-from {
  opacity: 0;
  transform: translateX(40px);
}

.screen-leave-to {
  opacity: 0;
  transform: translateX(-40px);
}

.eyebrow {
  font-size: 0.8rem;
  font-weight: 800;
  font-stretch: 112%;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--neon);
}

.eyebrow.miss {
  color: #fff;
}

.title {
  max-width: 420px;
  font-size: clamp(1.5rem, 7vw, 2.2rem);
  line-height: 1.05;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  text-wrap: balance;
}

.go {
  margin-top: 14px;
  padding: 17px 34px;
  font: 900 0.95rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #061200;
  background: var(--neon);
  border: 0;
  border-radius: 999px;
  box-shadow: 0 0 30px rgba(125, 255, 30, 0.5);
  cursor: pointer;
  transition: transform 0.15s;
}

.go:active {
  transform: scale(0.96);
}

.go:disabled {
  opacity: 0.6;
}

/* ---- Guess */

.reading {
  display: grid;
  justify-items: center;
  margin-top: 10px;
}

.num {
  font-size: clamp(4.5rem, 25vw, 8rem);
  line-height: 0.9;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  color: #fff;
  transition:
    color 0.3s,
    text-shadow 0.3s;
}

.reading.locked .num {
  color: var(--neon);
  text-shadow: 0 0 40px rgba(125, 255, 30, 0.55);
}

.unit {
  font-size: clamp(1.1rem, 5.5vw, 1.6rem);
  font-weight: 900;
  font-stretch: 125%;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

.said,
.line {
  min-height: 1.3em;
  opacity: 0;
  transform: translateY(6px);
  transition:
    opacity 0.4s,
    transform 0.4s;
}

.said {
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.55);
}

.line {
  max-width: 360px;
  font-size: 1.05rem;
  font-weight: 600;
  text-wrap: balance;
  color: rgba(255, 255, 255, 0.88);
  transition-delay: 1.2s;
}

.said.on,
.line.on {
  opacity: 1;
  transform: none;
}

.slider {
  position: relative;
  width: min(100%, 420px);
  margin-top: 8px;
  padding-top: 26px;
}

.range {
  display: block;
  width: 100%;
  height: 48px;
  margin: 0;
  background: transparent;
  -webkit-appearance: none;
  appearance: none;
  touch-action: none;
  cursor: grab;
}

.range::-webkit-slider-runnable-track {
  height: 14px;
  border-radius: 7px;
  background: linear-gradient(90deg, var(--neon) var(--p), rgba(255, 255, 255, 0.14) var(--p));
  box-shadow: 0 0 18px rgba(125, 255, 30, 0.25);
}

.range::-moz-range-track {
  height: 14px;
  border-radius: 7px;
  background: linear-gradient(90deg, var(--neon) var(--p), rgba(255, 255, 255, 0.14) var(--p));
}

.range::-webkit-slider-thumb {
  width: 40px;
  height: 40px;
  margin-top: -13px;
  border-radius: 50%;
  background: #fff;
  border: 5px solid var(--neon);
  box-shadow:
    0 0 22px rgba(125, 255, 30, 0.75),
    0 4px 12px rgba(0, 0, 0, 0.6);
  -webkit-appearance: none;
  appearance: none;
}

.range::-moz-range-thumb {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #fff;
  border: 5px solid var(--neon);
  box-shadow: 0 0 22px rgba(125, 255, 30, 0.75);
}

.slider.locked .range {
  opacity: 0.55;
  cursor: default;
}

/* The real number's flag, sliding from your guess to the truth */
.truth {
  position: absolute;
  top: 0;
  left: calc(20px + (100% - 40px) * var(--t));
  height: 74px;
  border-left: 3px solid var(--neon);
  filter: drop-shadow(0 0 10px rgba(125, 255, 30, 0.8));
  transition: left 1.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.flag {
  position: absolute;
  top: 0;
  left: -1px;
  padding: 4px 8px;
  font: 900 0.62rem/1 'Archivo', sans-serif;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #061200;
  background: var(--neon);
  border-radius: 0 4px 4px 0;
}

.ends {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: rgba(255, 255, 255, 0.45);
}

/* ---- Photo */

.frame {
  position: relative;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  width: min(56vw, 30dvh, 260px);
  aspect-ratio: 9 / 16;
  margin-top: 8px;
  overflow: hidden;
  border: 2px dashed rgba(125, 255, 30, 0.7);
  border-radius: 18px;
  background: rgba(125, 255, 30, 0.06);
  cursor: pointer;
  transition: transform 0.15s;
}

.frame:active {
  transform: scale(0.97);
}

.frame.has {
  border-style: solid;
  border-color: var(--neon);
  box-shadow: 0 0 40px rgba(125, 255, 30, 0.35);
}

.frame img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.frame.busy img {
  opacity: 0.6;
}

.file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.plus {
  font-size: 3.4rem;
  line-height: 1;
  font-weight: 300;
  color: var(--neon);
  text-shadow: 0 0 20px rgba(125, 255, 30, 0.6);
}

.frame-text {
  font: 900 0.9rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.change {
  position: absolute;
  bottom: 10px;
  left: 50%;
  padding: 7px 12px;
  font: 800 0.7rem/1 'Archivo', sans-serif;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  white-space: nowrap;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 999px;
  transform: translateX(-50%);
}

.tip {
  max-width: 300px;
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.55);
}

.tip.bad {
  color: #ff6b6b;
}

.skip,
.ai {
  padding: 10px 16px;
  font: 800 0.8rem/1 'Archivo', sans-serif;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.75);
  background: none;
  border: 0;
  cursor: pointer;
}

.skip {
  margin-top: 6px;
  padding: 14px 30px;
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 999px;
}

.ai {
  font-size: 0.72rem;
  color: var(--neon);
}

/* ---- The pack */

.pk {
  gap: 22px;
}

.hint {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
  transition: opacity 0.35s;
}

.hint.swipe {
  animation: blink 1.8s ease-in-out infinite;
}

.hint.gone {
  opacity: 0;
  animation: none;
}

.drop,
.bob {
  will-change: transform;
}

.pack {
  --w: var(--pack-w);
  --h: calc(var(--w) * 1.62);
  position: relative;
  display: block;
  width: var(--w);
  height: var(--h);
  outline: none;
  cursor: grab;
  touch-action: none;
  will-change: transform;
  filter: drop-shadow(0 34px 44px rgba(0, 0, 0, 0.75)) drop-shadow(0 0 34px rgba(125, 255, 30, 0.16));
}

.pack-back,
.pack-front,
.pack-top {
  position: absolute;
  left: 0;
  right: 0;
  overflow: hidden;
}

/* Inside the pack: what you see through the opening */
.pack-back {
  top: 13%;
  bottom: 0;
  border-radius: 4px 4px 8px 8px;
  background: linear-gradient(#020402, #0d1a07);
}

/* The cards, hidden inside until the pack opens */
.stack {
  position: absolute;
  left: 8%;
  right: 8%;
  top: 4%;
  aspect-ratio: 9 / 16;
}

.card {
  position: absolute;
  inset: 0;
  display: block;
  will-change: transform;
}

/* The foil, front and top strip: one sheet, cut along the tear line */
.pack-front,
.pack-top {
  background: radial-gradient(120% 70% at 25% 18%, #29520f, #0d1907 52%, #040704 100%) 0 0 / 100% var(--h) no-repeat;
}

.pack-front {
  top: 13%;
  bottom: 0;
  border-radius: 0 0 8px 8px;
  background-position: 0 100%;
}

.pack-top {
  top: 0;
  height: 13%;
  border-radius: 8px 8px 0 0;
  transform-origin: 0% 100%;
  will-change: transform;
  z-index: 2;
}

/* Iridescence that slowly turns through the foil */
.holo {
  position: absolute;
  left: -50%;
  top: calc(var(--h) * -0.5);
  width: 200%;
  height: calc(var(--h) * 2);
  background: conic-gradient(from 0deg, #7dff1a, #3ce6c8, #6e8bff, #c86bff, #ffd84a, #7dff1a);
  mix-blend-mode: overlay;
  opacity: 0.5;
  animation: turn 14s linear infinite;
  pointer-events: none;
}

.pack-front .holo {
  top: calc(var(--h) * -0.63);
}

/* Fine embossed lines */
.lines {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(118deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 7px);
  pointer-events: none;
}

.watermark {
  position: absolute;
  right: -14%;
  bottom: 14%;
  width: 92%;
  opacity: 0.1;
  transform: rotate(-12deg);
  pointer-events: none;
}

/* The pillowy edges of a sealed pack */
.shade {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.5), transparent 12%, rgba(255, 255, 255, 0.06) 45%, transparent 80%, rgba(0, 0, 0, 0.55)),
    linear-gradient(180deg, rgba(255, 255, 255, 0.08), transparent 20%, transparent 85%, rgba(0, 0, 0, 0.45));
  pointer-events: none;
}

/* A glint that sweeps across now and then */
.glare {
  position: absolute;
  top: -20%;
  bottom: -20%;
  left: 0;
  width: 60%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, 0.28) 45%, rgba(210, 255, 170, 0.18) 55%, transparent);
  transform: translateX(-120%) skewX(-12deg);
  animation: glare 4.2s 1.2s ease-in-out infinite;
  pointer-events: none;
}

.side {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 12%;
  display: grid;
  place-items: center;
  overflow: hidden;
  writing-mode: vertical-rl;
  white-space: nowrap;
  font: 900 calc(var(--w) * 0.032) / 1 'Archivo', sans-serif;
  font-stretch: 125%;
  letter-spacing: 0.24em;
  color: #061200;
  background: linear-gradient(180deg, #c3ff86, var(--neon) 45%, #3ce6c8);
  box-shadow: -6px 0 18px rgba(0, 0, 0, 0.35);
}

.front-content {
  position: absolute;
  inset: 0 12% 0 0;
  display: grid;
  grid-template-rows: auto 1fr auto auto auto;
  justify-items: start;
  padding: 7% 7% 12%;
  text-align: left;
}

.big {
  display: grid;
  align-self: center;
  font-weight: 900;
  font-style: italic;
  font-stretch: 112%;
  text-transform: uppercase;
  line-height: 0.86;
  letter-spacing: -0.03em;
  text-shadow: 0 3px 20px rgba(0, 0, 0, 0.55);
}

.big-small {
  font-size: calc(var(--w) * 0.135);
}

.big-year {
  font-size: calc(var(--w) * 0.25);
  color: transparent;
  -webkit-text-stroke: 2px var(--neon);
  background: linear-gradient(180deg, rgba(125, 255, 30, 0.4), rgba(125, 255, 30, 0.06));
  -webkit-background-clip: text;
  background-clip: text;
  text-shadow: none;
  filter: drop-shadow(0 0 14px rgba(125, 255, 30, 0.55));
}

.logo {
  display: grid;
  justify-items: start;
  gap: 9px;
}

/* The main partner's line, under ours */
.presented {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px 5px 11px;
  font-size: calc(var(--w) * 0.026);
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(0, 0, 0, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
}

.presented img {
  height: calc(var(--w) * 0.062);
  width: auto;
  max-width: calc(var(--w) * 0.34);
  object-fit: contain;
}

.kind {
  font-size: calc(var(--w) * 0.036);
  font-weight: 900;
  font-stretch: 125%;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.who {
  margin-top: 4px;
  font-size: calc(var(--w) * 0.04);
  font-weight: 600;
  color: rgba(255, 255, 255, 0.78);
}

.foot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}

.count {
  padding: 5px 10px;
  font-size: calc(var(--w) * 0.032);
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #061200;
  background: var(--neon);
  border-radius: 999px;
}

.site {
  font-size: calc(var(--w) * 0.03);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.55);
}

/* Crimped seals */
.crimp {
  position: absolute;
  left: 0;
  right: 0;
  height: 14px;
  background: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.2) 0 2px, rgba(0, 0, 0, 0.3) 2px 5px);
}

.pack-top .crimp {
  top: 0;
  -webkit-mask: conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / 10px 100%;
  mask: conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / 10px 100%;
}

.crimp.bottom {
  bottom: 0;
  -webkit-mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / 10px 100%;
  mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / 10px 100%;
}

.tear {
  position: absolute;
  left: 4px;
  right: 4px;
  bottom: 0;
  border-bottom: 2px dashed rgba(255, 255, 255, 0.55);
}

.tear-arrow {
  position: absolute;
  left: 8%;
  bottom: 18%;
  font: 900 calc(var(--w) * 0.06) / 1 'Archivo', sans-serif;
  letter-spacing: 0.1em;
  color: var(--neon);
  text-shadow: 0 0 10px rgba(125, 255, 30, 0.8);
  animation: nudge 1.6s ease-in-out infinite;
}

/* Light spilling out of the opening */
.burst {
  position: absolute;
  left: -10%;
  right: -10%;
  top: calc(var(--h) * 0.13 - var(--w) * 0.35);
  height: calc(var(--w) * 0.7);
  background: radial-gradient(50% 50% at 50% 50%, rgba(220, 255, 180, 0.95), rgba(125, 255, 30, 0.55) 35%, transparent 70%);
  opacity: 0;
  mix-blend-mode: screen;
  pointer-events: none;
  z-index: 3;
}

/* The card on its way to the deck */
.flyer {
  position: absolute;
  z-index: 10;
  will-change: transform;
  pointer-events: none;
}

@keyframes turn {
  to {
    transform: rotate(1turn);
  }
}

@keyframes glare {
  0%,
  55% {
    transform: translateX(-120%) skewX(-12deg);
  }
  100% {
    transform: translateX(260%) skewX(-12deg);
  }
}

@keyframes nudge {
  0%,
  100% {
    transform: translateX(0);
    opacity: 0.6;
  }
  50% {
    transform: translateX(10px);
    opacity: 1;
  }
}

@keyframes blink {
  50% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .holo,
  .glare,
  .tear-arrow,
  .hint.swipe {
    animation: none;
  }
}
</style>
