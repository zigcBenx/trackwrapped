<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/*
 * Three example wraps as cards held in a hand: fanned out from a point below, the middle one on top.
 * On arrival they're dealt in one by one, then sway a little. Each card plays that athlete's wrap.
 * The cards are the real ones from the end of their wraps (printed on /cards with their photo
 * behind), the photos free-licensed from Wikimedia Commons and credited under the hand.
 */

export interface ExampleCard {
  id: number
  name: string
  event: string
  /** The printed share card, 9:16 */
  image: string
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
      :aria-label="`Watch ${card.name}'s ${card.event} wrap`"
    >
      <span class="inner">
        <img class="face" :src="card.image" :alt="`${card.name}'s ${card.event} card from TrackWrapped`" />
        <span class="sheen" />
        <span class="play" aria-hidden="true">▶</span>
      </span>
    </RouterLink>
  </div>
</template>

<style scoped>
.hand {
  --w: min(42vw, 200px);
  position: relative;
  /* A card's height, plus room for the side cards dropping lower as they fan out */
  height: calc(var(--w) * 16 / 9 + 56px);
  margin: 0 -16px;
  overflow: hidden;
}

.card {
  position: absolute;
  left: 50%;
  top: 14px;
  width: var(--w);
  margin-left: calc(var(--w) / -2);
  aspect-ratio: 9 / 16;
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
  border-radius: 14px;
  background: #0b0b0b;
  border: 1px solid rgba(255, 255, 255, 0.22);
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

.face {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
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

.play {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding-left: 2px;
  font-size: 0.66rem;
  color: #000;
  background: var(--color-neon);
  border-radius: 50%;
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.7);
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}

/* A small play button in the corner: on the top card, and on any card you point at */
.card:nth-child(2) .play,
.card:hover .play,
.card:focus-visible .play {
  opacity: 0.92;
  transform: scale(1);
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
