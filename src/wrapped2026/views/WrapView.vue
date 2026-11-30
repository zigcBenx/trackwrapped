<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import WrapRun from '../components/WrapRun.vue'
import { demoStats, type WrapStats } from '../wrap/stats'
import { SEASON } from '../config/season'
import { eventFor } from '../wrap/events'

// /wrap?athlete=14759529 plays a real athlete's season; without an athlete it runs on demo data.
// ?name= overrides the display name; ?challenge=0.143&from=Alex arrives from a shared reaction card.
const route = useRoute()
const router = useRouter()

const athleteId = computed(() => (route.query.athlete ? Number(route.query.athlete) : null))
const stats = ref<WrapStats | null>(null)
const error = ref('')

watchEffect(async () => {
  error.value = ''
  if (!athleteId.value) {
    stats.value = demoStats
    return
  }
  stats.value = null
  try {
    const id = athleteId.value
    const response = await fetch(`/api/athletes/${id}/wrap?year=${SEASON}`)
    // Not a 60m/100m season (or no running at all): their "coming soon" card on the home page
    const comingSoon = () => router.replace({ path: '/', query: { athlete: id } })
    if (response.status === 404) return void comingSoon()
    if (!response.ok) throw new Error('Could not load the season. Try again in a moment.')
    const loaded = (await response.json()) as WrapStats
    if (!eventFor(loaded.discipline, loaded.sex)) return void comingSoon()
    stats.value = loaded
  } catch (e) {
    error.value = (e as Error).message
  }
})

const displayStats = computed(() =>
  stats.value && route.query.name ? { ...stats.value, athleteName: String(route.query.name) } : stats.value,
)
// The event the wrap stages: the athlete's main discipline (the demo is a 100m)
const event = computed(() => (displayStats.value ? (eventFor(displayStats.value.discipline, displayStats.value.sex) ?? eventFor('100m', null)!) : null))
const challenge = computed(() => {
  const reaction = Number(route.query.challenge)
  if (!route.query.challenge || !Number.isFinite(reaction)) return undefined
  return { reaction, from: String(route.query.from ?? 'a friend') }
})
</script>

<template>
  <WrapRun
    v-if="displayStats && event"
    :key="`${athleteId}-${event.key}`"
    :stats="displayStats"
    :event="event"
    :challenge="challenge"
  />
  <main v-else class="loading">
    <p class="eyebrow">TrackWrapped {{ SEASON }}</p>
    <p v-if="!error" class="message">Warming up<br />your season…</p>
    <template v-else>
      <p class="message">{{ error }}</p>
      <a href="/">Search another athlete</a>
    </template>
  </main>
</template>

<style scoped>
.loading {
  position: fixed;
  inset: 0;
  display: grid;
  place-content: center;
  gap: 16px;
  padding: 16px;
  text-align: center;
  background: #000;
  font-family: 'Archivo', system-ui, sans-serif;
}

.eyebrow {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.message {
  margin: 0;
  font-size: clamp(1.6rem, 7vw, 2.6rem);
  line-height: 1.05;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  animation: pulse 1.4s ease-in-out infinite;
}

a {
  color: var(--color-neon);
}

@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
