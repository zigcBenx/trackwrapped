<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { loadPhoto, type Photo } from '../wrap/posters'
import { MAKING_LINES, PACK, createPack, makesLeft, prepare, setMakesLeft, type Prepared, type ProShot } from '../wrap/proPhotos'

/*
 * The AI photo pack, as a bottom sheet of four screens, one big button each:
 *   offer → "Get my pack"; photo → "Make my pack" (tap the photo to swap it); making → wait; done → "Use this one".
 * A pack comes with three tries again ("Try again · 3 left"), with the same photo or another one.
 * The photo screen checks the face straight away and says so on the photo itself (a neon box round
 * the face, or "face stays hidden"), so a better photo can be picked before anything is made.
 * The shots are real (GPT image via /api/pro-photo); payment isn't wired up yet, so nothing is charged.
 */

const props = defineProps<{ photo: Photo | null; discipline: string }>()
const emit = defineEmits<{ close: []; use: [photo: Photo] }>()

type Step = 'offer' | 'photo' | 'making' | 'done'
const step = ref<Step>('offer')
const progress = ref(0)
const line = ref(MAKING_LINES[0]!)
/** By style id, as they arrive */
const arrived = ref<Record<string, ProShot>>({})
const shots = ref<ProShot[]>([])
const picked = ref(0)
const error = ref('')
/** The photo the pack is made from: the card photo to start with, or one picked here */
const source = ref<Photo | null>(props.photo)
/** The face check of `source`, once it's back */
const prepared = ref<Prepared | null>(null)
const checking = ref(false)
/** Makes left from the purchase: the pack and its tries again */
const left = ref(makesLeft())
const retrying = computed(() => left.value > 0 && left.value < PACK.makes)
const input = ref<HTMLInputElement>()
let timer = 0
let closed = false
let checkId = 0

/** Where the face is on the preview, in percent */
const faceBox = computed(() => {
  const box = prepared.value?.box
  if (!box) return null
  const pad = 0.15 * (box[2] - box[0])
  return {
    left: `${(box[0] - pad) * 100}%`,
    top: `${(box[1] - pad) * 100}%`,
    width: `${(box[2] - box[0] + pad * 2) * 100}%`,
    height: `${(box[3] - box[1] + pad * 2) * 100}%`,
  }
})

// A new card photo becomes the pack's photo too, but not one of our own shots put behind the cards
watch(
  () => props.photo,
  (photo) => {
    if (photo && !shots.value.some((shot) => shot.photo === photo)) setSource(photo)
  },
)

function setSource(photo: Photo) {
  source.value = photo
  prepared.value = null
  if (step.value === 'photo') void check()
}

async function check() {
  const photo = source.value
  if (!photo || prepared.value) return
  const id = ++checkId
  checking.value = true
  error.value = ''
  try {
    const result = await prepare(photo)
    if (id === checkId) prepared.value = result
  } catch (failure) {
    if (id === checkId) error.value = (failure as Error).message
  } finally {
    if (id === checkId) checking.value = false
  }
}

/** "Get my pack": the purchase (free in the beta), unless there are makes left from the last one */
function buy() {
  if (left.value === 0) {
    left.value = PACK.makes
    setMakesLeft(left.value)
  }
  toPhoto()
}

function toPhoto() {
  step.value = 'photo'
  void check()
}

function pick() {
  input.value?.click()
}

async function onFile(event: Event) {
  const el = event.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  try {
    setSource(await loadPhoto(file))
  } catch {
    error.value = 'That photo didn’t open. Try another one.'
  }
}

/** The wait: the bar creeps towards the usual half minute, and each shot shows up as it's ready */
async function make() {
  if (!prepared.value || left.value === 0) return
  left.value -= 1
  setMakesLeft(left.value)
  step.value = 'making'
  progress.value = 0
  arrived.value = {}
  error.value = ''
  const started = performance.now()
  const expected = 30000
  timer = window.setInterval(() => {
    const u = (performance.now() - started) / expected
    // Eases towards the end rather than sitting at 100% if the AI is slow today
    progress.value = Math.max(progress.value, 1 - Math.exp(-2.2 * u))
    line.value = MAKING_LINES[Math.floor((performance.now() - started) / 5000) % MAKING_LINES.length]!
  }, 100)
  try {
    const pack = await createPack(prepared.value, props.discipline, (shot) => {
      arrived.value = { ...arrived.value, [shot.id]: shot }
    })
    if (closed) return
    // In the pack's own order, not the order they finished in
    shots.value = PACK.styles.map((style) => pack.find((shot) => shot.id === style.id)).filter((shot): shot is ProShot => Boolean(shot))
    picked.value = 0
    step.value = 'done'
  } catch (failure) {
    // Nothing came back, so it doesn't count
    left.value += 1
    setMakesLeft(left.value)
    if (closed) return
    error.value = (failure as Error).message
    step.value = 'photo'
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

// The preview: the same small JPEG that gets sent
const preview = computed(() => prepared.value?.upload ?? (source.value ? source.value.toDataURL('image/jpeg', 0.8) : ''))
</script>

<template>
  <div class="pro" role="dialog" aria-modal="true" aria-label="AI pro photo pack" @pointerdown.stop>
    <button type="button" class="scrim" aria-label="Close" @click="emit('close')" />
    <section class="sheet">
      <button v-if="step === 'photo'" type="button" class="back" aria-label="Back" @click="step = shots.length ? 'done' : 'offer'">‹</button>
      <button type="button" class="close" aria-label="Close" @click="emit('close')">✕</button>
      <input ref="input" type="file" accept="image/*" class="file" @change="onFile" />

      <template v-if="step === 'offer'">
        <p class="eyebrow">AI photo pack</p>
        <h2 class="title">Look like <em>a pro.</em></h2>
        <div class="grid">
          <figure v-for="style in PACK.styles" :key="style.id" class="tile">
            <img :src="style.url" :alt="`${style.name} style example`" />
            <figcaption class="label">{{ style.name }}</figcaption>
          </figure>
        </div>
        <button v-if="left > 0" type="button" class="buy" @click="toPhoto">
          Make my pack <span class="price">{{ left }} left</span>
        </button>
        <button v-else type="button" class="buy" @click="buy">
          Get my pack <span class="price">{{ PACK.price }}</span>
        </button>
        <p class="small"><span class="demo">Beta · free for now</span></p>
      </template>

      <template v-else-if="step === 'photo'">
        <p class="eyebrow">Step 1 of 2</p>
        <h2 class="title">Your <em>photo.</em></h2>

        <button v-if="!source" type="button" class="empty" @click="pick">
          <span class="plus">＋</span>
          <span>Add a photo</span>
        </button>
        <div v-else class="frame">
          <button type="button" class="preview" aria-label="Change photo" @click="pick">
            <img :src="preview" alt="Your photo" />
            <span v-if="faceBox && prepared?.look.showFace" class="face" :style="faceBox" />
            <span class="swap">↻ Change</span>
          </button>
          <span v-if="checking" class="chip"><span class="spin" />Finding your face…</span>
          <span v-else-if="prepared?.look.showFace" class="chip ok"><img v-if="prepared.face" :src="prepared.face" alt="" class="avatar" />✓ Face looks great</span>
          <span v-else-if="prepared" class="chip warn">Face not clear · it stays hidden</span>
        </div>

        <button v-if="source" type="button" class="buy" :disabled="!prepared" @click="make">
          {{ retrying ? 'Try again' : 'Make my pack' }}<span v-if="retrying" class="price">{{ left }} left</span>
        </button>
        <p v-if="error" class="small bad">{{ error }}</p>
        <p v-else class="fine">Close, sharp face = best shots. We don’t keep your photo.</p>
      </template>

      <template v-else-if="step === 'making'">
        <p class="eyebrow">{{ Object.keys(arrived).length }} / {{ PACK.styles.length }}</p>
        <h2 class="title making">{{ line }}</h2>
        <div class="bar" aria-hidden="true"><span :style="{ transform: `scaleX(${progress})` }" /></div>
        <div class="grid">
          <div v-for="(style, i) in PACK.styles" :key="style.id" class="tile" :style="{ '--i': i }">
            <img v-if="arrived[style.id]" :src="arrived[style.id]!.url" :alt="`${style.name} shot`" class="arrive" />
            <span v-else class="wait" />
            <span class="label">{{ style.name }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <p class="eyebrow">Your pack</p>
        <h2 class="title">Pick <em>one.</em></h2>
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
            <span v-if="i === picked" class="tick">✓</span>
          </button>
        </div>
        <button type="button" class="buy" @click="use">Use this one</button>
        <button v-if="left > 0" type="button" class="again" @click="toPhoto">↻ Try again · {{ left }} left</button>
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
  gap: 14px;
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

.close,
.back {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 2;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  color: rgba(255, 255, 255, 0.75);
  background: rgba(255, 255, 255, 0.08);
  font-size: 0.95rem;
}

.back {
  right: auto;
  left: 12px;
  font-size: 1.6rem;
  line-height: 1;
  padding-bottom: 4px;
}

.eyebrow {
  margin: 0;
  text-align: center;
  font: 800 0.7rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.title {
  margin: 0;
  text-align: center;
  font: italic 900 clamp(1.9rem, 9vw, 2.5rem) / 1 'Saira', 'Archivo', sans-serif;
  text-transform: uppercase;
  letter-spacing: -0.01em;
  min-height: 1em;
}

.title.making {
  font-size: clamp(1.4rem, 6.5vw, 1.9rem);
  min-height: 2em;
  display: grid;
  place-items: center;
}

.title em {
  color: var(--color-neon);
  text-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
}

.file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

/* The photo step */
.empty {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 10px;
  height: min(46dvh, 360px);
  border: 2px dashed rgba(125, 255, 30, 0.55);
  border-radius: 20px;
  color: #fff;
  background: rgba(125, 255, 30, 0.05);
  font: 800 1rem/1 'Archivo', sans-serif;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.plus {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  font-size: 2.2rem;
  color: #061200;
  background: var(--color-neon);
  box-shadow: 0 0 28px rgba(125, 255, 30, 0.45);
}

.frame {
  display: grid;
  justify-items: center;
  gap: 10px;
}

.preview {
  position: relative;
  padding: 0;
  border: 0;
  overflow: hidden;
  border-radius: 20px;
  background: #000;
  line-height: 0;
}

.preview img {
  display: block;
  max-width: 100%;
  max-height: min(46dvh, 420px);
}

.face {
  position: absolute;
  border: 3px solid var(--color-neon);
  border-radius: 14px;
  box-shadow:
    0 0 18px rgba(125, 255, 30, 0.7),
    inset 0 0 18px rgba(125, 255, 30, 0.35);
  animation: pop 0.5s ease-out both;
}

.swap {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 9px 13px;
  border-radius: 999px;
  font: 800 0.8rem/1 'Archivo', sans-serif;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #fff;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.35);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  font: 700 0.85rem/1 'Archivo', sans-serif;
  color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.08);
}

.chip.ok {
  color: #061200;
  background: var(--color-neon);
}

.chip.ok {
  padding-left: 5px;
}

.avatar {
  width: 30px;
  height: 30px;
  margin: -4px 0;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid #061200;
}

.chip.warn {
  color: #ffd27a;
  background: rgba(255, 190, 60, 0.14);
  border: 1px solid rgba(255, 190, 60, 0.4);
}

.spin {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: var(--color-neon);
  animation: spin 0.8s linear infinite;
}

.buy {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 4px;
  padding: 19px 20px;
  border: 0;
  border-radius: 999px;
  font: 900 1.05rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #061200;
  background: var(--color-neon);
  box-shadow: 0 0 28px rgba(125, 255, 30, 0.45);
  transition: opacity 0.2s;
}

.buy:disabled {
  opacity: 0.35;
  box-shadow: none;
}

.price {
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 0.9rem;
  background: rgba(0, 0, 0, 0.16);
}

.again {
  justify-self: center;
  padding: 10px 16px;
  border: 0;
  background: none;
  font: 700 0.85rem/1 'Archivo', sans-serif;
  color: rgba(255, 255, 255, 0.7);
}

.small {
  margin: 0;
  text-align: center;
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.55);
}

.small.bad {
  color: #ff6b6b;
}

.demo {
  display: inline-block;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.fine {
  margin: 0;
  text-align: center;
  font-size: 0.7rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.45);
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
  margin: 0;
  padding: 0;
  aspect-ratio: 3 / 4;
  max-height: 30dvh;
  width: 100%;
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

.shot {
  transition:
    transform 0.15s,
    opacity 0.15s;
}

.grid:has(.on) .shot:not(.on) {
  opacity: 0.6;
}

.shot.on {
  border-color: var(--color-neon);
  box-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
  transform: scale(1.02);
}

.tick {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  font: 900 1rem/1 'Archivo', sans-serif;
  color: #061200;
  background: var(--color-neon);
  box-shadow: 0 0 12px rgba(125, 255, 30, 0.6);
  animation: pop 0.3s ease-out both;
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

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
