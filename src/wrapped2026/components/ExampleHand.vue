<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getCountryFlagUrl } from '../../wrapped2025/utils/countryFlags'

/*
 * Three example wraps as cards held in a hand: fanned out from a point below, the middle one on top.
 * On arrival they're dealt in one by one, then sway a little. Each card plays that athlete's wrap.
 * The photos are free-licensed (Wikimedia Commons), credited under the hand as their licences ask.
 */

export interface ExampleCard {
  id: number
  first: string
  last: string
  country: string
  event: string
  mark: string
  unit: string
  photo: string
  /** Where the face sits in the photo, for object-position */
  focus?: string
}

const props = defineProps<{ cards: ExampleCard[] }>()

/** The fan: each card's angle and sideways offset, the middle one raised and on top */
const FAN = [
  { r: -10, x: -34, y: 22, z: 1 },
  { r: 0, x: 0, y: 0, z: 3 },
  { r: 10, x: 34, y: 22, z: 2 },
]

/** Dealt once the hand is on screen (it starts just below the fold on most phones) */
const dealt = ref(false)
const hand = ref<HTMLElement>()
let observer: IntersectionObserver | null = null
onMounted(() => {
  if (!hand.value || !('IntersectionObserver' in window)) return void (dealt.value = true)
  observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return
      dealt.value = true
      observer?.disconnect()
    },
    { threshold: 0.35 },
  )
  observer.observe(hand.value)
})
onBeforeUnmount(() => observer?.disconnect())

const flag = (code: string) => getCountryFlagUrl(code)
</script>

<template>
  <div ref="hand" class="hand" :class="{ dealt }">
    <RouterLink
      v-for="(card, i) in props.cards"
      :key="card.id"
      class="card"
      :to="{ path: '/wrap', query: { athlete: card.id } }"
      :style="{
        '--r': `${FAN[i]!.r}deg`,
        '--x': `${FAN[i]!.x}%`,
        '--y': `${FAN[i]!.y}px`,
        '--delay': `${200 + i * 160}ms`,
        '--sway': `${i * -1.3}s`,
        zIndex: FAN[i]!.z,
      }"
      :aria-label="`Watch ${card.first} ${card.last}'s ${card.event} wrap`"
    >
      <span class="inner">
        <img class="photo" :src="card.photo" alt="" :style="{ objectPosition: card.focus ?? '50% 25%' }" />
        <span class="shade" />
        <span class="sheen" />
        <span class="top">
          <span class="event">{{ card.event }}</span>
          <span class="play" aria-hidden="true">▶</span>
        </span>
        <span class="bottom">
          <span class="first"><img :src="flag(card.country)" alt="" />{{ card.first }}</span>
          <span class="last" :style="{ '--len': Math.max(card.last.length, 5) }">{{ card.last }}</span>
          <span class="mark"><strong>{{ card.mark }}</strong>{{ card.unit }} <em>SB 2026</em></span>
        </span>
      </span>
    </RouterLink>
  </div>
</template>

<style scoped>
.hand {
  --w: min(42vw, 200px);
  position: relative;
  /* A card's height, plus room for the side cards dropping lower as they fan out */
  height: calc(var(--w) * 1.48 + 56px);
  margin: 0 -16px;
  overflow: hidden;
}

.card {
  position: absolute;
  left: 50%;
  top: 14px;
  width: var(--w);
  margin-left: calc(var(--w) / -2);
  aspect-ratio: 5 / 7.4;
  /* Held from below, like a hand of cards */
  transform-origin: 50% 125%;
  transform: translate(0, 120%) rotate(0deg) scale(0.9);
  opacity: 0;
  color: #fff;
  text-decoration: none;
  transition:
    transform 0.75s cubic-bezier(0.2, 1.2, 0.35, 1) var(--delay),
    opacity 0.3s ease var(--delay);
  -webkit-tap-highlight-color: transparent;
}

.dealt .card {
  transform: translate(var(--x), var(--y)) rotate(var(--r));
  opacity: 1;
}

/* The face of the card sways on its own once dealt, so the hand feels held */
.inner {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 18px;
  background: #0b0b0b;
  border: 1.5px solid rgba(125, 255, 30, 0.75);
  box-shadow:
    0 18px 40px rgba(0, 0, 0, 0.7),
    0 0 22px rgba(125, 255, 30, 0.25);
  animation: sway 5s ease-in-out infinite var(--sway);
  /* translate and scale, not transform: they add to the sway instead of replacing it */
  transition:
    translate 0.25s ease,
    scale 0.25s ease;
}

.card:hover .inner,
.card:focus-visible .inner {
  translate: 0 -12px;
  scale: 1.03;
}

.card:active .inner {
  translate: 0 -6px;
  scale: 0.98;
}

.photo {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: contrast(1.08) saturate(1.1);
}

.shade {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, transparent 22%, transparent 48%, rgba(0, 0, 0, 0.92) 82%),
    linear-gradient(0deg, rgba(125, 255, 30, 0.18), transparent 40%);
}

/* A glint passing over the card as it lands, like a foil card in the light */
.sheen {
  position: absolute;
  inset: -40%;
  background: linear-gradient(115deg, transparent 42%, rgba(255, 255, 255, 0.28) 50%, transparent 58%);
  transform: translateX(-60%);
  pointer-events: none;
}

.dealt .sheen {
  animation: glint 1.4s ease-out calc(var(--delay) + 500ms) both;
}

.top {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.event {
  padding: 5px 9px;
  font: 900 0.62rem/1 'Archivo', sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border-radius: 999px;
}

.play {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding-left: 2px;
  font-size: 0.65rem;
  color: #000;
  background: #fff;
  border-radius: 50%;
}

.bottom {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  display: grid;
  gap: 2px;
}

.first {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

.first img {
  width: 15px;
  height: 15px;
  border-radius: 50%;
}

.last {
  /* Sized to the name, so "Duplantis" fits on one line as well as "Lyles" */
  font-size: min(1.9rem, calc(var(--w) * 1.08 / var(--len)));
  white-space: nowrap;
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  letter-spacing: -0.01em;
}

.mark {
  margin-top: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.7);
}

.mark strong {
  font-size: 1.15rem;
  font-weight: 900;
  color: var(--color-neon);
  text-shadow: 0 0 14px rgba(125, 255, 30, 0.6);
}

.mark em {
  margin-left: 4px;
  font-style: normal;
  font-size: 0.58rem;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.5);
}

@keyframes sway {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  50% {
    transform: translateY(-5px) rotate(0.6deg);
  }
}

@keyframes glint {
  from {
    transform: translateX(-60%);
  }
  to {
    transform: translateX(60%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
  .inner,
  .dealt .sheen {
    animation: none;
  }
}
</style>
