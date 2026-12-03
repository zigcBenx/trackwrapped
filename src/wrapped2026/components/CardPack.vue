<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Guess } from '../wrap/guess'
import type { createStadiumAudio } from '../wrap/audio'
import markUrl from '../brand/tw-mark.png'
import TwLogo from './TwLogo.vue'

/*
 * Between the finish line and the deck: one quick guess (the whole season added up), then a sealed
 * TrackWrapped card pack. Tap tears it open and the top cards come out one by one, face down, and
 * flip. One action per screen. The cards are still printing meanwhile, so the guess and the pack
 * also hide that wait; a card that isn't ready yet just stays face down a moment longer.
 */

const props = defineProps<{
  guess: Guess | null
  cards: Array<{ kind: string; label: string; url: string }>
  /** Cards in the whole deck (0 until it's known) */
  total: number
  season: string | number
  name: string
  event: string
  audio: ReturnType<typeof createStadiumAudio>
}>()
const emit = defineEmits<{ done: [] }>()

type Stage = 'guess' | 'answer' | 'pack' | 'reveal'
const stage = ref<Stage>(props.guess ? 'guess' : 'pack')
const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)
const timers: number[] = []
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))

// ---- The guess

const picked = ref<number | null>(null)
const shown = ref(0)
let countFrame = 0
const right = computed(() => picked.value !== null && Boolean(props.guess?.options[picked.value]?.right))
const verdict = computed(() => {
  const guess = props.guess
  if (!guess || picked.value === null) return ''
  if (right.value) return 'Spot on'
  const truth = guess.options.findIndex((o) => o.right)
  return picked.value > truth ? 'Less than you thought' : 'More than you thought'
})

function pick(i: number) {
  const guess = props.guess
  if (!guess || picked.value !== null) return
  picked.value = i
  stage.value = 'answer'
  vibrate(25)
  props.audio.rise()
  // The real number counts up
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / 1400)
    shown.value = guess.value * (1 - (1 - t) ** 4)
    if (t < 1) countFrame = requestAnimationFrame(tick)
    else {
      if (right.value) {
        props.audio.roar(0.5, 3)
        vibrate([30, 60, 30])
      } else props.audio.ping()
    }
  }
  countFrame = requestAnimationFrame(tick)
}

// ---- The pack

const opened = ref(false)
const tilt = ref({ x: 0, y: 0 })
const deckSize = computed(() => props.total || props.cards.length)
/** How many cards come out of the pack one by one; the rest wait in the deck */
const pulls = computed(() => Math.min(5, deckSize.value || 5))

function toPack() {
  if (stage.value !== 'answer') return
  cancelAnimationFrame(countFrame)
  stage.value = 'pack'
  props.audio.whoosh()
}

function onTilt(event: PointerEvent) {
  const el = event.currentTarget as HTMLElement
  const box = el.getBoundingClientRect()
  tilt.value = {
    x: ((event.clientY - box.top) / box.height - 0.5) * -14,
    y: ((event.clientX - box.left) / box.width - 0.5) * 18,
  }
}

function open() {
  if (opened.value) return
  opened.value = true
  tilt.value = { x: 0, y: 0 }
  vibrate([20, 40, 60])
  props.audio.whoosh()
  props.audio.shatter()
  later(650, () => {
    stage.value = 'reveal'
    showCard(0)
  })
}

// ---- One card at a time: out face down, then it flips

const index = ref(0)
const flipped = ref(false)
let shownAt = 0
const current = computed(() => props.cards[index.value] ?? null)

function showCard(i: number) {
  index.value = i
  flipped.value = false
  shownAt = performance.now()
}

/** Flip as soon as the card is printed and has had a beat face down */
watch(
  () => [stage.value, index.value, Boolean(current.value)] as const,
  ([s, i, ready]) => {
    if (s !== 'reveal' || !ready || flipped.value) return
    later(Math.max(0, 520 - (performance.now() - shownAt)), () => {
      if (index.value !== i || flipped.value) return
      flipped.value = true
      props.audio.blip(i)
      vibrate(18)
      if (i === pulls.value - 1) props.audio.roar(0.35, 2.5)
    })
  },
  { immediate: true },
)

function next() {
  if (stage.value !== 'reveal') return
  // Still face down: a tap turns it over
  if (!flipped.value) {
    if (current.value) {
      flipped.value = true
      props.audio.blip(index.value)
    }
    return
  }
  if (index.value + 1 >= pulls.value) {
    emit('done')
    return
  }
  props.audio.whoosh()
  showCard(index.value + 1)
}

onBeforeUnmount(() => {
  cancelAnimationFrame(countFrame)
  for (const timer of timers) clearTimeout(timer)
})
</script>

<template>
  <div class="cp">
    <!-- 1. Guess -->
    <section v-if="stage === 'guess' && guess" key="guess" class="q">
      <p class="eyebrow">Quick guess</p>
      <h2 class="q-title">{{ guess.question }}</h2>
      <p class="q-note">{{ guess.note }}</p>
      <div class="opts">
        <button v-for="(option, i) in guess.options" :key="option.label" type="button" class="opt" :style="{ '--d': `${i * 90}ms` }" @click="pick(i)">
          {{ option.label }}
        </button>
      </div>
    </section>

    <!-- 2. The real number -->
    <section v-else-if="stage === 'answer' && guess" key="answer" class="a" @click="toPack">
      <p class="eyebrow" :class="{ miss: !right }">{{ verdict }}</p>
      <p class="a-value">{{ shown.toFixed(guess.decimals) }}</p>
      <p class="a-unit">{{ guess.unit }}</p>
      <p class="a-line">{{ guess.line }}</p>
      <div class="opts done">
        <span v-for="(option, i) in guess.options" :key="option.label" class="opt" :class="{ right: option.right, wrong: i === picked && !option.right }">
          {{ option.label }}
        </span>
      </div>
      <button type="button" class="go" @click.stop="toPack">Open your pack</button>
    </section>

    <!-- 3. The sealed pack, then 4. the cards out of it -->
    <section v-else key="pack" class="stage">
      <p class="hint top" :class="{ gone: opened }">Your {{ season }} cards are inside</p>
      <div class="float" :class="{ leaving: stage === 'reveal' }">
        <button
          type="button"
          class="pack"
          :class="{ torn: opened }"
          :style="{ '--rx': `${tilt.x}deg`, '--ry': `${tilt.y}deg` }"
          aria-label="Open your card pack"
          @pointermove="onTilt"
          @pointerleave="tilt = { x: 0, y: 0 }"
          @click="open"
        >
          <span class="pack-top foil" aria-hidden="true"><span class="crimp" /><span class="tear" /></span>
          <span class="pack-body foil">
            <span class="side" aria-hidden="true">TRACKWRAPPED · {{ season }} · TRACKWRAPPED · {{ season }}</span>
            <span class="pack-logo"><TwLogo :height="26" /></span>
            <span class="pack-title">
              <span>Your</span>
              <span class="pack-year">{{ season }}</span>
              <span>Season</span>
            </span>
            <span class="pack-kind">Trading card pack</span>
            <span class="pack-who">{{ name }} · {{ event }}</span>
            <span class="pack-count">{{ deckSize ? `${deckSize} cards` : 'Cards' }}</span>
            <span class="crimp bottom" aria-hidden="true" />
          </span>
        </button>
      </div>
      <p class="hint tap" :class="{ gone: opened }">Tap to open</p>

      <div v-if="stage === 'reveal'" class="pull" @click="next">
        <div class="slot">
          <Transition name="card">
          <div :key="index" class="tcard-wrap">
            <div class="tcard" :class="{ flipped }">
              <div class="face back">
                <img :src="markUrl" alt="" class="back-mark" />
                <span class="back-word">TrackWrapped</span>
                <span class="back-year">{{ season }}</span>
              </div>
              <div class="face front">
                <img v-if="current" :src="current.url" :alt="`${current.label} card`" />
                <span class="glint" />
              </div>
            </div>
          </div>
          </Transition>
        </div>
        <p class="pull-label" :class="{ on: flipped }">{{ flipped ? current?.label.replace(/^\d+ · /, '') : '…' }}</p>
        <p class="hint">{{ index + 1 }} / {{ pulls }} · {{ flipped ? (index + 1 >= pulls ? 'Tap for all your cards' : 'Tap for the next') : current ? 'Tap to flip' : 'Printing…' }}</p>
      </div>
      <button v-if="stage === 'reveal'" type="button" class="skip" @click.stop="emit('done')">All {{ deckSize }} →</button>
    </section>
  </div>
</template>

<style scoped>
.cp {
  --neon: var(--color-neon);
  --card-w: min(68vw, 40dvh, 340px);
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: max(28px, calc(env(safe-area-inset-top) + 20px)) 16px max(24px, env(safe-area-inset-bottom));
  overflow: hidden;
  color: #fff;
  text-align: center;
}

p,
h2 {
  margin: 0;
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

/* ---- Guess */

.q,
.a {
  display: grid;
  justify-items: center;
  gap: 12px;
  width: min(100%, 420px);
  animation: rise 0.5s ease-out both;
}

.q-title {
  font-size: clamp(1.7rem, 8vw, 2.5rem);
  line-height: 1.05;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  text-wrap: balance;
}

.q-note {
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.55);
}

.opts {
  display: grid;
  gap: 10px;
  width: 100%;
  margin-top: 14px;
}

.opt {
  padding: 18px;
  font: 900 1.4rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
  border: 1.5px solid rgba(125, 255, 30, 0.45);
  border-radius: 16px;
  cursor: pointer;
  animation: rise 0.45s ease-out both;
  animation-delay: calc(var(--d, 0ms) + 250ms);
}

.opt:active {
  transform: scale(0.97);
}

.opts.done {
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.opts.done .opt {
  padding: 10px 4px;
  font-size: 0.95rem;
  opacity: 0.4;
  animation: none;
}

.opts.done .opt.right {
  color: #061200;
  background: var(--neon);
  border-color: var(--neon);
  opacity: 1;
}

.opts.done .opt.wrong {
  border-color: #ff4d5e;
  color: #ff8a95;
  opacity: 1;
  text-decoration: line-through;
}

.a-value {
  font-size: clamp(5rem, 28vw, 9rem);
  line-height: 0.9;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  color: var(--neon);
  text-shadow: 0 0 40px rgba(125, 255, 30, 0.55);
}

.a-unit {
  margin-top: -6px;
  font-size: clamp(1.3rem, 7vw, 2rem);
  font-weight: 900;
  font-stretch: 125%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.a-line {
  font-size: 1.05rem;
  font-weight: 600;
  text-wrap: balance;
  color: rgba(255, 255, 255, 0.85);
  animation: rise 0.5s 1.3s ease-out both;
}

.go {
  margin-top: 18px;
  padding: 16px 30px;
  font: 900 0.95rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #061200;
  background: var(--neon);
  border: 0;
  border-radius: 999px;
  box-shadow: 0 0 30px rgba(125, 255, 30, 0.5);
  animation: rise 0.5s 1.6s ease-out both;
  cursor: pointer;
}

/* ---- The pack */

.stage {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 18px;
  width: 100%;
  height: 100%;
}

.hint {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
}

.hint.top {
  animation: rise 0.5s ease-out both;
}

.hint.tap {
  animation: blink 1.6s ease-in-out infinite;
}

.hint.gone {
  visibility: hidden;
}

.float {
  animation:
    pack-in 0.8s cubic-bezier(0.2, 0.9, 0.25, 1.15) both,
    bob 3.2s 0.8s ease-in-out infinite;
  transition:
    transform 0.8s cubic-bezier(0.5, 0, 0.75, 0),
    opacity 0.8s;
}

/* Out of the way, down the screen, once the cards come out */
.float.leaving {
  opacity: 0;
  transform: translateY(70vh) rotate(6deg);
  animation: none;
}

.pack {
  --w: calc(var(--card-w) * 1.06);
  --h: calc(var(--w) * 1.58);
  position: relative;
  display: block;
  width: var(--w);
  height: var(--h);
  padding: 0;
  color: #fff;
  background: none;
  border: 0;
  cursor: pointer;
  transform: perspective(900px) rotateX(var(--rx)) rotateY(var(--ry));
  transition: transform 0.25s ease-out;
  filter: drop-shadow(0 30px 50px rgba(0, 0, 0, 0.7)) drop-shadow(0 0 30px rgba(125, 255, 30, 0.18));
}

/* Holographic foil: a dark pack shot through with neon, cyan and violet, a glint sweeping across */
.foil {
  background:
    linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.5) 47%, rgba(200, 255, 150, 0.35) 50%, transparent 60%) 0 0 / 300% 100% no-repeat,
    repeating-linear-gradient(118deg, rgba(125, 255, 30, 0.24) 0, rgba(60, 230, 255, 0.18) 7%, rgba(180, 110, 255, 0.2) 14%, rgba(125, 255, 30, 0.24) 21%),
    radial-gradient(130% 90% at 25% 15%, #24470d, #0b1406 55%, #040704);
  background-size:
    300% 100%,
    100% var(--h),
    100% var(--h);
  animation: sweep 3.6s ease-in-out infinite;
}

.pack-top {
  position: absolute;
  inset: 0 0 auto;
  height: 15%;
  border-radius: 6px 6px 0 0;
  background-position:
    0 0,
    0 0,
    0 0;
  transform-origin: 85% 100%;
  transition:
    transform 0.6s cubic-bezier(0.3, 0, 0.3, 1),
    opacity 0.6s;
  z-index: 1;
}

.pack-body {
  position: absolute;
  inset: 15% 0 0;
  display: grid;
  grid-template-rows: auto 1fr auto auto auto;
  justify-items: start;
  padding: 14px 18% 30px 16px;
  text-align: left;
  border-radius: 0 0 6px 6px;
  background-position:
    0 0,
    0 100%,
    0 100%;
  overflow: hidden;
}

/* The crimped seals, top and bottom */
.crimp {
  position: absolute;
  left: 0;
  right: 0;
  height: 16px;
  background: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.16) 0 2px, rgba(0, 0, 0, 0.25) 2px 5px);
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

/* Where it tears: a dashed line just under the top seal */
.tear {
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: 0;
  border-bottom: 2px dashed rgba(255, 255, 255, 0.45);
}

.pack.torn .pack-top {
  opacity: 0;
  transform: translate(30%, -140%) rotate(28deg);
}

.pack.torn .pack-body {
  animation: shake 0.35s ease-in-out;
}

/* The neon band down the side, like the spine of a pack */
.side {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 13%;
  display: grid;
  place-items: center;
  overflow: hidden;
  writing-mode: vertical-rl;
  white-space: nowrap;
  font: 900 0.66rem/1 'Archivo', sans-serif;
  font-stretch: 125%;
  letter-spacing: 0.24em;
  color: #061200;
  background: linear-gradient(180deg, #b6ff6e, var(--neon) 40%, #3ce6c8);
}

.pack-logo {
  display: block;
}

.pack-title {
  display: grid;
  align-self: end;
  font-size: calc(var(--w) * 0.15);
  line-height: 0.88;
  font-weight: 900;
  font-style: italic;
  font-stretch: 112%;
  letter-spacing: -0.03em;
  text-transform: uppercase;
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.5);
}

.pack-year {
  font-size: 1.35em;
  color: var(--neon);
  text-shadow: 0 0 24px rgba(125, 255, 30, 0.6);
}

.pack-kind {
  margin-top: 12px;
  font-size: 0.7rem;
  font-weight: 800;
  font-stretch: 125%;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.pack-who {
  margin-top: 4px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.75);
}

.pack-count {
  margin-top: 12px;
  padding: 5px 10px;
  font-size: 0.66rem;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #061200;
  background: var(--neon);
  border-radius: 999px;
}

/* ---- The cards coming out */

.pull {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 14px;
  cursor: pointer;
}

.slot {
  position: relative;
  width: var(--card-w);
  aspect-ratio: 9 / 16;
}

.tcard-wrap {
  position: absolute;
  inset: 0;
  perspective: 1200px;
}

.tcard {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.7s cubic-bezier(0.3, 1.3, 0.5, 1);
}

.tcard.flipped {
  transform: rotateY(180deg);
}

.face {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 14px;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

/* The TrackWrapped back of every card */
.back {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  background:
    repeating-linear-gradient(45deg, rgba(125, 255, 30, 0.06) 0 2px, transparent 2px 14px),
    radial-gradient(circle at 50% 45%, #1a330a, #050805 70%);
  border: 2px solid var(--neon);
  box-shadow:
    inset 0 0 0 8px #050805,
    inset 0 0 0 9px rgba(125, 255, 30, 0.45),
    0 0 40px rgba(125, 255, 30, 0.3);
}

.back-mark {
  width: 42%;
  filter: drop-shadow(0 0 16px rgba(125, 255, 30, 0.6));
  animation: breathe 1.4s ease-in-out infinite;
}

.back-word {
  font: 800 0.9rem/1 'Instrument Sans', 'Archivo', sans-serif;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.back-year {
  font: 900 0.7rem/1 'Archivo', sans-serif;
  letter-spacing: 0.4em;
  color: var(--neon);
}

.front {
  transform: rotateY(180deg);
  background: #000;
  border: 1px solid var(--neon);
  box-shadow:
    0 0 0 1px rgba(125, 255, 30, 0.4),
    0 0 50px rgba(125, 255, 30, 0.4),
    0 30px 60px rgba(0, 0, 0, 0.7);
}

.front img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* The foil glint as it lands face up */
.glint {
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 35%, rgba(255, 255, 255, 0.4) 48%, rgba(200, 255, 160, 0.22) 52%, transparent 65%);
  transform: translateX(-120%);
  pointer-events: none;
}

.tcard.flipped .glint {
  animation: glint 1s 0.45s ease-in-out both;
}

.pull-label {
  min-height: 1.2em;
  font-size: 1.15rem;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  opacity: 0.3;
  transition: opacity 0.3s;
}

.pull-label.on {
  opacity: 1;
}

.skip {
  position: absolute;
  top: 0;
  right: 0;
  padding: 8px 14px;
  font: 800 0.72rem/1 'Archivo', sans-serif;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.8);
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  cursor: pointer;
}

/* Out of the pack from below; away to the side when the next comes */
.card-enter-active {
  transition:
    transform 0.6s cubic-bezier(0.2, 0.9, 0.25, 1.1),
    opacity 0.4s;
}

.card-leave-active {
  transition:
    transform 0.45s cubic-bezier(0.5, 0, 0.75, 0),
    opacity 0.45s;
}

.card-enter-from {
  opacity: 0;
  transform: translateY(45vh) scale(0.8);
}

.card-leave-to {
  opacity: 0;
  transform: translateX(-90vw) rotate(-16deg);
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

@keyframes pack-in {
  from {
    opacity: 0;
    transform: translateY(40vh) rotate(-8deg) scale(0.8);
  }
}

@keyframes bob {
  0%,
  100% {
    transform: translateY(0) rotate(-1.5deg);
  }
  50% {
    transform: translateY(-10px) rotate(1.5deg);
  }
}

@keyframes sweep {
  0%,
  15% {
    background-position-x: 100%, 0, 0;
  }
  70%,
  100% {
    background-position-x: 0%, 0, 0;
  }
}

@keyframes shake {
  0%,
  100% {
    transform: none;
  }
  30% {
    transform: translateX(-6px) rotate(-1deg);
  }
  70% {
    transform: translateX(6px) rotate(1deg);
  }
}

@keyframes blink {
  50% {
    opacity: 0.35;
  }
}

@keyframes breathe {
  50% {
    transform: scale(1.06);
    opacity: 0.8;
  }
}

@keyframes glint {
  from {
    transform: translateX(-120%);
  }
  to {
    transform: translateX(120%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .float,
  .foil,
  .opt,
  .back-mark {
    animation: none;
  }
}
</style>
