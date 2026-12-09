<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SEASON } from '../config/season'
import { getAthlete, getAthleteResults, searchAthletes, type AthleteSearchResult } from '../services/worldAthletics'
import { checkSeason, type SeasonCheck } from '../wrap/support'
import TwLogo from '../components/TwLogo.vue'

/*
 * The front door: find yourself, then either play your wrap (60m and 100m sprinters for now) or,
 * for every other discipline, see a taste of your season and get told when your game is ready.
 * /?athlete=ID opens an athlete straight away (the wrap sends non-sprinters back here).
 */

interface Picked {
  id: number
  name: string
  country: string
}

const route = useRoute()
const router = useRouter()

const query = ref('')
const athletes = ref<AthleteSearchResult[]>([])
const searched = ref(false)
const searching = ref(false)
const picked = ref<Picked | null>(null)
const season = ref<SeasonCheck | null>(null)
const checking = ref(false)
const error = ref('')

const email = ref('')
const signup = ref<'idle' | 'sending' | 'done' | 'failed'>('idle')

/*
 * Searches as you type: a pause in typing (or Enter) runs it. Answers that come back after a newer
 * search started are dropped, so the list always matches what's in the box.
 */
const MIN_LETTERS = 3
let latest = 0
let debounce = 0

async function search() {
  clearTimeout(debounce)
  const name = query.value.trim()
  if (name.length < MIN_LETTERS) return
  const ticket = ++latest
  searching.value = true
  error.value = ''
  try {
    const found = rank(await searchAthletes(name), name).slice(0, 8)
    if (ticket !== latest) return
    athletes.value = found
    searched.value = true
  } catch {
    if (ticket === latest) error.value = 'Search failed. Try again in a moment.'
  } finally {
    if (ticket === latest) searching.value = false
  }
}

/** "Ziga Ben" should put Žiga Benko first: every typed word starting a name word, accents ignored */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
function rank(found: AthleteSearchResult[], typed: string) {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  const score = (athlete: AthleteSearchResult) => {
    const parts = plain(`${athlete.firstname} ${athlete.lastname}`).split(/[\s-]+/)
    return words.filter((word) => parts.some((part) => part.startsWith(word))).length
  }
  // Stable: World Athletics' own order breaks ties
  return found
    .map((athlete, i) => ({ athlete, i, score: score(athlete) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ athlete }) => athlete)
}

watch(query, (value) => {
  clearTimeout(debounce)
  if (value.trim().length < MIN_LETTERS) {
    // Too short to search: clear the list, and drop answers still on their way
    latest++
    athletes.value = []
    searched.value = false
    searching.value = false
    return
  }
  debounce = window.setTimeout(search, 350)
})

async function pick(athlete: Picked) {
  picked.value = athlete
  season.value = null
  signup.value = 'idle'
  checking.value = true
  error.value = ''
  void router.replace({ query: { athlete: athlete.id } })
  // The API answers 404 when an athlete has no results in a season
  const results = await getAthleteResults(athlete.id, SEASON).catch(() => [])
  season.value = checkSeason(results)
  checking.value = false
}

function back() {
  picked.value = null
  season.value = null
  void router.replace({ query: {} })
}

async function joinWaitlist() {
  if (!picked.value || !season.value?.main) return
  signup.value = 'sending'
  try {
    const response = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value, athleteId: picked.value.id, discipline: season.value.main }),
    })
    signup.value = response.ok ? 'done' : 'failed'
  } catch {
    signup.value = 'failed'
  }
}

onMounted(async () => {
  const id = Number(route.query.athlete)
  if (!id) return
  checking.value = true
  const athlete = await getAthlete(id).catch(() => null)
  if (!athlete) {
    checking.value = false
    error.value = 'Couldn’t find that athlete. Search for them below.'
    return
  }
  await pick({ id, name: `${athlete.firstname} ${athlete.lastname}`, country: athlete.country })
})
</script>

<template>
  <main class="home">
    <header class="hero">
      <TwLogo :height="40" :tag="String(SEASON)" class="logo" />
      <h1>Race your<br /><span>season.</span></h1>
      <p class="lede">Every race of your {{ SEASON }}, replayed in a stadium built from your results. React to the gun, relive the highs and lows, and take on your rival at the line.</p>
    </header>

    <form v-if="!picked" class="search" role="search" @submit.prevent="search">
      <input
        v-model="query"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        autocapitalize="words"
        spellcheck="false"
        placeholder="Type your name, e.g. Žiga Benko"
        aria-label="Athlete name"
      />
      <span class="spinner" :class="{ on: searching }" aria-hidden="true" />
    </form>
    <p v-if="error" class="error">{{ error }}</p>

    <ul v-if="!picked && athletes.length" class="results">
      <li v-for="athlete in athletes" :key="athlete.id">
        <button type="button" @click="pick({ id: athlete.id, name: `${athlete.firstname} ${athlete.lastname}`, country: athlete.country })">
          <span class="name">{{ athlete.firstname }} <strong>{{ athlete.lastname }}</strong></span>
          <span class="meta">{{ athlete.country }}<template v-if="athlete.birthdate"> · {{ athlete.birthdate.slice(0, 4) }}</template></span>
        </button>
      </li>
    </ul>
    <p v-else-if="!picked && searched && !searching" class="hint">No athletes found. Try your name as it appears on World Athletics.</p>

    <section v-if="picked" class="card" :class="{ soon: season && !season.playable && !season.empty }" aria-live="polite">
      <button type="button" class="back" @click="back">← Search again</button>
      <p class="card-name">{{ picked.name }} <span>{{ picked.country }}</span></p>

      <p v-if="checking" class="checking">Checking your {{ SEASON }}…</p>

      <template v-else-if="season?.empty">
        <p class="card-title">No {{ SEASON }} results yet</p>
        <p class="card-text">World Athletics has no results for you this season. If that’s wrong, check back once your meets are published.</p>
      </template>

      <template v-else-if="season?.playable">
        <p class="card-title">Your {{ season.playableLabel }} wrap is <span>ready.</span></p>
        <p class="stats">
          <span><strong>{{ season.results }}</strong> races</span>
          <span><strong>{{ season.competitions }}</strong> meets</span>
          <span v-if="season.countries > 1"><strong>{{ season.countries }}</strong> countries</span>
          <span v-else><strong>{{ season.cities }}</strong> {{ season.cities === 1 ? 'city' : 'cities' }}</span>
        </p>
        <RouterLink class="play" :to="{ path: '/wrap', query: { athlete: picked.id } }">Play your {{ SEASON }} wrap →</RouterLink>
        <p class="small">Best on your phone, with sound on.</p>
      </template>

      <template v-else-if="season">
        <p class="card-title">Your {{ season.mainLabel }} wrap is <span>coming soon.</span></p>
        <p class="card-text">Sprints, hurdles, middle and long distance, the steeplechase, all the jumps and all the throws play today. Your event is next in line, and your season’s already waiting:</p>
        <p class="stats">
          <span v-if="season.best"><strong>{{ season.best }}</strong> SB</span>
          <span><strong>{{ season.competitions }}</strong> meets</span>
          <span v-if="season.countries > 1"><strong>{{ season.countries }}</strong> countries</span>
          <span v-else><strong>{{ season.cities }}</strong> {{ season.cities === 1 ? 'city' : 'cities' }}</span>
        </p>
        <form v-if="signup !== 'done'" class="notify" @submit.prevent="joinWaitlist">
          <label for="notify-email">Get one email when your {{ season.mainLabel }} wrap is ready</label>
          <div>
            <input id="notify-email" v-model="email" type="email" required autocomplete="email" placeholder="you@email.com" />
            <button type="submit" :disabled="signup === 'sending'">{{ signup === 'sending' ? '…' : 'Notify me' }}</button>
          </div>
          <p v-if="signup === 'failed'" class="error">Couldn’t save that. Try again in a moment.</p>
          <p class="small">Just that one email. No newsletter, no spam.</p>
        </form>
        <p v-else class="done">You’re on the list for the {{ season.mainLabel }} wrap. ✓</p>
        <RouterLink class="demo" to="/wrap">Meanwhile: try a demo wrap →</RouterLink>
      </template>
    </section>

    <footer class="foot">
      <p>Results from World Athletics. Not affiliated with World Athletics.</p>
      <a href="/2025/">Looking for TrackWrapped 2025?</a>
    </footer>
  </main>
</template>

<style scoped>
.home {
  min-height: 100dvh;
  max-width: 560px;
  margin: 0 auto;
  padding: max(48px, calc(env(safe-area-inset-top) + 32px)) 16px max(32px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 24px;
  color: #fff;
  font-family: 'Archivo', system-ui, sans-serif;
}

:global(body:has(.home)) {
  background: radial-gradient(ellipse at 50% -10%, rgba(125, 255, 30, 0.14), #000 60%) #000;
}

p {
  margin: 0;
}

.logo {
  margin-bottom: 18px;
}

h1 {
  margin: 10px 0 14px;
  font-size: clamp(2.8rem, 14vw, 4.6rem);
  line-height: 0.92;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.02em;
  text-transform: uppercase;
}

h1 span,
.card-title span {
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.4);
}

.lede {
  font-size: 1rem;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.75);
}

.search {
  position: relative;
  display: flex;
}

.search input {
  padding-right: 48px;
}

/* Searching as you type: a small ring inside the box */
.spinner {
  position: absolute;
  top: 50%;
  right: 16px;
  width: 18px;
  height: 18px;
  margin-top: -9px;
  border: 2px solid rgba(125, 255, 30, 0.25);
  border-top-color: var(--color-neon);
  border-radius: 50%;
  opacity: 0;
  transition: opacity 0.2s;
  animation: spin 0.7s linear infinite;
  pointer-events: none;
}

.spinner.on {
  opacity: 1;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.search input,
.notify input {
  flex: 1;
  min-width: 0;
  padding: 15px 16px;
  font: 500 1rem 'Archivo', sans-serif;
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 14px;
}

.search input:focus,
.notify input:focus {
  outline: none;
  border-color: var(--color-neon);
  box-shadow: 0 0 0 3px rgba(125, 255, 30, 0.2);
}

.notify button,
.play {
  padding: 15px 20px;
  font: 800 0.9rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border: 0;
  border-radius: 14px;
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.35);
  cursor: pointer;
}

.notify button:disabled {
  opacity: 0.6;
}

.results {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.results button {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  width: 100%;
  padding: 15px 16px;
  font: inherit;
  text-align: left;
  color: #fff;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  cursor: pointer;
}

.results button:hover,
.results button:focus-visible {
  border-color: var(--color-neon);
}

.name strong {
  font-weight: 800;
  text-transform: uppercase;
}

.meta {
  flex: none;
  font-size: 0.8rem;
  letter-spacing: 0.1em;
  color: rgba(255, 255, 255, 0.55);
}

.hint,
.small {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.error {
  font-size: 0.85rem;
  color: #ff6b6b;
}

.card {
  display: grid;
  gap: 16px;
  padding: 20px;
  background: rgba(125, 255, 30, 0.05);
  border: 1px solid rgba(125, 255, 30, 0.4);
  border-radius: 20px;
  animation: rise 0.4s ease-out;
}

.card.soon {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.2);
}

.back {
  justify-self: start;
  padding: 0;
  font: 600 0.8rem 'Archivo', sans-serif;
  color: rgba(255, 255, 255, 0.6);
  background: none;
  border: 0;
  cursor: pointer;
}

.card-name {
  font-size: 1.1rem;
  font-weight: 800;
  text-transform: uppercase;
}

.card-name span {
  margin-left: 6px;
  font-size: 0.75rem;
  letter-spacing: 0.2em;
  color: var(--color-neon);
}

.checking {
  font-weight: 700;
  color: rgba(255, 255, 255, 0.7);
  animation: pulse 1.2s ease-in-out infinite;
}

.card-title {
  font-size: clamp(1.8rem, 8vw, 2.4rem);
  line-height: 1;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
}

.card-text {
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.75);
}

.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  font-size: 0.75rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
}

.stats strong {
  display: block;
  font-size: 1.6rem;
  letter-spacing: 0;
  font-weight: 900;
  color: #fff;
}

.play {
  display: block;
  padding: 18px;
  text-align: center;
  text-decoration: none;
  font-size: 1rem;
}

.notify {
  display: grid;
  gap: 8px;
}

.notify label {
  font-size: 0.85rem;
  font-weight: 700;
}

.notify div {
  display: flex;
  gap: 8px;
}

.done {
  font-weight: 800;
  color: var(--color-neon);
}

.demo {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--color-neon);
}

.foot {
  margin-top: auto;
  display: grid;
  gap: 6px;
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.45);
}

.foot a {
  color: rgba(255, 255, 255, 0.7);
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}

@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
