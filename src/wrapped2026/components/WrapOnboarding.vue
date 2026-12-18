<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { SEASON } from '../config/season'
import { parseSpotifyLink, SUGGESTED_SONGS } from '../wrap/spotify'
import { inAppBrowser, openInBrowserUrl } from '../wrap/inApp'

/*
 * Before the stadium: one question per screen, one tap each.
 *   0. Only on Android inside Instagram & co: open it in Chrome (their browser won't start the song)
 *   1. Your walk-out song (tap one and it moves on)
 *   2. Photo finish camera: yes or no (the permission is asked right there, in context)
 *   3. How to play: one screen per tap, showing the word that flashes up when it's time. Then a recap
 *      of all of them with the way in.
 * Returning players start on the recap with their choices as small chips they can change.
 */

const props = defineProps<{
  /** Asks for the camera; false when refused or unavailable */
  requestCamera: () => Promise<boolean>
  /** Runs start on the gun; jumps and throws when you're ready */
  kind: 'run' | 'jump' | 'throw'
  /** Jumps and throws: the event's own rule (the vault plants, the discus spins) */
  rule?: { title: [string, string]; text: string; warn: string; moment: string; cue?: string; start?: string; note?: string }
  /** The steeplechase: one more tap, at the water jump */
  steeple?: boolean
  /** A combined event's medley: the gun, the hurdles, then the long jump board */
  medley?: boolean
}>()

/** The only rule, per event */
const MEDLEY_RULE = {
  title: ['Tap when the', 'gun fires'] as [string, string],
  text: 'The race runs itself, over the hurdles. Then the long jump: tap again right on the board.',
  warn: 'Tap too early and it’s a false start.',
  moment: 'take off',
}
const rule = props.rule ?? (props.medley ? MEDLEY_RULE : undefined) ?? {
  run: {
    title: ['Tap when the', 'gun fires'],
    text: 'That’s it. The race runs itself. Tap once more to dip at the finish line.',
    warn: 'Tap too early and it’s a false start.',
    moment: 'cross the line',
  },
  jump: {
    title: ['Tap to', 'run, then jump'],
    text: 'One tap starts your run-up. The run-up runs itself. Tap again right on the board.',
    warn: 'Too late and you’re over the board: red flag.',
    moment: 'take off',
  },
  throw: {
    title: ['Tap to', 'run, then throw'],
    text: 'One tap starts your run-up. The run-up runs itself. Tap again to release at the line.',
    warn: 'Too late and you’re over the line: red flag.',
    moment: 'let it fly',
  },
}[props.kind]
/*
 * How to play, one screen per tap, in the order they come: what you'll see, what to do, what goes
 * wrong. Then a recap with the setup chips and the way in. Field events take their words from the
 * event's own rules.
 */
type HowIcon = 'gun' | 'season' | 'water' | 'finish' | 'go' | 'target'
type Tip = {
  icon: HowIcon
  title: [string, string]
  text: string
  warn?: string
  /** The word that flashes up in the game when it's time to tap */
  show?: string
  tap: boolean
  /** One line for the recap */
  recap: string
  note: string
}
/** Line icons on a 24 grid */
const ICONS: Record<HowIcon, string[]> = {
  gun: ['M3 8h14l1.5-1.5H21V11h-3.5l-1 2H11l-1 6H6l1-6H3z', 'M11 13l1 2h2'],
  season: ['M9 3h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M4 7v12a2 2 0 0 0 2 2h10', 'M10.5 9h6M10.5 12.5h4'],
  water: ['M5 10h14M7 10V6M17 10V6', 'M2 17c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2'],
  finish: ['M5 21V3', 'M5 4h14v9H5', 'M5 8.5h14M9.7 4v9M14.3 4v9'],
  go: ['M4 12h15M13 6l6 6-6 6'],
  target: ['M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z'],
}
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const tips = computed<Tip[]>(() => {
  const season: Tip = {
    icon: 'season',
    title: ['Then relive', 'your season'],
    text: 'The race runs by itself and stops on your big days. Read the story, then tap to run on.',
    tap: false,
    recap: 'Relive your season',
    note: 'Read on the big days, tap to run on.',
  }
  if (props.kind === 'run') {
    return [
      {
        icon: 'gun',
        title: ['Tap when the', 'gun fires'],
        text: 'On your marks… set… BANG. Tap anywhere on the screen the moment it goes off.',
        warn: 'Tap before the gun and it’s a false start.',
        tap: true,
        recap: 'Tap when the gun fires',
        note: 'Not before: that’s a false start.',
      },
      season,
      ...(props.steeple
        ? [
            {
              icon: 'water',
              title: ['Tap at the', 'water jump'],
              text: 'When “Jump!” flashes up, tap to clear the water.',
              warn: 'Miss it and you’re going in.',
              show: 'Jump!',
              tap: true,
              recap: 'Tap “Jump!” at the water',
              note: 'Miss it and you’re going in.',
            } satisfies Tip,
          ]
        : []),
      props.medley
        ? {
            icon: 'target',
            title: ['Then the', 'long jump'],
            text: 'After the hurdles you’re on the runway. When “Jump!” flashes up, tap right on the board.',
            warn: 'Too late and you’re over the board: red flag.',
            show: 'Jump!',
            tap: true,
            recap: 'Tap “Jump!” on the board',
            note: 'Too late is a red flag.',
          }
        : {
            icon: 'finish',
            title: ['Tap to dip', 'at the line'],
            text: 'When “Dip!” flashes up at the finish, tap to lean for the line.',
            warn: 'Time it right to win the photo finish.',
            show: 'Dip!',
            tap: true,
            recap: 'Tap “Dip!” at the line',
            note: 'Time it right to win the photo finish.',
          },
    ]
  }
  const circle = /circle/i.test(props.rule?.start ?? '')
  const cue = props.rule?.cue ?? (props.kind === 'jump' ? 'Jump!' : 'Throw!')
  const when = props.rule?.note?.replace(/^Then tap again\s*/i, '') ?? ''
  return [
    {
      icon: 'go',
      title: circle ? ['Tap to step', 'into the circle'] : ['Tap to start', 'your run-up'],
      text: circle ? 'Tap anywhere when you’re ready. You spin by yourself.' : 'Tap anywhere when you’re ready. The run-up runs itself.',
      tap: true,
      recap: props.rule?.start ?? 'Tap to start',
      note: circle ? 'You spin by yourself.' : 'The run-up runs itself.',
    },
    season,
    {
      icon: 'target',
      title: ['Then tap', `“${cue}”`],
      text: `When “${cue}” flashes up, tap${when ? ` ${when}` : ''}.`,
      warn: props.rule?.warn,
      show: cue,
      tap: true,
      recap: `Tap “${cue}”`,
      note: `${when ? `${capitalise(when)}. ` : ''}${props.rule?.warn ?? ''}`,
    },
  ]
})
const headline = computed(() => [props.steeple ? 'Three taps.' : 'Two taps.', 'One season.'])

const emit = defineEmits<{
  /** A Spotify URI, or null for no music */
  song: [uri: string | null]
  start: [camera: boolean]
}>()

/*
 * Opened from Instagram & co on Android: that browser won't start the song on the gun (iPhones do),
 * so the first screen offers Chrome. Anywhere else this screen doesn't exist.
 */
const inApp = inAppBrowser()
const escapeUrl = inApp?.os === 'android' ? openInBrowserUrl('android') : null

const SONG_KEY = 'tw-spotify'
const CAMERA_KEY = 'tw-camera'

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode: choices just aren't remembered
  }
}

const storedSong = read(SONG_KEY)
const storedCamera = read(CAMERA_KEY)
/** "none" means they chose silence */
const song = ref<string | null>(storedSong)
const camera = ref(storedCamera === '1')
const firstStep = storedSong && storedCamera ? 3 : 1
const step = ref(escapeUrl ? 0 : firstStep)
/** The progress dots: the Chrome screen counts as a step when it's there */
const steps = escapeUrl ? [0, 1, 2, 3] : [1, 2, 3]
/** Changing one choice from the last screen goes straight back to it */
const editing = ref(false)
/** Which how-to screen is up; past the last one is the recap. Returning players go straight to it */
const tip = ref(firstStep === 3 ? Number.POSITIVE_INFINITY : 0)
const current = computed(() => tips.value[Math.min(tip.value, tips.value.length - 1)]!)

const pasting = ref(false)
const link = ref('')
const linkError = ref('')
const linkInput = ref<HTMLInputElement>()
const cameraRefused = ref(false)
const asking = ref(false)

const songLabel = computed(() => {
  if (!song.value || song.value === 'none') return 'No music'
  return SUGGESTED_SONGS.find((s) => s.uri === song.value)?.title ?? 'Your Spotify pick'
})

function chooseSong(uri: string | null) {
  song.value = uri ?? 'none'
  write(SONG_KEY, song.value)
  emit('song', uri)
  // A beat to see it light up, then on
  setTimeout(() => (step.value = editing.value ? 3 : 2), 260)
}

async function openPaste() {
  pasting.value = true
  await nextTick()
  linkInput.value?.focus()
}

function useLink() {
  const uri = parseSpotifyLink(link.value)
  if (!uri) {
    linkError.value = /spotify\.link/.test(link.value)
      ? 'Short links don’t work: open it in Spotify, then Share → Copy link.'
      : 'That isn’t a Spotify link. In Spotify: Share → Copy link.'
    return
  }
  linkError.value = ''
  pasting.value = false
  chooseSong(uri)
}

async function chooseCamera(yes: boolean) {
  cameraRefused.value = false
  if (yes) {
    asking.value = true
    const granted = await props.requestCamera()
    asking.value = false
    if (!granted) {
      cameraRefused.value = true
      return
    }
  }
  camera.value = yes
  write(CAMERA_KEY, yes ? '1' : '0')
  step.value = 3
}
</script>

<template>
  <div class="onboarding" @pointerdown.stop>
    <div class="dots" aria-hidden="true">
      <span v-for="n in steps" :key="n" :class="{ on: n === step, done: n < step }" />
    </div>

    <!-- 0. Android in-app browser: Chrome plays the song on the gun, this one doesn't -->
    <section v-if="step === 0 && inApp && escapeUrl" key="browser" class="step center">
      <div class="icon browser" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <rect x="16" y="4" width="32" height="56" rx="6" />
          <path d="M28 52h8" />
          <path d="M26 30l6 6 10-12" />
        </svg>
      </div>
      <h2>Open in<br /><span>Chrome</span></h2>
      <p class="lede">{{ inApp.app }}’s browser won’t start your music on the gun. Chrome will.</p>
      <a :href="escapeUrl" class="primary">Open in Chrome</a>
      <button type="button" class="text" @click="step = firstStep">Stay in {{ inApp.app }}</button>
      <p class="small">Nothing happened? Tap <strong>⋮</strong> at the top → <strong>Open in Chrome</strong></p>
    </section>

    <!-- 1. The song -->
    <section v-else-if="step === 1" key="song" class="step">
      <p class="eyebrow">TrackWrapped {{ SEASON }}</p>
      <h2>Pick your<br /><span>walk-out song</span></h2>
      <p class="lede">{{ props.kind === 'run' ? 'It drops the moment the gun fires.' : props.rule?.title[1].startsWith('spin') ? 'It drops as you step into the circle.' : 'It drops with your first stride.' }}</p>

      <div v-if="!pasting" class="songs">
        <button
          v-for="item in SUGGESTED_SONGS"
          :key="item.uri"
          type="button"
          class="song"
          :class="{ on: song === item.uri }"
          @click="chooseSong(item.uri)"
        >
          <strong>{{ item.title }}</strong>
          <span>{{ item.artist }}</span>
        </button>
      </div>

      <form v-else class="paste" @submit.prevent="useLink">
        <label for="spotify-link">Paste a Spotify song or playlist link</label>
        <input id="spotify-link" ref="linkInput" v-model="link" type="url" inputmode="url" placeholder="https://open.spotify.com/…" />
        <p class="help">In Spotify: <strong>Share → Copy link</strong>, then paste it here.</p>
        <p v-if="linkError" class="error">{{ linkError }}</p>
        <button type="submit" class="primary">Use this song</button>
        <button type="button" class="text" @click="pasting = false">← Back to the list</button>
      </form>

      <div v-if="!pasting" class="alternatives">
        <button type="button" class="text" @click="openPaste">Use my own Spotify link</button>
        <button type="button" class="text" @click="chooseSong(null)">No music</button>
      </div>
    </section>

    <!-- 2. The camera -->
    <section v-else-if="step === 2" key="camera" class="step center">
      <div class="icon camera" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <rect x="6" y="16" width="52" height="38" rx="8" />
          <path d="M22 16l4-7h12l4 7" />
          <circle cx="32" cy="35" r="11" />
        </svg>
        <span class="finish-line" />
      </div>
      <h2>Photo<br /><span>finish?</span></h2>
      <p class="lede">We snap you as you {{ rule.moment }}, like a real photo finish. The picture stays on your phone.</p>
      <p v-if="cameraRefused" class="error">The camera is blocked. You can allow it in your browser settings, or race without it.</p>
      <button type="button" class="primary" :disabled="asking" @click="chooseCamera(true)">{{ asking ? 'Asking…' : 'Yes, snap me' }}</button>
      <button type="button" class="text" @click="chooseCamera(false)">No thanks</button>
    </section>

    <!-- 3. How to play, one tap per screen -->
    <section v-else-if="tip < tips.length" :key="`tip-${tip}`" class="step center tip">
      <p class="eyebrow">How to play · {{ tip + 1 }} of {{ tips.length }}</p>
      <div class="demo" :class="current.icon" aria-hidden="true">
        <span v-if="current.show" class="cue">{{ current.show }}</span>
        <svg v-else viewBox="0 0 24 24" class="demo-icon"><path v-for="d in ICONS[current.icon]" :key="d" :d="d" /></svg>
        <span v-if="current.icon === 'gun'" class="bang">BANG!</span>
        <span v-if="current.icon === 'season'" class="continue"><i />Tap to continue</span>
        <span v-if="current.tap" class="finger"><span class="ring" /><span class="ring late" /><span class="dot" /></span>
      </div>
      <h2>{{ current.title[0] }}<br /><span>{{ current.title[1] }}</span></h2>
      <p class="lede">{{ current.text }}</p>
      <p v-if="current.warn" class="warn">{{ current.warn }}</p>
      <div class="pager" aria-hidden="true">
        <span v-for="(_, i) in tips" :key="i" :class="{ on: i === tip, done: i < tip }" />
      </div>
      <button type="button" class="primary" @click="tip++">Got it</button>
      <button type="button" class="text" @click="tip = tips.length">Skip</button>
    </section>

    <!-- The recap, then in -->
    <section v-else key="ready" class="step ready">
      <p class="eyebrow">How to play</p>
      <h2>{{ headline[0] }}<br /><span>{{ headline[1] }}</span></h2>

      <ol class="howto">
        <li v-for="(item, i) in tips" :key="item.recap" :style="{ animationDelay: `${150 + i * 120}ms` }">
          <span class="howto-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path v-for="d in ICONS[item.icon]" :key="d" :d="d" /></svg>
          </span>
          <span class="howto-text">
            <strong>{{ item.recap }}</strong>
            <span>{{ item.note }}</span>
          </span>
          <span v-if="item.tap" class="howto-tap" aria-hidden="true">Tap</span>
        </li>
      </ol>
      <button type="button" class="text again" @click="tip = 0">↻ Show me step by step</button>

      <div class="setup">
        <button type="button" class="chip" @click="(editing = true), (step = 1)"><span aria-hidden="true">♫</span> {{ songLabel }}</button>
        <button type="button" class="chip" @click="(editing = true), (step = 2)">
          <span aria-hidden="true">{{ camera ? '◉' : '○' }}</span> {{ camera ? 'Photo finish on' : 'No photo finish' }}
        </button>
      </div>

      <button type="button" class="primary big" @click="emit('start', camera)">Enter the stadium</button>
      <p class="small">🔊 Sound up: it’s a stadium in there</p>
    </section>
  </div>
</template>

<style scoped>
.onboarding {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: auto auto 1fr;
  padding: max(20px, calc(env(safe-area-inset-top) + 12px)) 0 max(20px, env(safe-area-inset-bottom));
  overflow-y: auto;
  color: #fff;
  font-family: 'Archivo', system-ui, sans-serif;
  /* Solid underneath: the stadium is already built behind this and mustn't show through */
  background: radial-gradient(ellipse at 50% 0%, rgba(125, 255, 30, 0.12), transparent 65%), #000;
}

p {
  margin: 0;
}

.dots {
  display: flex;
  justify-content: center;
  gap: 8px;
  padding-bottom: 8px;
}

.dots span {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.2);
  transition:
    width 0.3s,
    background 0.3s;
}

.dots .done {
  background: rgba(125, 255, 30, 0.5);
}

.dots .on {
  width: 24px;
  background: var(--color-neon);
}

.step {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(100%, 460px);
  margin: 0 auto;
  padding: 12px 20px 0;
  animation: step-in 0.4s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.step.center {
  align-items: center;
  justify-content: center;
  text-align: center;
}

.eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  font-stretch: 112%;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--color-neon);
}

h2 {
  margin: 0;
  font-size: clamp(2.2rem, 11vw, 3.4rem);
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
}

h2 span {
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.4);
}

.lede {
  font-size: 1.05rem;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.8);
}

/* ---- Songs: big rows, one tap */

.songs {
  display: grid;
  gap: 8px;
  margin-top: 4px;
}

.song {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding: 16px 18px;
  text-align: left;
  color: #fff;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  cursor: pointer;
  transition:
    background 0.2s,
    border-color 0.2s,
    transform 0.15s;
}

.song:active {
  transform: scale(0.98);
}

.song strong {
  font: 800 1.05rem/1.1 'Archivo', sans-serif;
  font-stretch: 112%;
}

.song span {
  flex: none;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.song.on {
  background: rgba(125, 255, 30, 0.14);
  border-color: var(--color-neon);
}

.song.on span {
  color: var(--color-neon);
}

.alternatives {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 2px 8px;
}

.paste {
  display: grid;
  gap: 10px;
  margin-top: 6px;
}

.paste label {
  font-weight: 800;
}

.paste input {
  padding: 16px;
  font: 500 1rem 'Archivo', sans-serif;
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 14px;
}

.paste input:focus {
  outline: none;
  border-color: var(--color-neon);
}

.help {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.65);
}

/* ---- Buttons */

.primary {
  display: block;
  box-sizing: border-box;
  width: min(100%, 340px);
  text-align: center;
  text-decoration: none;
  padding: 18px;
  font: 800 1rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border: 0;
  border-radius: 999px;
  box-shadow: 0 0 28px rgba(125, 255, 30, 0.45);
  cursor: pointer;
}

.paste .primary {
  width: 100%;
}

.primary.big {
  padding: 20px;
  font-size: 1.1rem;
}

.primary:disabled {
  opacity: 0.6;
}

.text {
  padding: 10px 4px;
  font: 700 0.85rem 'Archivo', sans-serif;
  color: rgba(255, 255, 255, 0.7);
  background: none;
  border: 0;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 6px 0;
}

.chip {
  padding: 9px 14px;
  font: 700 0.8rem 'Archivo', sans-serif;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 999px;
  cursor: pointer;
}

.warn {
  font-size: 0.85rem;
  font-weight: 700;
  color: #ff8a8a;
}

.small {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.error {
  font-size: 0.85rem;
  color: #ff6b6b;
}

/* ---- How to play */

.step.ready {
  gap: 16px;
  justify-content: center;
}

.ready h2 {
  font-size: clamp(2.2rem, 11.5vw, 3.2rem);
}

.howto {
  display: grid;
  gap: 10px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  counter-reset: how;
}

.howto li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 14px 14px 12px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  animation: how-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.howto-icon {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  background: rgba(125, 255, 30, 0.1);
  border: 1px solid rgba(125, 255, 30, 0.45);
  border-radius: 12px;
  counter-increment: how;
}

/* The step's number in the corner */
.howto-icon::after {
  content: counter(how);
  position: absolute;
  top: -7px;
  left: -7px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  font: 900 0.65rem/1 'Archivo', sans-serif;
  color: #000;
  background: var(--color-neon);
  border-radius: 50%;
}

.howto-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: var(--color-neon);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.howto-text {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 3px;
}

.howto-text strong {
  font: 800 1rem/1.15 'Archivo', sans-serif;
  font-stretch: 112%;
}

.howto-text span {
  font-size: 0.82rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.62);
}

/* A little finger-tap badge on the steps that need one */
.howto-tap {
  flex: none;
  padding: 5px 9px;
  font: 900 0.62rem/1 'Archivo', sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border-radius: 999px;
  box-shadow: 0 0 14px rgba(125, 255, 30, 0.5);
  animation: tap 1.6s ease-in-out infinite;
}

.setup {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 2px;
}

.ready .primary {
  align-self: center;
}

.ready .small {
  text-align: center;
}

@keyframes how-in {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

/* ---- Illustrations */

.icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 128px;
  height: 128px;
  margin-bottom: 4px;
}

.icon svg {
  width: 84px;
  height: 84px;
  fill: none;
  stroke: var(--color-neon);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 10px rgba(125, 255, 30, 0.6));
}

.finish-line {
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: 50%;
  width: 3px;
  margin-left: -1.5px;
  background: #fff;
  box-shadow: 0 0 12px #fff;
  opacity: 0.7;
  animation: sweep 2.4s ease-in-out infinite;
}

.ring {
  position: absolute;
  width: 70px;
  height: 70px;
  border: 3px solid var(--color-neon);
  border-radius: 50%;
  animation: ring 1.4s ease-out infinite;
}

.ring.late {
  animation-delay: 0.7s;
}

.dot {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--color-neon);
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.8);
  animation: tap 1.4s ease-in-out infinite;
}

@keyframes step-in {
  from {
    opacity: 0;
    transform: translateX(24px);
  }
}

@keyframes ring {
  from {
    transform: scale(0.6);
    opacity: 1;
  }
  to {
    transform: scale(1.7);
    opacity: 0;
  }
}

@keyframes tap {
  0%,
  30%,
  100% {
    transform: scale(1);
  }
  10% {
    transform: scale(0.75);
  }
}

@keyframes sweep {
  0%,
  100% {
    transform: translateX(-46px);
  }
  50% {
    transform: translateX(46px);
  }
}

/* ---- How to play, one tap per screen */

.step.tip {
  /* The whole height under the dots, the card a little above the middle */
  grid-row: 2 / -1;
  padding-bottom: 8vh;
}

.tip h2 {
  font-size: clamp(1.9rem, 9.4vw, 2.7rem);
}

.tip .warn {
  margin: -4px 0 0;
  font-weight: 700;
}

/* A little screen showing what you'll see when it's time, and a finger tapping it */
.demo {
  position: relative;
  display: grid;
  place-items: center;
  width: min(260px, 72vw);
  height: 150px;
  margin-bottom: 4px;
  overflow: hidden;
  background: radial-gradient(circle at 50% 45%, rgba(125, 255, 30, 0.14), transparent 70%), #050505;
  border: 1px solid rgba(125, 255, 30, 0.3);
  border-radius: 22px;
  animation: how-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.demo-icon {
  width: 68px;
  height: 68px;
  fill: none;
  stroke: var(--color-neon);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 10px rgba(125, 255, 30, 0.6));
}

.demo.season .demo-icon {
  margin-bottom: 26px;
}

.cue {
  margin: -22px 30px 0 0;
  font: 900 clamp(2.4rem, 12.5vw, 3.2rem)/1 'Archivo', sans-serif;
  font-stretch: 112%;
  text-transform: uppercase;
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.8);
  animation: cue 1.8s ease-in-out infinite;
}

.bang {
  position: absolute;
  top: 16px;
  left: 18px;
  padding: 5px 9px;
  font: 900 0.9rem/1 'Archivo', sans-serif;
  letter-spacing: 0.06em;
  color: #000;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 0 24px #fff;
  animation: bang 1.8s ease-out infinite;
}

.continue {
  position: absolute;
  bottom: 16px;
  left: 50%;
  display: grid;
  gap: 6px;
  width: 140px;
  margin-left: -70px;
  font: 800 0.62rem/1 'Archivo', sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-align: center;
  color: rgba(255, 255, 255, 0.7);
}

.continue i {
  height: 3px;
  background: linear-gradient(var(--color-neon), var(--color-neon)) 0 0 / 0 100% no-repeat, rgba(255, 255, 255, 0.15);
  border-radius: 2px;
  animation: fill 2.6s linear infinite;
}

.finger {
  position: absolute;
  right: 4px;
  bottom: 2px;
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
}

.finger .ring {
  width: 40px;
  height: 40px;
  animation-duration: 1.8s;
  animation-delay: 0.7s;
}

.finger .ring.late {
  animation-delay: 1s;
}

.finger .dot {
  width: 22px;
  height: 22px;
  background: #fff;
  box-shadow: 0 0 18px rgba(255, 255, 255, 0.8);
  animation-duration: 1.8s;
  animation-delay: 0.7s;
}

.pager {
  display: flex;
  gap: 6px;
  margin: 4px 0 2px;
}

.pager span {
  width: 18px;
  height: 4px;
  background: rgba(255, 255, 255, 0.18);
  border-radius: 2px;
  transition: background 0.3s;
}

.pager .done {
  background: rgba(125, 255, 30, 0.45);
}

.pager .on {
  background: var(--color-neon);
}

.ready .again {
  align-self: center;
  margin-top: -6px;
  font-size: 0.72rem;
}

@keyframes cue {
  0%,
  30% {
    opacity: 0.25;
    transform: scale(0.85);
  }
  40%,
  80% {
    opacity: 1;
    transform: scale(1);
  }
  100% {
    opacity: 0.25;
    transform: scale(0.85);
  }
}

@keyframes bang {
  0%,
  30% {
    opacity: 0;
    transform: scale(0.5);
  }
  38% {
    opacity: 1;
    transform: scale(1.15);
  }
  70% {
    opacity: 1;
    transform: scale(1);
  }
  100% {
    opacity: 0;
  }
}

@keyframes fill {
  to {
    background-size: 100% 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .demo,
  .cue,
  .bang,
  .continue i,
  .howto li,
  .howto-tap,
  .ring,
  .dot,
  .finish-line,
  .step {
    animation: none;
  }
}
</style>
