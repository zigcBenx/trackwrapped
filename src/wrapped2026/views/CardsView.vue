<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import TwLogo from '../components/TwLogo.vue'
import { SEASON } from '../config/season'
import { ensureFonts } from '../wrap/draw'
import { ensurePosterFonts, loadPhoto, POSTERS, posterData, renderPoster, type Photo, type PosterData } from '../wrap/posters'
import { demoStats, type WrapStats } from '../wrap/stats'

/*
 * The design vote: all twenty share-card designs on one page, made from your own season and (if you
 * add one) your own photo. Tap up to three favourites and send them. /cards?athlete=ID, or the
 * demo season without an athlete.
 */

const MAX_PICKS = 3

const route = useRoute()
const athleteId = computed(() => (route.query.athlete ? Number(route.query.athlete) : null))

const stats = shallowRef<WrapStats | null>(null)
const loadError = ref('')
const posters = shallowRef<Array<{ no: string; name: string; url: string }>>([])
const photo = shallowRef<Photo | null>(null)
const photoBusy = ref(false)
const picks = ref<string[]>([])
const viewing = ref<number | null>(null)
const vote = ref<'idle' | 'sending' | 'done' | 'failed'>('idle')

let data: PosterData | null = null
let rendering = 0

async function renderAll() {
  if (!data) return
  const run = ++rendering
  const out: Array<{ no: string; name: string; url: string }> = []
  for (const design of POSTERS) {
    const canvas = renderPoster(design, data, photo.value)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (run !== rendering) {
      for (const p of out) URL.revokeObjectURL(p.url)
      return
    }
    if (!blob) continue
    out.push({ no: design.no, name: design.name, url: URL.createObjectURL(blob) })
    // Show them as they come, replacing the old set in place
    const previous = posters.value
    const next = [...out, ...previous.slice(out.length)]
    const replaced = previous[out.length - 1]
    if (replaced) URL.revokeObjectURL(replaced.url)
    posters.value = next
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
  }
}

async function addPhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  photoBusy.value = true
  try {
    photo.value = await loadPhoto(file)
    await renderAll()
  } finally {
    photoBusy.value = false
  }
}

function toggle(no: string) {
  if (vote.value === 'done') return
  const at = picks.value.indexOf(no)
  if (at >= 0) picks.value.splice(at, 1)
  else if (picks.value.length < MAX_PICKS) picks.value.push(no)
  else picks.value = [...picks.value.slice(1), no]
}

async function sendVote() {
  if (!picks.value.length) return
  vote.value = 'sending'
  try {
    const response = await fetch('/api/poster-votes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ picks: picks.value, athleteId: athleteId.value }),
    })
    vote.value = response.ok ? 'done' : 'failed'
  } catch {
    vote.value = 'failed'
  }
}

function step(by: number) {
  if (viewing.value === null) return
  viewing.value = (viewing.value + by + posters.value.length) % posters.value.length
}

function onKey(event: KeyboardEvent) {
  if (viewing.value === null) return
  if (event.key === 'Escape') viewing.value = null
  if (event.key === 'ArrowRight') step(1)
  if (event.key === 'ArrowLeft') step(-1)
}

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  try {
    if (athleteId.value) {
      const response = await fetch(`/api/athletes/${athleteId.value}/wrap?year=${SEASON}`)
      if (!response.ok) throw new Error()
      stats.value = (await response.json()) as WrapStats
    } else stats.value = demoStats
  } catch {
    loadError.value = 'Couldn’t load that season, so here’s the demo one.'
    stats.value = demoStats
  }
  await ensureFonts()
  await ensurePosterFonts()
  data = posterData(stats.value!)
  await renderAll()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  rendering++
  for (const p of posters.value) URL.revokeObjectURL(p.url)
})
</script>

<template>
  <main class="cards">
    <header class="head">
      <TwLogo :height="22" />
      <h1>Pick the <span>best cards.</span></h1>
      <p class="lede">
        Twenty new share-card designs, made from {{ stats && athleteId ? `${stats.athleteName.split(' ')[0]}’s` : 'a demo' }} {{ SEASON }} season.
        Add your own photo to see them for real, then tap up to {{ MAX_PICKS }} favourites.
      </p>
      <p v-if="loadError" class="error">{{ loadError }}</p>
      <label class="photo" :class="{ busy: photoBusy }">
        <input type="file" accept="image/*" :disabled="photoBusy" @change="addPhoto" />
        <span>{{ photoBusy ? 'Adding your photo…' : photo ? '↻ Change photo' : '＋ Add your photo' }}</span>
      </label>
      <p class="small">Your photo stays on your phone. It’s never uploaded.</p>
    </header>

    <p v-if="!posters.length" class="printing">Printing the designs…</p>
    <ul class="grid">
      <li v-for="(poster, i) in posters" :key="poster.no" :class="{ picked: picks.includes(poster.no) }">
        <button type="button" class="thumb" :aria-label="`View ${poster.no} ${poster.name}`" @click="viewing = i">
          <img :src="poster.url" :alt="`Design ${poster.no}: ${poster.name}`" loading="lazy" />
        </button>
        <button type="button" class="pick" :aria-pressed="picks.includes(poster.no)" @click="toggle(poster.no)">
          <span class="no">{{ poster.no }}</span>
          <span class="name">{{ poster.name }}</span>
          <span class="heart">{{ picks.includes(poster.no) ? '♥' : '♡' }}</span>
        </button>
      </li>
    </ul>

    <!-- The vote bar -->
    <div class="vote" :class="{ on: picks.length }">
      <template v-if="vote !== 'done'">
        <p>
          <strong>{{ picks.length ? picks.join(' · ') : 'No picks yet' }}</strong>
          <span>{{ picks.length }}/{{ MAX_PICKS }}</span>
        </p>
        <button type="button" :disabled="!picks.length || vote === 'sending'" @click="sendVote">
          {{ vote === 'sending' ? 'Sending…' : vote === 'failed' ? 'Try again' : 'Send my vote' }}
        </button>
      </template>
      <p v-else class="thanks">Thanks! You voted for <strong>{{ picks.join(', ') }}</strong>.</p>
    </div>

    <!-- Full-size view -->
    <div v-if="viewing !== null && posters[viewing]" class="viewer" @click.self="viewing = null">
      <img :src="posters[viewing]!.url" :alt="`Design ${posters[viewing]!.no}: ${posters[viewing]!.name}`" />
      <div class="viewer-bar">
        <button type="button" aria-label="Previous design" @click="step(-1)">←</button>
        <button type="button" class="viewer-pick" :class="{ on: picks.includes(posters[viewing]!.no) }" @click="toggle(posters[viewing]!.no)">
          {{ picks.includes(posters[viewing]!.no) ? '♥' : '♡' }} {{ posters[viewing]!.no }} · {{ posters[viewing]!.name }}
        </button>
        <button type="button" aria-label="Next design" @click="step(1)">→</button>
      </div>
      <button type="button" class="viewer-close" aria-label="Close" @click="viewing = null">✕</button>
    </div>
  </main>
</template>

<style scoped>
.cards {
  min-height: 100dvh;
  max-width: 960px;
  margin: 0 auto;
  padding: max(32px, calc(env(safe-area-inset-top) + 20px)) 16px 120px;
  color: #fff;
  font-family: 'Archivo', system-ui, sans-serif;
}

:global(body:has(.cards)) {
  background: radial-gradient(ellipse at 50% -10%, rgba(125, 255, 30, 0.14), #000 60%) #000;
}

p {
  margin: 0;
}

.head {
  display: grid;
  gap: 12px;
  max-width: 560px;
  margin-bottom: 24px;
}

h1 {
  margin: 8px 0 0;
  font-size: clamp(2.2rem, 10vw, 3.4rem);
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
}

h1 span {
  color: var(--color-neon);
}

.lede {
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.78);
}

.photo {
  justify-self: start;
  padding: 14px 22px;
  font: 800 0.9rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border-radius: 999px;
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.35);
  cursor: pointer;
}

.photo.busy {
  opacity: 0.7;
}

.photo input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.small {
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.5);
}

.error {
  color: #ff6b6b;
  font-size: 0.85rem;
}

.printing {
  color: rgba(255, 255, 255, 0.6);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.grid li {
  display: grid;
  gap: 6px;
  animation: in 0.4s ease-out both;
}

.thumb {
  padding: 0;
  overflow: hidden;
  background: #111;
  border: 2px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  cursor: zoom-in;
  transition: border-color 0.2s;
}

.picked .thumb {
  border-color: var(--color-neon);
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.35);
}

.thumb img {
  display: block;
  width: 100%;
  aspect-ratio: 9 / 16;
  object-fit: cover;
}

.pick {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  font: 700 0.8rem 'Archivo', sans-serif;
  color: #fff;
  text-align: left;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  cursor: pointer;
}

.pick .no {
  font-weight: 900;
  color: var(--color-neon);
}

.pick .name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pick .heart {
  font-size: 1.1rem;
  color: var(--color-neon);
}

.picked .pick {
  background: rgba(125, 255, 30, 0.14);
  border-color: var(--color-neon);
}

.vote {
  position: fixed;
  z-index: 5;
  left: 50%;
  bottom: max(16px, env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  gap: 14px;
  width: min(calc(100% - 32px), 520px);
  padding: 10px 10px 10px 20px;
  background: rgba(10, 14, 8, 0.92);
  border: 1px solid rgba(125, 255, 30, 0.4);
  border-radius: 999px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transform: translateX(-50%);
}

.vote p {
  display: flex;
  flex: 1;
  gap: 10px;
  align-items: baseline;
  min-width: 0;
}

.vote strong {
  color: var(--color-neon);
  font-size: 1rem;
  white-space: nowrap;
}

.vote span {
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.5);
}

.vote button {
  padding: 14px 20px;
  font: 800 0.85rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border: 0;
  border-radius: 999px;
  cursor: pointer;
}

.vote button:disabled {
  opacity: 0.4;
}

.vote .thanks {
  padding: 8px 0;
}

.viewer {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  grid-template-rows: 1fr auto;
  place-items: center;
  gap: 12px;
  padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
  background: rgba(0, 0, 0, 0.97);
}

.viewer img {
  max-width: 100%;
  max-height: calc(100dvh - 110px);
  border-radius: 12px;
}

.viewer-bar {
  display: flex;
  gap: 10px;
  align-items: center;
}

.viewer-bar button,
.viewer-close {
  padding: 12px 16px;
  font: 800 0.9rem/1 'Archivo', sans-serif;
  color: #fff;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  cursor: pointer;
}

.viewer-bar .viewer-pick.on {
  color: #000;
  background: var(--color-neon);
  border-color: var(--color-neon);
}

.viewer-close {
  position: absolute;
  top: max(16px, env(safe-area-inset-top));
  right: 16px;
}

@keyframes in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
</style>
