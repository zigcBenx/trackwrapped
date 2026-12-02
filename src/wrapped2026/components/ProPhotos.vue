<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { loadPhoto, type Photo } from '../wrap/posters'
import { computed } from 'vue'
import { MAKING_LINES, PACK, createPack, type Look, type ProShot } from '../wrap/proPhotos'

/*
 * The AI photo pack offer, as a bottom sheet: one button to start (it asks for a photo only if
 * there isn't one yet), about half a minute while the four shots arrive one by one, then tap the
 * one you like and it goes behind the cards. The shots are real (GPT image via /api/pro-photo);
 * payment isn't wired up yet, so nothing is charged.
 * When the photo doesn't show the face clearly, the shots keep it out of frame, and the sheet says why.
 */

const props = defineProps<{ photo: Photo | null; discipline: string }>()
const emit = defineEmits<{ close: []; use: [photo: Photo] }>()

type Step = 'offer' | 'making' | 'done'
const step = ref<Step>('offer')
const progress = ref(0)
const line = ref(MAKING_LINES[0]!)
/** By style id, as they arrive */
const arrived = ref<Record<string, ProShot>>({})
const shots = ref<ProShot[]>([])
const picked = ref(0)
const error = ref('')
/** Whether the shots keep the face, once the photo's been checked */
const chosen = ref<Look | null>(null)
const faceNote = computed(() => {
  if (!chosen.value || chosen.value.showFace) return ''
  const why = { small: 'Your face is small in this photo', unclear: 'Your face isn’t clear in this photo', hidden: 'We couldn’t see your face in this photo', clear: '' }[chosen.value.reason]
  return `${why}, so these shots keep it out of frame instead of guessing it. For shots that show your face, use a close, sharp photo looking at the camera.`
})
const input = ref<HTMLInputElement>()
let timer = 0
let closed = false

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

/** The wait: the bar creeps towards the usual half minute, and each shot shows up as it's ready */
async function make(photo: Photo) {
  step.value = 'making'
  progress.value = 0
  arrived.value = {}
  chosen.value = null
  const started = performance.now()
  const expected = 32000
  timer = window.setInterval(() => {
    const u = (performance.now() - started) / expected
    // Eases towards the end rather than sitting at 100% if the AI is slow today
    progress.value = Math.max(progress.value, 1 - Math.exp(-2.2 * u))
    line.value = MAKING_LINES[Math.floor((performance.now() - started) / 5000) % MAKING_LINES.length]!
  }, 100)
  try {
    const pack = await createPack(
      photo,
      props.discipline,
      (shot) => {
        arrived.value = { ...arrived.value, [shot.id]: shot }
      },
      (look) => {
        chosen.value = look
      },
    )
    if (closed) return
    // In the pack's own order, not the order they finished in
    shots.value = PACK.styles.map((style) => pack.find((shot) => shot.id === style.id)).filter((shot): shot is ProShot => Boolean(shot))
    picked.value = 0
    step.value = 'done'
  } catch (failure) {
    if (closed) return
    error.value = (failure as Error).message
    step.value = 'offer'
  } finally {
    clearInterval(timer)
    progress.value = 1
  }
}

function use() {
  const shot = shots.value[picked.value]
  if (shot) emit('use', shot.photo)
}

onBeforeUnmount(() => {
  closed = true
  clearInterval(timer)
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
        <p class="lede">One photo of you in. {{ PACK.styles.length }} floodlit, stadium-grade shots of you out, made for these cards.</p>
        <div class="styles">
          <figure v-for="style in PACK.styles" :key="style.id" class="style">
            <img :src="style.url" :alt="`${style.name} style example`" />
            <figcaption>{{ style.name }}</figcaption>
          </figure>
        </div>
        <ul class="points">
          <li>Your face, never a made-up one</li>
          <li>Ready in about 30 seconds</li>
          <li>Yours to keep</li>
        </ul>
        <input ref="input" type="file" accept="image/*" class="file" @change="onFile" />
        <button type="button" class="buy" @click="start">
          Create my pack <span class="price">{{ PACK.price }}</span>
        </button>
        <p class="small" :class="{ bad: error }">
          {{ error || (photo ? 'Uses the photo you added. Shows your face only if it’s clear in it; otherwise the shots keep it hidden.' : 'Pick a close, sharp photo of your face. If it isn’t clear, the shots keep it hidden.') }}
          <span class="demo">Beta · nothing is charged</span>
        </p>
        <p class="fine">Your photo goes to our AI partner (OpenAI, through OpenRouter) to make the pack. We don’t store it.</p>
      </template>

      <template v-else-if="step === 'making'">
        <p class="eyebrow">Making your pack · {{ Object.keys(arrived).length }}/{{ PACK.styles.length }}</p>
        <h2 class="title">{{ line }}</h2>
        <div class="bar" aria-hidden="true"><span :style="{ transform: `scaleX(${progress})` }" /></div>
        <p v-if="faceNote" class="note">{{ faceNote }}</p>
        <div class="grid">
          <div v-for="(style, i) in PACK.styles" :key="style.id" class="tile" :style="{ '--i': i }">
            <img v-if="arrived[style.id]" :src="arrived[style.id]!.url" :alt="`${style.name} shot`" class="arrive" />
            <span v-else class="wait" />
            <span class="label">{{ style.name }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <p class="eyebrow">Your pro pack</p>
        <h2 class="title">Pick your <em>shot.</em></h2>
        <div class="grid">
          <button
            v-for="(shot, i) in shots"
            :key="shot.id"
            type="button"
            class="tile shot"
            :class="{ on: i === picked }"
            :aria-label="`${shot.name}${i === picked ? ', selected' : ''}`"
            @click="picked = i"
          >
            <img :src="shot.url" :alt="`${shot.name} shot`" />
            <span class="label">{{ shot.name }}</span>
          </button>
        </div>
        <p v-if="faceNote" class="note">{{ faceNote }}</p>
        <button type="button" class="buy" @click="use">Put it behind my cards</button>
        <p class="small">Press and hold a shot to save it.</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.note {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(125, 255, 30, 0.3);
  background: rgba(125, 255, 30, 0.07);
  font-size: 0.82rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.85);
}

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
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.tile {
  position: relative;
  padding: 0;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  border: 2px solid transparent;
  border-radius: 14px;
  background: #000;
}

.tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 30%;
  display: block;
}

.tile .wait {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, rgba(255, 255, 255, 0.04) 30%, rgba(125, 255, 30, 0.16) 50%, rgba(255, 255, 255, 0.04) 70%) 0 0 / 300% 100%;
  animation: shimmer 1.4s calc(var(--i) * 0.15s) linear infinite;
}

.tile .arrive {
  animation: pop 0.6s ease-out both;
}

.tile .label {
  position: absolute;
  inset: auto 0 0;
  padding: 18px 8px 7px;
  font: 700 0.62rem/1 'Archivo', sans-serif;
  letter-spacing: 0.08em;
  text-align: left;
  text-transform: uppercase;
  color: #fff;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.8));
}

.shot.on {
  border-color: var(--color-neon);
  box-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
}

.fine {
  margin: 0;
  text-align: center;
  font-size: 0.62rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.4);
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
