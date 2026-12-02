<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { loadPhoto, type Photo } from '../wrap/posters'
import { MAKING_LINES, PACK, createPack, type ProShot } from '../wrap/proPhotos'

/*
 * The AI photo pack offer, as a bottom sheet: one button to buy and start (it asks for a photo only
 * if there isn't one yet), a short wait, then tap the shot you like and it goes behind the cards.
 * A proof of concept: nothing is charged, and the "AI" is the athlete's photo graded six ways.
 */

const props = defineProps<{ photo: Photo | null }>()
const emit = defineEmits<{ close: []; use: [photo: Photo] }>()

type Step = 'offer' | 'making' | 'done'
const step = ref<Step>('offer')
const progress = ref(0)
const line = ref(MAKING_LINES[0]!)
const shots = ref<ProShot[]>([])
const picked = ref(0)
const error = ref('')
const input = ref<HTMLInputElement>()
let timer = 0

function start() {
  error.value = ''
  if (props.photo) void make(props.photo)
  else input.value?.click()
}

async function onFile(event: Event) {
  const el = event.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  try {
    void make(await loadPhoto(file))
  } catch {
    error.value = 'That photo didn’t open. Try another one.'
  }
}

/** The wait: a progress bar that fills in about five seconds, whatever the phone */
async function make(photo: Photo) {
  step.value = 'making'
  progress.value = 0
  const started = performance.now()
  const duration = 5200
  timer = window.setInterval(() => {
    const u = Math.min(1, (performance.now() - started) / duration)
    progress.value = u
    line.value = MAKING_LINES[Math.min(MAKING_LINES.length - 1, Math.floor(u * MAKING_LINES.length))]!
  }, 80)
  const [pack] = await Promise.all([createPack(photo), new Promise((resolve) => setTimeout(resolve, duration))])
  clearInterval(timer)
  progress.value = 1
  shots.value = pack
  picked.value = 0
  step.value = 'done'
}

function use() {
  const shot = shots.value[picked.value]
  if (shot) emit('use', shot.photo)
}

onBeforeUnmount(() => {
  clearInterval(timer)
  for (const shot of shots.value) if (shot.url.startsWith('blob:')) URL.revokeObjectURL(shot.url)
})
</script>

<template>
  <div class="pro" role="dialog" aria-modal="true" aria-label="AI pro photo pack" @pointerdown.stop>
    <button type="button" class="scrim" aria-label="Close" @click="emit('close')" />
    <section class="sheet">
      <button type="button" class="close" aria-label="Close" @click="emit('close')">✕</button>

      <template v-if="step === 'offer'">
        <p class="eyebrow">New · AI photo pack</p>
        <h2 class="title">Look like <em>a pro.</em></h2>
        <p class="lede">One photo of you in. {{ PACK.count }} floodlit, stadium-grade shots out, made for these cards.</p>
        <div class="styles">
          <figure v-for="style in PACK.styles" :key="style.name" class="style">
            <img :src="style.url" :alt="`${style.name} style example`" />
            <figcaption>{{ style.name }}</figcaption>
          </figure>
        </div>
        <ul class="points">
          <li>Your face, your kit</li>
          <li>Ready in about a minute</li>
          <li>Yours to keep</li>
        </ul>
        <input ref="input" type="file" accept="image/*" class="file" @change="onFile" />
        <button type="button" class="buy" @click="start">
          Create my pack <span class="price">{{ PACK.price }}</span>
        </button>
        <p class="small" :class="{ bad: error }">
          {{ error || (photo ? 'Uses the photo you added.' : 'You’ll pick one clear photo of you.') }}
          <span class="demo">Demo · nothing is charged</span>
        </p>
      </template>

      <template v-else-if="step === 'making'">
        <p class="eyebrow">Making your pack</p>
        <h2 class="title">{{ line }}</h2>
        <div class="bar" aria-hidden="true"><span :style="{ transform: `scaleX(${progress})` }" /></div>
        <div class="grid waiting" aria-hidden="true">
          <span v-for="i in PACK.count" :key="i" :style="{ '--i': i }" />
        </div>
      </template>

      <template v-else>
        <p class="eyebrow">Your pro pack</p>
        <h2 class="title">Pick your <em>shot.</em></h2>
        <div class="grid">
          <button
            v-for="(shot, i) in shots"
            :key="shot.name"
            type="button"
            class="shot"
            :class="{ on: i === picked }"
            :aria-label="`${shot.name}${i === picked ? ', selected' : ''}`"
            @click="picked = i"
          >
            <img :src="shot.url" :alt="`${shot.name} shot`" />
          </button>
        </div>
        <button type="button" class="buy" @click="use">Put it behind my cards</button>
        <p class="small">All {{ shots.length }} stay on your phone. <span class="demo">Demo preview</span></p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.pro {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  align-items: end;
  font-family: 'Archivo', system-ui, sans-serif;
  color: #fff;
}

.scrim {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  animation: fade 0.3s ease-out both;
}

.sheet {
  position: relative;
  display: grid;
  gap: 12px;
  max-height: 92dvh;
  overflow-y: auto;
  padding: 26px 18px max(20px, calc(env(safe-area-inset-bottom) + 12px));
  background:
    radial-gradient(120% 60% at 100% 0%, rgba(125, 255, 30, 0.16), transparent 60%),
    linear-gradient(180deg, #0c130a, #050705);
  border-top: 1px solid rgba(125, 255, 30, 0.45);
  border-radius: 26px 26px 0 0;
  box-shadow: 0 -20px 60px rgba(125, 255, 30, 0.12);
  animation: up 0.4s cubic-bezier(0.2, 0.9, 0.25, 1) both;
}

.close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 50%;
  color: rgba(255, 255, 255, 0.7);
  background: rgba(255, 255, 255, 0.08);
  font-size: 0.9rem;
}

.eyebrow {
  font: 800 0.7rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.title {
  margin: 0;
  font: italic 900 clamp(1.9rem, 9vw, 2.5rem) / 1 'Saira', 'Archivo', sans-serif;
  text-transform: uppercase;
  letter-spacing: -0.01em;
  min-height: 1em;
}

.title em {
  color: var(--color-neon);
  text-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
}

.lede {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.82);
}

.styles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.style {
  position: relative;
  margin: 0;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.style img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 20%;
}

.style figcaption {
  position: absolute;
  inset: auto 0 0;
  padding: 18px 6px 6px;
  font: 700 0.6rem/1 'Archivo', sans-serif;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.85));
}

.points {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.75);
}

.points li::before {
  content: '✓ ';
  color: var(--color-neon);
  font-weight: 800;
}

.file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.buy {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 4px;
  padding: 17px 20px;
  border: 0;
  border-radius: 999px;
  font: 900 1rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #061200;
  background: var(--color-neon);
  box-shadow: 0 0 28px rgba(125, 255, 30, 0.45);
}

.price {
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 0.85rem;
  background: rgba(0, 0, 0, 0.16);
}

.small {
  margin: 0;
  text-align: center;
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.55);
}

.small.bad {
  color: #ff6b6b;
}

.demo {
  display: inline-block;
  margin-left: 6px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.bar {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}

.bar span {
  display: block;
  height: 100%;
  background: var(--color-neon);
  box-shadow: 0 0 12px var(--color-neon);
  transform-origin: left;
  transition: transform 0.1s linear;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.grid.waiting span {
  aspect-ratio: 9 / 16;
  border-radius: 12px;
  background: linear-gradient(110deg, rgba(255, 255, 255, 0.04) 30%, rgba(125, 255, 30, 0.16) 50%, rgba(255, 255, 255, 0.04) 70%) 0 0 / 300% 100%;
  animation: shimmer 1.4s calc(var(--i) * 0.12s) linear infinite;
}

.shot {
  padding: 0;
  aspect-ratio: 9 / 16;
  overflow: hidden;
  border: 2px solid transparent;
  border-radius: 12px;
  background: #000;
  animation: pop 0.45s calc(var(--n, 0) * 0.06s) ease-out both;
}

.shot img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.shot.on {
  border-color: var(--color-neon);
  box-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
}

@keyframes up {
  from {
    transform: translateY(100%);
  }
}

@keyframes fade {
  from {
    opacity: 0;
  }
}

@keyframes shimmer {
  to {
    background-position: -150% 0;
  }
}

@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.9);
  }
}
</style>
