<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { createSpotifyPlayer, parseSpotifyLink, type SpotifyController } from '../wrap/spotify'

/*
 * The walk-out song's player: Spotify's embed, chosen during onboarding and kept off-screen until
 * the race. In the race a small music button next to the sound one mutes it (pauses it) and back.
 * The iframe stays mounted the whole time (only slid away), otherwise the music would stop. The song
 * is cued, not played: it drops on the gun.
 */

const props = defineProps<{ inGame: boolean }>()
const emit = defineEmits<{ playing: [playing: boolean] }>()

const host = ref<HTMLElement>()
const loading = ref(false)
const loaded = ref(false)
const open = ref(false)
const playing = ref(false)
/** The drop was blocked (iPhones can refuse to start audio in an embed): ask for one tap */
const needsTap = ref(false)
const selected = ref<string | null>(null)
const link = ref('')
const error = ref('')
let controller: SpotifyController | null = null
let restarting = 0
let tapCheck = 0

const STORAGE_KEY = 'tw-spotify'
const MUTE_KEY = 'tw-music-off'

/** The player turned the music off: it stays paused, and doesn't drop on the gun */
const musicOff = ref(false)
/** The race wants the music now (it dropped and hasn't been hushed) */
let wanted = false

function remember(uri: string) {
  try {
    localStorage.setItem(STORAGE_KEY, uri)
  } catch {
    // Not remembered in private mode; it still plays now
  }
}

async function load(uri: string) {
  if (!host.value) return
  if (controller) {
    controller.loadUri(uri)
    return
  }
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    // The API swaps this element for its iframe, so it is ours, not Vue's
    const mount = document.createElement('div')
    host.value.append(mount)
    controller = await createSpotifyPlayer(mount, uri)
    controller.addListener('playback_update', ({ data }) => {
      // Playlists and albums roll on to the next preview by themselves; a single song stops after
      // its 30 seconds, so it starts over (full songs, for signed-in players, run their whole length)
      const ended = data.duration > 0 && data.position >= data.duration - 400
      if (ended && selected.value?.startsWith('spotify:track:') && performance.now() - restarting > 3000) {
        restarting = performance.now()
        // play() starts the track over; seek(0) + resume() doesn't once a preview has ended
        controller?.play()
      }
      const now = !data.isPaused
      if (now && needsTap.value) {
        // The one tap did it: tuck the player away again
        needsTap.value = false
        open.value = false
      }
      if (now !== playing.value) {
        playing.value = now
        emit('playing', now)
      }
    })
    loaded.value = true
  } catch {
    error.value = 'Spotify didn’t load. Check your connection and try again.'
  } finally {
    loading.value = false
  }
}

function pick(uri: string) {
  selected.value = uri
  error.value = ''
  remember(uri)
  void load(uri)
}

function useLink() {
  const uri = parseSpotifyLink(link.value)
  if (!uri) {
    error.value = /spotify\.link/.test(link.value)
      ? 'Short links don’t work here: open it in Spotify, then Share → Copy link.'
      : 'That isn’t a Spotify link. In Spotify: Share → Copy link.'
    return
  }
  link.value = ''
  pick(uri)
}

defineExpose({
  /** Cue a song (or silence) from onboarding */
  choose(uri: string | null) {
    if (uri) pick(uri)
    else {
      selected.value = null
      if (playing.value) controller?.pause()
    }
  },
  /** "Set": the stadium falls silent, the music too */
  hush() {
    wanted = false
    if (playing.value) controller?.pause()
  },
  /** The gun: the walk-out song drops (from the top). Call it inside the reaction tap. */
  drop() {
    if (!controller || !selected.value) return
    wanted = true
    if (musicOff.value) return
    controller.play()
    clearTimeout(tapCheck)
    tapCheck = window.setTimeout(() => {
      if (playing.value) return
      // Blocked (in-app browsers do this): bring the player up so ▶ is one tap away
      needsTap.value = true
      open.value = true
    }, 1500)
  },
})

/** The music button: off pauses the song; on brings it back (only once it has dropped) */
function toggleMusic() {
  if (needsTap.value) {
    open.value = true
    return
  }
  musicOff.value = !musicOff.value
  try {
    localStorage.setItem(MUTE_KEY, musicOff.value ? '1' : '0')
  } catch {
    // Not remembered in private mode
  }
  if (!controller) return
  if (musicOff.value) {
    if (playing.value) controller.pause()
  } else if (wanted && !playing.value) controller.resume()
}

/*
 * Leaving the page (home screen, another app, swiping Instagram's browser away) must stop the song:
 * in-app browsers keep the page alive in the background, so it would play on until the app is closed.
 * Coming back resumes it; if the phone refuses to without a tap, the pill asks for one.
 */
let pausedByLeaving = false
let resumeCheck = 0

function onLeave() {
  clearTimeout(tapCheck)
  clearTimeout(resumeCheck)
  if (!controller || !playing.value) return
  pausedByLeaving = true
  controller.pause()
}

function onVisibility() {
  if (document.hidden) return onLeave()
  if (!pausedByLeaving || !controller) return
  pausedByLeaving = false
  controller.resume()
  resumeCheck = window.setTimeout(() => {
    if (!playing.value) needsTap.value = true
  }, 1500)
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onLeave)
  // A returning player already chose to have music: cue their song again
  try {
    musicOff.value = localStorage.getItem(MUTE_KEY) === '1'
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && stored !== 'none') {
      selected.value = stored
      void load(stored)
    }
  } catch {
    // No storage, no remembered song
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onLeave)
  clearTimeout(tapCheck)
  clearTimeout(resumeCheck)
  controller?.destroy()
})
</script>

<template>
  <div class="spotify" :class="{ 'in-game': props.inGame, open }" @pointerdown.stop>
    <button
      v-if="loaded && selected && props.inGame"
      type="button"
      class="music-button"
      :class="{ off: musicOff && !needsTap, ask: needsTap }"
      :aria-label="needsTap ? 'Start the music' : musicOff ? 'Music on' : 'Music off'"
      :aria-pressed="!musicOff"
      @click="toggleMusic"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 18V5l11-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="17" cy="16" r="3" />
        <path v-if="musicOff && !needsTap" class="slash" d="M3 3l18 18" />
      </svg>
    </button>

    <div v-show="loaded" class="spotify-panel">
      <div ref="host" class="spotify-host" />
      <form class="spotify-link" @submit.prevent="useLink">
        <input v-model="link" type="url" inputmode="url" placeholder="Paste any Spotify song or playlist link" aria-label="Spotify link" />
        <button type="submit">Use</button>
      </form>
      <p v-if="needsTap && !error" class="spotify-ask">Tap ▶ on the player to start your song</p>
      <p v-else class="spotify-note" :class="{ bad: error }">
        {{ error || 'Previews are 30 seconds: a playlist keeps going, a song repeats. Signed in to Spotify in this browser: full songs.' }}
      </p>
      <button type="button" class="spotify-done" @click="open = false">Back to the race</button>
    </div>
  </div>
</template>

<style scoped>
.spotify {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 0 0 max(16px, env(safe-area-inset-bottom));
  pointer-events: none;
  font-family: 'Archivo', system-ui, sans-serif;
}

.spotify > * {
  pointer-events: auto;
}

/* ---- The player: off-screen until the pill brings it up */

.spotify-panel {
  position: absolute;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  display: grid;
  gap: 8px;
  width: min(calc(100% - 32px), 420px);
  padding: 8px;
  background: rgba(8, 10, 8, 0.92);
  border: 1px solid rgba(30, 215, 96, 0.35);
  border-radius: 16px;
  box-shadow: 0 16px 50px rgba(0, 0, 0, 0.6);
  transform: translate(-50%, calc(100% + 60px));
  transition: transform 0.4s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.in-game.open .spotify-panel {
  transform: translate(-50%, 0);
}

.spotify-host :deep(iframe) {
  display: block;
  width: 100%;
  border: 0;
  border-radius: 12px;
}

.spotify-link {
  display: flex;
  gap: 8px;
}

.spotify-link input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  font: 500 0.85rem 'Archivo', sans-serif;
  color: #fff;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 10px;
}

.spotify-link button,
.spotify-done {
  padding: 9px 14px;
  font: 800 0.78rem/1 'Archivo', sans-serif;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #000;
  background: #1ed760;
  border: 0;
  border-radius: 10px;
  cursor: pointer;
}

.spotify-done {
  padding: 12px;
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
}

.spotify-note {
  margin: 0 2px;
  font-size: 0.72rem;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.6);
}

.spotify-ask {
  margin: 0 2px;
  font-size: 0.9rem;
  font-weight: 800;
  color: #1ed760;
}

.spotify-note.bad {
  color: #ff6b6b;
}

/* ---- In the race: a small round button, left of the sound one */

.music-button {
  position: fixed;
  top: max(22px, calc(env(safe-area-inset-top) + 8px));
  right: 58px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  color: #fff;
  background: rgba(0, 0, 0, 0.32);
  border: 0;
  border-radius: 50%;
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  cursor: pointer;
}

.music-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.music-button.off {
  color: rgba(255, 255, 255, 0.5);
}

.music-button .slash {
  stroke: #fff;
}

.music-button.ask {
  color: #000;
  background: #1ed760;
  animation: nudge 1s ease-in-out infinite;
}

@keyframes nudge {
  50% {
    transform: scale(1.08);
  }
}

@media (prefers-reduced-motion: reduce) {
  .music-button.ask {
    animation: none;
  }
}
</style>
