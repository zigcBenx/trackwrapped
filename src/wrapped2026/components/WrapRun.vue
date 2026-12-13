<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { createIntroPlayer, type IntroPlayer } from '../intro/engine'
import { createExterior, EXTERIOR_SECONDS } from '../intro/scenes/exterior'
import { clamp01, easeOutCubic, easeOutExpo, fadeWindow, lerp, progress } from '../intro/math'
import { createSprintWrap, type SprintWrap } from '../wrap/sprintWrap'
import { createMedleyWrap } from '../wrap/medleyWrap'
import { createStadiumAudio } from '../wrap/audio'
import { ordinal, points, reactionTier, sbText, WORLD_CLASS_REACTION, type WrapStats } from '../wrap/stats'
import { cardBlob, renderTourCard, shareCard, shareCards } from '../wrap/shareCards'
import { ensurePosterFonts, loadPhoto, POSTERS, posterData, renderPoster, type Photo } from '../wrap/posters'
import { chosenSong, songInfo } from '../wrap/song'
import type { Song } from '../wrap/posters/kit'
import { SEASON } from '../config/season'
import { ensureFonts } from '../wrap/draw'
import { createPhotoFinish } from '../wrap/photoFinish'
import { recordPlay, recordReaction } from '../wrap/plays'
import { readingMs, storyRuns, type Chapter } from '../wrap/story'
import { funFacts } from '../wrap/funFacts'
import ProPhotos from './ProPhotos.vue'
import CardPack from './CardPack.vue'
import { partner } from '../wrap/partner'
import CardBack from './CardBack.vue'
import { guessFor } from '../wrap/guess'
import SpotifyDock from './SpotifyDock.vue'
import WrapOnboarding from './WrapOnboarding.vue'
import { actionFor, fallbackMark, FIELD_RULES, isDistance, type WrapEvent } from '../wrap/events'

/*
 * The interactive 100m wrap:
 *   tap to enter → cinematic intro → SET (heartbeat) → the gun fires at a random moment, your tap launches you
 *   → freeze-frame: your reaction vs your race-day best and world class → the race runs on by itself,
 *   slowing to bullet time at each holographic stat gate (a tap skips ahead) → tap to dip at the line
 *   (photo finish against your nemesis) → title card → share cards
 */

const props = defineProps<{
  stats: WrapStats
  event: WrapEvent
  /** Someone else's reaction time to beat, from a challenge link */
  challenge?: { from: string; reaction: number }
}>()

type Phase = 'enter' | 'exterior' | 'intro' | 'hold' | 'gun' | 'penalty' | 'run' | 'dip' | 'finish' | 'share'

const phase = ref<Phase>('enter')
const reaction = ref<number | null>(null)
const falseStarts = ref(0)
const waiting = ref(false)
/** Which stop the race is paused at: the reaction reveal or a stat gate */
const stopKind = ref<string | null>(null)
const holdMs = ref(0)
/** The chapter being told at the current stop */
const chapter = shallowRef<Chapter | null>(null)
const captionWords = computed(() => {
  if (!chapter.value) return []
  // Word by word, so the caption can be revealed like subtitles. A word can mix styles
  // ("*sees*." is a highlight plus a full stop), so each word is a group of styled pieces.
  const words: Array<{ parts: Array<{ text: string; hi: boolean }>; delay: number; space: boolean }> = []
  let open = false
  for (const run of storyRuns(chapter.value.story)) {
    for (const piece of run.text.split(/(\s+)/).filter(Boolean)) {
      if (/^\s+$/.test(piece)) {
        open = false
        if (words.length) words[words.length - 1]!.space = true
      } else if (open) {
        words[words.length - 1]!.parts.push({ text: piece, hi: run.hi })
      } else {
        words.push({ parts: [{ text: piece, hi: run.hi }], delay: words.length * 55, space: false })
        open = true
      }
    }
  }
  return words
})
const dipPrompt = ref(false)
/** The steeplechase's bell-lap water jump: "Jump!" while it's coming, a splash if you miss it (just for fun) */
const waterPrompt = ref(false)
const splashed = ref(false)
let waterState: 'waiting' | 'leapt' | 'fell' | 'done' = 'waiting'
const gunFlash = ref(false)
/** The photo-finish camera going off as you cross the line */
const photoFlash = ref(false)
let photoFlashed = false
/** This play, as the home page counts it */
let play: Promise<number | null> | null = null
const result = ref<{ title: string; detail: string; won: boolean } | null>(null)
/** `kind` is a classic card's kind, or "poster-07" for the photo posters */
/** `v`: the photo it was printed with (see photoVersion), or -1 when it doesn't use the photo */
const cards = shallowRef<Array<{ kind: string; label: string; url: string; blob: Blob; v: number }>>([])
/** Goes up with every photo put on the cards, so a card printed before it can wait for its reprint */
const photoVersion = ref(0)
/** The cards turned face up so far: each one flips the first time it's swiped to */
const revealed = shallowRef(new Set<string>())
/** The photo on the cards, small, for the photo screen before the pack */
const photoThumb = ref<string | null>(null)
/** The athlete's own photo behind the posters (it never leaves the phone) */
const userPhoto = shallowRef<Photo | null>(null)
const photoInput = ref<HTMLInputElement>()
const photoBusy = ref(false)
/** The AI photo pack sheet: open now, and opened at all */
const proOpen = ref(false)
const proOpened = ref(false)
const photoError = ref('')
/** The final stadium frame: the posters' backdrop until a photo is added */
let shareBackground: HTMLCanvasElement | null = null
/** The walk-out song for its card, looked up when the cards are dealt (null: no song, no card) */
let song: Song | null = null
/** After the finish: the guess, your photo and the card pack first ('pack'), then the deck */
const shareStage = ref<'pack' | 'deck'>('pack')
const guess = guessFor(props.stats)
/** How many cards are being printed; they appear one by one */
const cardsTotal = ref(0)
const printing = computed(() => cards.value.length < cardsTotal.value)
/** The card in the middle of the deck */
const activeCard = ref(0)
const deck = ref<HTMLElement>()

/*
 * After the first two cards, a card that asks for an email: the rest of the deck opens once one's typed
 * in. No confirmation step. Asked once per phone: it's remembered for every wrap after.
 */
const GATE_AT = 2
const EMAIL_KEY = 'tw-email'
const deckEmail = ref('')
const unlocked = ref(false)
try {
  unlocked.value = !!localStorage.getItem(EMAIL_KEY)
} catch {
  // Private mode: they're asked each time
}
const gated = computed(() => !unlocked.value && cardsTotal.value > GATE_AT)
/** The cards in the deck: while it's gated, the first two, then the email card */
const shownCards = computed(() => (gated.value ? cards.value.slice(0, GATE_AT) : cards.value))
const gateShown = computed(() => gated.value && cards.value.length >= GATE_AT)
const onGate = computed(() => gateShown.value && activeCard.value === GATE_AT)
const slots = computed(() => shownCards.value.length + (gateShown.value ? 1 : 0))
const gateInput = ref<HTMLInputElement>()
/** The broadcast profile the start-list sweep stops on */
const profileOn = ref(false)
const facts = funFacts(props.stats)

/*
 * Combined events: behind the blocks, the stadium scoreboard of their best one, event by event with the
 * points ticking up, all but the last. Then the last event, still to run: the race.
 */
const LEG_LABELS: Record<string, string> = {
  '110mH': '110m hurdles',
  '100mH': '100m hurdles',
  '60mH': '60m hurdles',
  'Long Jump': 'Long jump',
  'High Jump': 'High jump',
  'Shot Put': 'Shot put',
  'Pole Vault': 'Pole vault',
  'Discus Throw': 'Discus',
  'Javelin Throw': 'Javelin',
}
const board = (() => {
  const combined = props.stats.combined
  if (!combined || !props.event.combined) return null
  const done = combined.best.legs
  // Needs every event of it: a scoreboard with holes in it isn't one
  if (done.length < combined.order.length || !done.length) return null
  const scored = done.every((leg) => leg.points !== null)
  return {
    where: [combined.best.city, combined.best.place ? `${points(combined.best.total)} pts · ${ordinal(combined.best.place)}` : `${points(combined.best.total)} pts`]
      .filter(Boolean)
      .join(' · '),
    legs: done.map((leg) => ({ label: LEG_LABELS[leg.event] ?? leg.event, mark: leg.mark ?? '—', points: leg.points })),
    after: scored ? done.reduce((sum, leg) => sum + (leg.points ?? 0), 0) : null,
    count: done.length,
  }
})()
/** The scoreboard's running total, ticking up as each event lands */
const tally = ref(0)
const BOARD_ROW_MS = 380
const profileMs = board ? 1400 + board.legs.length * BOARD_ROW_MS + 4600 : 2200 + facts.length * 1800
const muted = ref(false)
/** The Spotify soundtrack, when the player added one */
const spotify = ref<InstanceType<typeof SpotifyDock>>()
const sharing = ref<string | null>(null)
/** Where the story stops sit on the progress bar, in % */
const ticks = ref<Array<{ at: number; mood: string }>>([])

const canvas = ref<HTMLCanvasElement>()
const callEls: HTMLElement[] = []
const eyebrow = ref<HTMLElement>()
const title = ref<HTMLElement>()
const subtitle = ref<HTMLElement>()
const tagline = ref<HTMLElement>()
const resultEl = ref<HTMLElement>()
const progressDot = ref<HTMLElement>()

const audio = createStadiumAudio()
const photo = createPhotoFinish()
/** The photo-finish print, once captured */
const photoUrl = ref<string | null>(null)
let wrap: SprintWrap | null = null
/** The medley: when the track cuts to the runway */
let cutAt: number | null = null
let player: IntroPlayer | null = null
/** The stadium from outside, before going in: its own short scene on a canvas over the stage */
let exteriorPlayer: IntroPlayer | null = null
const exteriorCanvas = ref<HTMLCanvasElement>()
const exteriorOn = ref(false)
const exteriorOut = ref(false)
let lastT = 0
let checkpointIndex = 0
let waitingSince = 0
let lastBeat = 0
let lastStride = 0
let lastBellT = 0
let shareQueued = false

/** Where the race pauses in bullet time, and for how long (real ms) before it runs on by itself */
interface Stop {
  kind: string
  time: number
  /** Seconds of race time over which it eases into bullet time */
  ease: number
  hold: number
  chapter?: Chapter
}
let stops: Stop[] = []
let gunAt = 0
let dipped = false
let gunTimer = 0
let heartbeatTimer = 0
let autoLaunchTimer = 0
let penaltyTimer = 0
let profileDone = false
let profileSince = 0
/** Timers for sounds that follow an animation (profile facts, cards dealt) */
const cueTimers: number[] = []
const cue = (ms: number, fn: () => void) => cueTimers.push(window.setTimeout(fn, ms))

const event = props.event
/** How it starts (the gun, or the first stride on the runway) */
const kind = event.kind
/** What ends it: a combined event's medley starts on the gun and ends at the long jump board */
const endEvent = event.medley ?? event
const endKind = endEvent.kind
/** The words at the start (the gun) and at the end (the dip, the board) */
const startAction = actionFor(event)
const action = actionFor(endEvent)
/** Jumps and throws: the words and the scoring for this event */
const rules = endKind === 'run' ? null : FIELD_RULES[endEvent.style ?? (endKind === 'jump' ? 'longJump' : 'javelin')]
/** The medley's jump: their long jump in their best combined event (else their best one in any) */
const medleyMark = (() => {
  if (!event.medley) return null
  const combined = props.stats.combined
  const mark = (legs?: Array<{ event: string; mark: string | null }>) => Number.parseFloat(legs?.find((leg) => leg.event === 'Long Jump')?.mark ?? '')
  const value = mark(combined?.best.legs)
  return Number.isFinite(value) ? value : Number.isFinite(mark(combined?.legBests)) ? mark(combined?.legBests) : null
})()
const label = event.title
const titleSize = `min(${Math.min(24, 86 / (label.length * 0.8)).toFixed(1)}vw, 14vh, 10rem)`
/** Runs: "On your marks" / "Set" (distance races: called to the line, then marks). The runway: "On the runway" / "Ready" */
const distance = isDistance(event)
const callTexts = kind !== 'run' && rules ? rules.calls : distance ? ['Line up', 'On your marks'] : ['On your marks', 'Set']
/** Distance races: laps left, for the lap board (0: none shown) */
const lapsLeft = ref(0)
const lapText = computed(() => (lapsLeft.value === 1 ? 'Bell lap' : `${lapsLeft.value} laps to go`))
let clapTimer = 0

const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)

function style(el: HTMLElement | undefined, opacity: number, transform = '', blur = 0) {
  if (!el) return
  el.style.opacity = String(opacity)
  el.style.transform = transform
  el.style.filter = blur > 0.05 ? `blur(${blur}px)` : ''
}

// ---- Start

function enterHold() {
  phase.value = 'hold'
  // "Set": the stadium holds its breath, and so does the music
  spotify.value?.hush()
  player?.setRate(0.012)
  if (kind !== 'run') {
    // The runway: the crowd claps you in, faster and faster, until you go
    let gap = 760
    const clap = () => {
      audio.clap()
      gap = Math.max(300, gap * 0.9)
      clapTimer = window.setTimeout(clap, gap)
    }
    clap()
    return
  }
  audio.heartbeat()
  heartbeatTimer = window.setInterval(() => audio.heartbeat(), 850)
  // Unpredictable, like a real starter
  gunTimer = window.setTimeout(fireGun, 1300 + Math.random() * 1500)
}

function fireGun() {
  if (!wrap || !player) return
  const T = wrap.race.timeline
  clearInterval(heartbeatTimer)
  phase.value = 'gun'
  audio.gun()
  gunAt = performance.now()
  gunFlash.value = false
  requestAnimationFrame(() => (gunFlash.value = true))
  // Hold on the gun until the player reacts
  player.seek(T.gun - 0.002)
  player.setRate(0)
  autoLaunchTimer = window.setTimeout(() => launch(null), 2000)
}

function launch(seconds: number | null) {
  if (!wrap || !player) return
  clearTimeout(autoLaunchTimer)
  clearTimeout(clapTimer)
  reaction.value = seconds
  if (play && seconds !== null) recordReaction(play, seconds)
  phase.value = 'run'
  checkpointIndex = 0
  player.seek(wrap.race.timeline.gun)
  player.setRate(1)
  // The walk-out song drops with your first stride (inside the tap, so phones allow the audio)
  spotify.value?.drop()
  audio.whoosh()
  vibrate(40)
}

function falseStart() {
  if (!wrap || !player) return
  clearTimeout(gunTimer)
  clearTimeout(autoLaunchTimer)
  clearInterval(heartbeatTimer)
  // The gun, the recall gun, and the stands groaning
  audio.falseStart()
  vibrate([60, 300, 60])
  falseStarts.value++
  phase.value = 'penalty'
  player.setRate(0)
  penaltyTimer = window.setTimeout(() => {
    player?.seek(wrap!.race.timeline.set + 0.6)
    enterHold()
    // Long enough for the recall gun and the groan to die away before "set" again
  }, 2300)
}

// ---- The start list: the camera rests on your lane and the commentator reads your profile

function openProfile() {
  if (!player) return
  profileOn.value = true
  profileSince = performance.now()
  player.setRate(0.012)
  // The home crowd sees you on the big screen
  audio.roar(0.55, 3.2)
  vibrate([20, 50, 20])
  if (board) {
    tally.value = 0
    tallyTarget = 0
    board.legs.forEach((leg, i) =>
      cue(700 + i * BOARD_ROW_MS, () => {
        if (!profileOn.value) return
        audio.blip(i)
        if (leg.points !== null) countUp((tallyTarget += leg.points), 300)
      }),
    )
    // The total's in: the stadium knows what's coming
    cue(900 + board.legs.length * BOARD_ROW_MS, () => profileOn.value && (audio.ping(), vibrate([20, 40, 20])))
    return
  }
  facts.forEach((_, i) => cue(700 + i * 650, () => profileOn.value && audio.blip(i * 2)))
}

/** The scoreboard total rolls up to its next value (from wherever it is: rows can land mid-roll) */
let tallyTarget = 0
let tallyRoll = 0
function countUp(to: number, ms: number) {
  const from = tally.value
  const start = performance.now()
  const roll = ++tallyRoll
  const step = () => {
    // A newer row took over the roll
    if (roll !== tallyRoll) return
    const k = Math.min(1, (performance.now() - start) / ms)
    tally.value = Math.round(from + (to - from) * easeOutCubic(k))
    if (k < 1 && profileOn.value) requestAnimationFrame(step)
    else tally.value = to
  }
  requestAnimationFrame(step)
}

function closeProfile() {
  profileOn.value = false
  profileDone = true
  player?.setRate(1)
  audio.whoosh()
}

// ---- Run

function advance() {
  waiting.value = false
  stopKind.value = null
  chapter.value = null
  checkpointIndex++
  audio.whoosh()
  vibrate(25)
  if (checkpointIndex >= stops.length) phase.value = 'dip'
}

const reactionReveal = computed(() => {
  const seconds = reaction.value
  const raceDay = props.stats.raceReaction
  let verdict = ''
  if (seconds !== null && raceDay) {
    const diff = seconds - raceDay.seconds
    verdict =
      Math.abs(diff) < 0.0005
        ? 'Exactly your race-day best'
        : diff < 0
          ? `${Math.abs(diff).toFixed(3)}s faster than you on race day`
          : `${diff.toFixed(3)}s slower than you on race day`
  }
  return { seconds, raceDay, verdict }
})

/** Jumps and throws: the takeoff at the board, the plant in the box, or the release */
function judgeField(tapTime: number) {
  if (!wrap || !rules) return
  const T = wrap.race.timeline
  const sb = medleyMark ?? (Number.parseFloat(props.stats.seasonBest) || fallbackMark(endEvent.style, endKind))
  const scale = rules.scale
  const error = Number.isFinite(tapTime) ? tapTime - T.cross : Infinity
  let grade: string
  let mark = sb
  let foul = false
  if (!Number.isFinite(error)) {
    grade = rules.none
    foul = true
  } else if (error > 0.05) {
    grade = rules.late
    foul = true
  } else if (error >= -0.05) {
    grade = `Perfect ${rules.word}`
    mark = sb + scale.perfect
  } else if (error >= -0.12) {
    grade = `Good ${rules.word}`
    mark = sb + scale.good
  } else {
    const lost = Math.min(scale.max, (Math.abs(error) - 0.05) * scale.rate)
    mark = sb - lost
    grade = rules.early
  }
  // Bars go up in steps
  if (rules.step) mark = Math.round(mark / rules.step) * rules.step
  const nemesis = props.stats.nemesis
  const surname = nemesis?.name.split(' ').slice(-1)[0] ?? ''
  const rival = nemesis ? { name: surname, mark: sb + scale.edge } : { name: 'SB', mark: sb }
  const won = !foul && mark > rival.mark
  wrap.setOutcome({ mark: foul ? sb * rules.foulMark : mark, foul, rival })
  result.value = {
    won,
    // Not "they take it": the rivalry gets its own card, the result stays about you
    title: foul
      ? 'Red flag'
      : nemesis
        ? won
          ? 'Rematch won'
          : 'So close'
        : event.medley
          ? won
            ? 'Further than ever'
            : 'Your best holds'
          : won
            ? 'New season best'
            : 'Your SB holds',
    detail: foul ? `${grade} · foul` : `${grade} · ${mark.toFixed(2)} m`,
  }
  return { foul, mark, won }
}

/**
 * The photo-finish print waits until the slow-motion moment has played (building it takes a beat on
 * a phone, and a stall right after the tap is the worst-timed one there is)
 */
let pendingPhoto: (() => HTMLCanvasElement | null) | null = null
function printPhoto() {
  if (!pendingPhoto) return
  const job = pendingPhoto
  pendingPhoto = null
  showPhoto(job())
}

/** The photo-finish print on the result: encoded off the main thread, so the moment doesn't stall */
function showPhoto(canvas: HTMLCanvasElement | null) {
  if (!canvas) return
  canvas.toBlob(
    (blob) => {
      if (!blob) return
      if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
      photoUrl.value = URL.createObjectURL(blob)
    },
    'image/jpeg',
    0.9,
  )
}

function judgeDip(tapTime: number | null) {
  if (!wrap || dipped) return
  if (endKind !== 'run') {
    dipped = true
    dipPrompt.value = false
    const outcome = judgeField(tapTime ?? Number.NaN)
    photo.snap()
    if (tapTime !== null) vibrate(outcome?.won ? 60 : 30)
    photo.stop()
    const verdict = result.value?.title ?? ''
    pendingPhoto = () =>
      photo.compose({
        heading: (rules?.moment ?? 'Release').toUpperCase(),
        name: props.stats.athleteName,
        discipline: event.medley ? `${event.key} · ${endEvent.key}` : event.key,
        mark: outcome && !outcome.foul ? outcome.mark.toFixed(2) : props.stats.seasonBest,
        verdict,
      })
    return
  }
  dipped = true
  dipPrompt.value = false
  const T = wrap.race.timeline
  const error = tapTime === null ? Infinity : tapTime - T.cross
  let grade: string
  let margin: number
  if (Math.abs(error) <= 0.05) {
    grade = 'Perfect dip'
    margin = -0.03
  } else if (Math.abs(error) <= 0.12) {
    grade = 'Good dip'
    margin = -0.01
  } else if (tapTime === null) {
    grade = 'No dip'
    margin = 0.04
  } else {
    grade = error < 0 ? 'Dipped too early' : 'Dipped too late'
    margin = 0.02
  }
  wrap.setPhotoFinish(margin)
  photo.snap()
  const won = margin < 0
  const nemesis = Boolean(props.stats.nemesis)
  result.value = {
    won,
    title: nemesis ? (won ? 'Rematch won' : 'So close') : won ? 'You beat your SB' : 'Your SB holds',
    // Combined events: the last event's done, and the scoreboard's final total goes up
    detail: props.stats.combined ? `${grade} · ${sbText(props.stats)}` : `${grade} · by ${Math.abs(margin).toFixed(2)}s`,
  }
  if (tapTime !== null) vibrate(won ? 60 : 30)

  // Switch the camera off straight away; print the photo finish once the moment has played
  photo.stop()
  const verdict = result.value.title
  pendingPhoto = () =>
    photo.compose({
      name: props.stats.athleteName,
      discipline: event.key,
      mark: sbText(props.stats),
      verdict,
    })
}

// ---- Share

interface CardJob {
  kind: string
  label: string
  render: () => HTMLCanvasElement
}

/** The photo posters, numbered so testers can vote for them (`featured`: only the pro set, or only the rest) */
function posterJobs(featured?: boolean): CardJob[] {
  const data = { ...posterData(props.stats, reaction.value), song }
  return POSTERS.filter((design) => featured === undefined || Boolean(design.featured) === featured)
    .filter((design) => song || design.name !== 'Walk-out song')
    .sort((a, b) => (a.featured ?? 99) - (b.featured ?? 99))
    .map((design) => ({
    kind: `poster-${design.no}`,
    label: `${design.no} · ${design.name}`,
    render: () => renderPoster(design, data, userPhoto.value ?? shareBackground),
  }))
}

/** One card to a JPEG; then a frame for it to reach the screen before the next ties the phone up */
async function print(job: CardJob) {
  const startedAt = performance.now()
  const v = job.kind.startsWith('poster-') ? photoVersion.value : -1
  const blob = await cardBlob(job.render())
  // A short beat between cards on fast phones, so they're dealt rather than dumped
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, 140 - (performance.now() - startedAt))))
  return { kind: job.kind, label: job.label, blob, url: URL.createObjectURL(blob), v }
}
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))

async function startShare() {
  if (!player) return
  phase.value = 'share'
  printPhoto()
  // The backdrop for every card: your mark, without your rival's (they get one card of their own)
  wrap?.hideRival()
  const [background, found] = await Promise.all([player.snapshot(), songInfo(chosenSong())])
  shareBackground = background
  song = found
  await ensurePosterFonts()
  // The pro set leads the deck, then the tour shirt, then the rest of the posters
  const tour: CardJob = { kind: 'tour', label: 'The tour', render: () => renderTourCard(props.stats, background) }
  const jobs: CardJob[] = [...posterJobs(true), tour, ...posterJobs(false)]
  cardsTotal.value = jobs.length
  cards.value = []
  activeCard.value = 0
  audio.whoosh()
  // The stadium stops drawing meanwhile: the phone's power goes to the cards
  player.hold(true)
  try {
    for (const [i, job] of jobs.entries()) {
      const card = await print(job)
      if (phase.value !== 'share') return
      cards.value = [...cards.value, card]
      if (i < 8) audio.blip(i)
      await nextFrame()
    }
  } finally {
    player?.hold(false)
  }
}

/** A photo for the posters: they're repainted over it one by one, the classic cards stay */
async function addPhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await addPhotoFile(file)
}

async function addPhotoFile(file: File) {
  photoError.value = ''
  photoBusy.value = true
  let photo: Photo
  try {
    photo = await loadPhoto(file)
  } catch {
    photoError.value = 'That photo didn’t open. Try another one.'
    photoBusy.value = false
    return
  }
  await applyPhoto(photo)
}

/** The AI pack's pick goes behind the cards just like a photo of your own */
function usePro(photo: Photo) {
  proOpen.value = false
  photoError.value = ''
  photoBusy.value = true
  void applyPhoto(photo)
}

async function applyPhoto(photo: Photo) {
  userPhoto.value = photo
  photoVersion.value++
  // Show the first poster while the rest repaint
  const first = cards.value.findIndex((card) => card.kind.startsWith('poster-'))
  if (first >= 0) focusCard(first, false)
  player?.hold(true)
  try {
    for (const job of posterJobs()) {
      const at = cards.value.findIndex((card) => card.kind === job.kind)
      // Not printed yet: the first print will already use the photo
      if (at < 0) continue
      const card = await print(job)
      const next = [...cards.value]
      URL.revokeObjectURL(next[at]!.url)
      next[at] = card
      cards.value = next
      await nextFrame()
    }
  } finally {
    photoBusy.value = false
    if (!printing.value) player?.hold(false)
  }
}

/** Which card sits in the middle of the deck */
function onDeckScroll() {
  const el = deck.value
  const first = el?.firstElementChild as HTMLElement | null
  if (!el || !first) return
  const step = first.offsetWidth + 14
  activeCard.value = Math.max(0, Math.min(slots.value - 1, Math.round(el.scrollLeft / step)))
}

/** The email opens the rest: straight away, while it's saved in the background */
function unlockDeck() {
  const email = deckEmail.value.trim()
  if (!email) return
  try {
    localStorage.setItem(EMAIL_KEY, email)
  } catch {
    // Not remembered: asked again next time
  }
  void fetch('/api/waitlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'deck', email, athleteId: props.stats.athleteId, discipline: props.stats.discipline }),
  }).catch(() => {})
  gateInput.value?.blur()
  unlocked.value = true
  audio.whoosh()
  vibrate([12, 40, 12])
  // The third card slides into the email card's place and turns over
  void nextTick(() => {
    const el = deck.value
    const first = el?.firstElementChild as HTMLElement | null
    if (el && first) el.scrollTo({ left: GATE_AT * (first.offsetWidth + 14), behavior: 'auto' })
    activeCard.value = GATE_AT
  })
}

/** Ready to turn face up: printed, and with the photo that's on the cards now */
const fresh = (card: { v: number }) => card.v === -1 || card.v === photoVersion.value

/** The card in the middle turns face up, once it's settled there */
let revealTimer = 0
function revealActive() {
  if (shareStage.value !== 'deck' || onGate.value) return
  const card = cards.value[activeCard.value]
  if (!card || revealed.value.has(card.kind) || !fresh(card)) return
  revealed.value = new Set(revealed.value).add(card.kind)
  audio.blip(activeCard.value % 8)
  vibrate(15)
}
watch([activeCard, shareStage, cards, photoVersion, gated], () => {
  clearTimeout(revealTimer)
  revealTimer = window.setTimeout(revealActive, 260)
})

/** The photo screen's preview of the photo on the cards */
watch(userPhoto, (photo) => {
  if (!photo) return
  const thumb = document.createElement('canvas')
  const scale = Math.min(1, 520 / photo.height)
  thumb.width = Math.round(photo.width * scale)
  thumb.height = Math.round(photo.height * scale)
  thumb.getContext('2d')!.drawImage(photo, 0, 0, thumb.width, thumb.height)
  photoThumb.value = thumb.toDataURL('image/jpeg', 0.85)
})

/** Where the card flying out of the pack lands: the deck's first card (or its placeholder) */
function deckTarget() {
  return deck.value?.querySelector('.deck-card')?.getBoundingClientRect() ?? null
}

function focusCard(i: number, shareIfActive = true) {
  const el = deck.value
  const first = el?.firstElementChild as HTMLElement | null
  if (!el || !first) return
  // Past the email card: it comes first
  if (gated.value && i > GATE_AT) i = GATE_AT
  // Still face down: a tap turns it over
  if (i === activeCard.value && cards.value[i] && !revealed.value.has(cards.value[i]!.kind)) {
    clearTimeout(revealTimer)
    revealActive()
    return
  }
  if (i === activeCard.value && shareIfActive) {
    void share(cards.value[i]!)
    return
  }
  el.scrollTo({ left: i * (first.offsetWidth + 14), behavior: 'smooth' })
}

async function shareAll() {
  if (gated.value) return focusCard(GATE_AT, false)
  sharing.value = 'all'
  await shareCards(
    cards.value.map((card) => ({ blob: card.blob, name: `trackwrapped-${card.kind}` })),
    `My ${SEASON} season, wrapped: ${location.origin}`,
  )
  sharing.value = null
}

function challengeUrl() {
  const url = new URL('/wrap', location.origin)
  if (props.stats.athleteId) url.searchParams.set('athlete', String(props.stats.athleteId))
  if (reaction.value !== null) url.searchParams.set('challenge', reaction.value.toFixed(3))
  url.searchParams.set('from', props.stats.athleteName.split(' ')[0]!)
  return url.toString()
}

async function share(card: { kind: string; blob: Blob }) {
  sharing.value = card.kind
  const text =
    card.kind === 'reaction' && reaction.value !== null
      ? `Beat my ${reaction.value.toFixed(3)}s reaction: ${challengeUrl()}`
      : `My ${SEASON} season, wrapped: ${location.origin}`
  await shareCard(card.blob, `trackwrapped-${card.kind}`, text)
  sharing.value = null
}

// ---- Input

function onTap(event: PointerEvent) {
  if (!wrap || !player) return
  const T = wrap.race.timeline
  const t = player.time
  switch (phase.value) {
    case 'exterior':
      leaveExterior(true)
      break
    case 'intro':
      // Returning players can skip: to the start list, to their own lane, then to the blocks
      if (profileOn.value) closeProfile()
      else if (T.sweep && t < T.sweep.start) player.seek(T.sweep.start)
      else if (T.profile !== null && !profileDone && t < T.profile) player.seek(T.profile - 0.35)
      else if (t < T.marks - 0.4) player.seek(T.marks - 0.4)
      break
    case 'hold':
      // Runs: too early is a false start. The runway: your tap is the start
      if (kind === 'run') falseStart()
      else launch(null)
      break
    case 'gun': {
      const seconds = (event.timeStamp - gunAt) / 1000
      // The rulebook: reacting faster than 0.100s is anticipation, not reaction
      if (seconds < 0.1) falseStart()
      else launch(seconds)
      break
    }
    case 'run':
      // The race runs on by itself; a tap only skips the rest of a pause
      if (waiting.value) advance()
      break
    case 'dip':
      if (waterPrompt.value) {
        clearWater()
        break
      }
      if (t >= T.cross - 0.5) judgeDip(t)
      break
  }
}

/** Tapped in time: over the barrier and the water in one leap */
function clearWater() {
  wrap?.race.waterJump?.setFall(false)
  waterState = 'leapt'
  waterPrompt.value = false
  audio.whoosh()
  vibrate(30)
}

/** No tap: in you go. Doesn't count for anything, the race goes on. */
function missWater() {
  wrap?.race.waterJump?.setFall(true)
  waterState = 'fell'
  waterPrompt.value = false
}

/** The moment you hit the water */
function splash() {
  splashed.value = true
  audio.splash()
  vibrate([60, 40, 140])
  cue(1700, () => (splashed.value = false))
}

/** Onboarding asks for the camera in context, then lets it go again until the race */
async function requestCamera() {
  const granted = await photo.start()
  photo.stop()
  return granted
}

/** The last onboarding tap: it unlocks sound and (already allowed) turns the camera on */
async function enterStadium(withCamera: boolean) {
  if (!player || phase.value !== 'enter') return
  audio.unlock()
  audio.setMuted(muted.value)
  // Asked here, inside the tap: browsers only open the camera on a user gesture
  if (withCamera) void photo.start()
  // Counted for the home page's numbers (real athletes only, not the demo)
  if (props.stats.athleteId) play = recordPlay(props.stats.athleteId, props.stats.discipline)
  void showExterior()
}

/*
 * The stadium from outside: three broadcast cuts, about eight seconds, any tap skips. The stage's
 * own player rests meanwhile (one scene drawing at a time), then the wrap's intro opens from black
 * as the outside fades away.
 */
async function showExterior() {
  if (!player) return
  phase.value = 'exterior'
  exteriorOn.value = true
  player.hold(true)
  // The crowd inside, muffled by the walls, and the announcer welcoming everyone in
  audio.setCrowd(0.3)
  cue(250, () => phase.value === 'exterior' && audio.announce())
  await nextTick()
  if (!exteriorCanvas.value) return void beginIntro()
  try {
    exteriorPlayer = createIntroPlayer(exteriorCanvas.value, createExterior({
        event: label,
        sex: props.stats.sex,
        athlete: { name: props.stats.athleteName, country: props.stats.country, mark: sbText(props.stats) },
      }), (t) => {
      if (t >= EXTERIOR_SECONDS - 0.45) leaveExterior()
    })
  } catch {
    // No second WebGL canvas on this phone: straight in
    exteriorOn.value = false
    beginIntro()
  }
}

/** Into the stadium. On a skip the announcer stops; at the natural end the announcer's last words ring on over the intro */
function leaveExterior(skipped = false) {
  if (phase.value !== 'exterior') return
  exteriorOut.value = true
  if (skipped) audio.hushAnnouncer(0.5)
  beginIntro()
  cue(500, () => {
    exteriorPlayer?.dispose()
    exteriorPlayer = null
    exteriorOn.value = false
    exteriorOut.value = false
  })
}

function beginIntro() {
  if (!player) return
  phase.value = 'intro'
  player.hold(false)
  player.freeze(null)
  player.seek(0)
  player.setRate(1)
}

function toggleMute() {
  muted.value = !muted.value
  audio.setMuted(muted.value)
}

// ---- Per frame

const crossed = (from: number, to: number, at: number) => from < at && to >= at

function onFrame(t: number) {
  if (!wrap || !player) return
  const T = wrap.race.timeline

  // Sound cues tied to the scene's timeline (not when a skip jumps over them)
  if (t > lastT && t - lastT < 0.25) {
    for (let bank = 0; bank < 5; bank++) if (crossed(lastT, t, T.flood + bank * 0.26)) audio.clunk()
    // The lanes shoot down the track, then their numbers light up one by one
    if (crossed(lastT, t, T.lanes)) audio.zoom()
    for (let lane = 0; lane < 8; lane++) if (crossed(lastT, t, T.lanes + 0.9 + lane * 0.06)) audio.blip(lane)
    for (const checkpoint of wrap.checkpoints) if (crossed(lastT, t, checkpoint.passTime)) audio.shatter()
    // The medley: off the track and onto the runway in a flash
    if (cutAt !== null && crossed(lastT, t, cutAt)) {
      audio.whoosh()
      audio.roar(0.6, 2.5)
      vibrate([20, 30, 20])
    }
    // The whole stadium erupts as you cross the line
    if (crossed(lastT, t, T.cross)) audio.roar(1, 6.5)
  }
  lastT = t
  // The murmur follows the stands: hushed on "set", quiet in the lows, empty in the quiet months
  audio.setCrowd(wrap.crowdNoise())

  // The sweep rests on your lane: bullet time while your profile is read
  if (phase.value === 'intro' && T.profile !== null && !profileDone && t >= T.profile) {
    if (!profileOn.value) openProfile()
    else if (performance.now() - profileSince > profileMs) closeProfile()
  }

  // Footsteps follow the camera along the track, so they slow down with bullet time by themselves
  if (t > T.gun && t < T.cross + 0.6) {
    const stride = Math.floor(wrap.race.sAt(t) / 2.2)
    if (stride !== lastStride) {
      // Not in the time-lapse: the strides would blur into a buzz
      if (stride > lastStride && stride - lastStride <= 2 && (wrap.race.warpAt?.(t) ?? 0) < 0.3) audio.step()
      lastStride = stride
    }
  }

  // Distance races: the lap board counts down; the bell rings for the last lap
  if (wrap.race.lapsLeftAt) {
    const left = phase.value === 'run' || phase.value === 'dip' ? wrap.race.lapsLeftAt(t) : 0
    if (left !== lapsLeft.value) lapsLeft.value = left
    if (wrap.race.bellAt !== undefined && crossed(lastBellT, t, wrap.race.bellAt) && t - lastBellT < 0.5) audio.bell()
    lastBellT = t
  }

  if (phase.value === 'intro' && t >= T.set + 0.6) enterHold()

  if (phase.value === 'run') {
    const stop = stops[checkpointIndex]
    if (!stop) phase.value = 'dip'
    else if (t < stop.time - stop.ease) player.setRate(1)
    else if (t < stop.time) player.setRate(lerp(0.012, 1, (stop.time - t) / stop.ease))
    else {
      // Bullet time while the stop is read, then the race runs on by itself
      player.setRate(0.012)
      if (!waiting.value) {
        waiting.value = true
        stopKind.value = stop.kind
        chapter.value = stop.chapter ?? null
        holdMs.value = stop.hold
        waitingSince = performance.now()
        const mood = stop.chapter?.mood
        if (mood === 'high') {
          audio.rise()
          // The season best brings the house down; the other highs get a cheer
          if (stop.kind === 'bestday') audio.roar(1, 5)
          else audio.roar(0.45, 3)
          vibrate([30, 60, 30])
        } else if (mood === 'low') {
          audio.sink()
          vibrate(160)
        } else if (mood === 'quiet') audio.hush()
        else if (stop.kind !== 'reaction') audio.ping()
        lastBeat = 0
      } else if (performance.now() - waitingSince > stop.hold) {
        advance()
      }
      // Time stands still; only your heart keeps going. It sinks in the lows and races towards the end.
      const beat = stop.chapter?.mood === 'low' || stop.chapter?.mood === 'quiet' ? 1250 : 980 - checkpointIndex * 45
      if (waiting.value && performance.now() - lastBeat > beat) {
        audio.slowHeartbeat()
        lastBeat = performance.now()
      }
    }
  }

  // The photo-finish streak records while you dip toward the line
  if (photo.active && (phase.value === 'dip' || phase.value === 'finish') && t >= T.cross - 0.45 && !photo.captured) photo.sample()

  if (endKind === 'run' && !photoFlashed && (phase.value === 'dip' || phase.value === 'finish') && t >= T.cross) {
    photoFlashed = true
    photoFlash.value = true
    audio.shutter()
    cue(1900, () => (photoFlash.value = false))
  }

  if (phase.value === 'dip') {
    const water = wrap.race.waterJump
    // Already past it when the last story stop let go: it's cleared without asking
    if (water && waterState === 'waiting' && !waterPrompt.value && t > water.at - 0.3) {
      water.setFall(false)
      waterState = 'done'
    }
    if (water && waterState === 'waiting' && t >= water.at - 0.55) {
      if (t < water.at + 0.04) {
        player.setRate(0.32)
        if (!waterPrompt.value) waterPrompt.value = true
      } else missWater()
    } else if (water && waterState === 'leapt' && t < water.leapUntil) {
      // Over it in slow motion: the barrier underfoot, the water under you
      player.setRate(0.4)
    } else if (water && waterState === 'fell' && t < water.fallUntil) {
      // In you go, slowly enough to see it
      player.setRate(0.24)
      if (t >= water.splashAt && !splashed.value) splash()
    } else if (t < T.cross - 0.45) {
      if (waterState === 'leapt' || waterState === 'fell') waterState = 'done'
      player.setRate(1)
    }
    else if (t < T.cross + 0.25) {
      player.setRate(0.3)
      dipPrompt.value = !dipped
    } else {
      if (!dipped) judgeDip(null)
      player.setRate(1)
      phase.value = 'finish'
    }
  }

  if (phase.value === 'finish' && t >= T.cross + 0.27) printPhoto()
  // The title card gets its moment on its own, then makes way for the guess
  if (phase.value === 'finish' && t >= T.settled - 0.1 && !shareQueued) {
    shareQueued = true
    cue(1400, () => void startShare())
  }

  // ---- Overlay
  const calls = [
    { at: T.marks, until: T.set - 0.05 },
    { at: T.set, until: T.gun },
  ]
  calls.forEach((call, i) => {
    const visible = phase.value === 'penalty' ? 0 : fadeWindow(t, call.at, call.until, 0.25, 0.08)
    const spread = easeOutCubic(progress(t, call.at, call.at + 0.9))
    style(callEls[i], visible, `scale(${1.08 - spread * 0.08})`)
    callEls[i]?.style.setProperty('letter-spacing', `${0.5 - spread * 0.18}em`)
  })

  const start = wrap.race.sAt(T.gun)
  const fraction = t <= T.gun ? 0 : clamp01(wrap.race.progressAt ? wrap.race.progressAt(t) : (wrap.race.sAt(t) - start) / (wrap.race.finishS - start))
  if (progressDot.value) progressDot.value.style.left = `${fraction * 100}%`

  // The verdict: at the line for runs, once it lands for jumps and throws
  const verdictAt = ('land' in T ? (T as { land: number }).land : T.cross) + 0.35
  const visibleResult = fadeWindow(t, verdictAt, T.title - 0.05, 0.2, 0.25)
  style(resultEl.value, visibleResult, `scale(${1.15 - easeOutExpo(progress(t, verdictAt, verdictAt + 0.35)) * 0.15})`)

  const appear = (offset: number, length = 0.45) => easeOutExpo(progress(t, T.title + offset, T.title + offset + length))
  const slam = appear(0.1, 0.5)
  style(eyebrow.value, appear(0), `translateY(${(1 - appear(0)) * 12}px)`)
  style(title.value, clamp01(slam * 1.6), `scale(${1.4 - slam * 0.4})`, (1 - slam) * 14)
  style(subtitle.value, appear(0.3), `translateY(${(1 - appear(0.3)) * 24}px)`, (1 - appear(0.3)) * 6)
  style(tagline.value, appear(0.6, 0.8), `translateY(${(1 - appear(0.6, 0.8)) * 10}px)`)
}

// The stadium's own sound stops while the page is in the background (the race freezes by itself)
function onVisibility() {
  if (document.hidden) audio.suspend()
  else audio.resume()
}
const onPageHide = () => audio.suspend()

onMounted(async () => {
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  try {
    muted.value = localStorage.getItem('tw-muted') === '1'
  } catch {
    // Storage can be unavailable (private mode); sound simply defaults to on
  }
  await ensureFonts()
  if (!canvas.value) return
  if (event.medley) {
    const medley = createMedleyWrap(props.stats, event)
    cutAt = medley.cutAt
    wrap = medley
  } else wrap = createSprintWrap(props.stats, event)
  const T = wrap.race.timeline
  stops = [
    // Freeze-frame just out of the blocks for the reaction reveal
    // Runs: a freeze-frame just out of the blocks for the reaction reveal
    ...(kind === 'run' ? [{ kind: 'reaction', time: Math.min(T.gun + 0.35, wrap.checkpoints[0]!.time - 0.45), ease: 0.12, hold: 6500 }] : []),
    ...wrap.checkpoints.map((checkpoint) => ({
      kind: checkpoint.kind,
      time: checkpoint.time,
      ease: 0.3,
      hold: readingMs(checkpoint.chapter.story),
      chapter: checkpoint.chapter,
    })),
  ]
  ticks.value = wrap.checkpoints.map((checkpoint) => ({
    at: checkpoint.at * 100,
    mood: checkpoint.chapter.mood,
  }))
  player = createIntroPlayer(canvas.value, wrap.scene, onFrame)
  player.freeze(0)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onPageHide)
  try {
    localStorage.setItem('tw-muted', muted.value ? '1' : '0')
  } catch {
    // ignore
  }
  for (const timer of [gunTimer, autoLaunchTimer, penaltyTimer, clapTimer, ...cueTimers]) clearTimeout(timer)
  exteriorPlayer?.dispose()
  clearInterval(heartbeatTimer)
  for (const card of cards.value) URL.revokeObjectURL(card.url)
  if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
  player?.dispose()
  audio.dispose()
})
</script>

<template>
  <div class="wrap" @pointerdown="onTap" @contextmenu.prevent>
    <canvas ref="canvas" class="stage" />
    <canvas v-if="exteriorOn" ref="exteriorCanvas" class="stage exterior" :class="{ out: exteriorOut }" />
    <div v-if="phase === 'exterior'" class="broadcast" aria-hidden="true">
      <p class="broadcast-bug"><span class="live">● Live</span> TrackWrapped {{ SEASON }} · {{ label.replace('\n', ' ') }}</p>
      <p class="skip">Tap to skip</p>
    </div>

    <!-- Progress along the 100m: the track is the story -->
    <div v-if="phase !== 'enter' && phase !== 'exterior'" class="track-progress" aria-hidden="true">
      <span v-for="tick in ticks" :key="tick.at" class="tick" :class="tick.mood" :style="{ left: `${tick.at}%` }" />
      <span ref="progressDot" class="dot" />
    </div>

    <!-- The partner preview: a broadcast-style bug, as the timing partner's next to the clock on TV -->
    <div v-if="partner && phase !== 'enter' && phase !== 'share'" class="partner-bug" aria-hidden="true">
      <span class="partner-role">{{ partner.role }}</span>
      <img :src="partner.logoUrl" alt="" />
    </div>

    <button v-if="phase !== 'enter'" type="button" class="mute" :class="{ off: muted }" :aria-label="muted ? 'Sound on' : 'Sound off'" @pointerdown.stop @click="toggleMute">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        <template v-if="muted"><path d="M17 9l5 6M22 9l-5 6" /></template>
        <template v-else><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19.5 5.5a9 9 0 0 1 0 13" /></template>
      </svg>
    </button>

    <WrapOnboarding
      v-if="phase === 'enter'"
      :kind="kind"
      :medley="Boolean(event.medley)"
      :rule="kind !== 'run' && rules ? { ...rules.rule, cue: rules.cue, start: rules.start, note: rules.note } : undefined"
      :steeple="Boolean(event.steeple)"
      :request-camera="requestCamera"
      @song="(uri) => (spotify?.choose(uri), void songInfo(uri))"
      @start="enterStadium"
    />

    <!-- The camera rests on your lane: a broadcast lower third with the commentator's notes -->
    <div v-if="profileOn" class="profile">
      <p class="profile-eyebrow"><span class="profile-lane">{{ kind === 'run' ? (distance ? 'Lane 1' : 'Lane 4') : 'Runway' }}</span> {{ board ? `${label.toLowerCase()} · your best` : stats.archetype.title }}</p>
      <div v-if="board" class="scoreboard">
        <p class="scoreboard-where">{{ board.where }}</p>
        <ol class="scoreboard-rows">
          <li v-for="(leg, i) in board.legs" :key="leg.label" class="leg" :style="{ animationDelay: `${700 + i * BOARD_ROW_MS}ms` }">
            <span class="leg-no">{{ i + 1 }}</span>
            <span class="leg-event">{{ leg.label }}</span>
            <span class="leg-mark">{{ leg.mark }}</span>
            <span v-if="leg.points !== null" class="leg-points">{{ leg.points }}</span>
          </li>
        </ol>
        <p v-if="board.after !== null" class="scoreboard-total">
          <span>{{ board.count }} events</span>
          <strong>{{ points(tally) }}</strong>
          <span>pts</span>
        </p>
        <p class="scoreboard-quip" :style="{ animationDelay: `${1300 + board.legs.length * BOARD_ROW_MS}ms` }">
          Now live it again: the gun, the hurdles, the board.
        </p>
      </div>
      <ul v-else class="facts">
        <li v-for="(fact, i) in facts" :key="fact.label" class="fact" :style="{ animationDelay: `${700 + i * 650}ms` }">
          <span class="fact-label">{{ fact.label }}</span>
          <span class="fact-value">{{ fact.value }}</span>
          <span class="fact-quip">{{ fact.quip }}</span>
        </li>
      </ul>
      <div class="auto profile-auto">
        <span class="auto-bar" :style="{ animationDuration: `${profileMs}ms` }" />
        <p>Tap to continue</p>
      </div>
    </div>

    <div class="calls">
      <p :ref="(el) => (callEls[0] = el as HTMLElement)" class="call">{{ callTexts[0] }}</p>
      <p :ref="(el) => (callEls[1] = el as HTMLElement)" class="call big">{{ callTexts[1] }}</p>
    </div>

    <div v-if="phase === 'hold' || phase === 'gun'" class="gun-prompt">
      <span class="ring" aria-hidden="true" />
      <p class="gun-prompt-title">{{ startAction.start }}</p>
      <p class="gun-prompt-note">
        {{ startAction.note }}
      </p>
      <p v-if="challenge" class="challenge">Beat {{ challenge.from }}’s {{ challenge.reaction.toFixed(3) }}s</p>
    </div>

    <div class="gun-flash" :class="{ on: gunFlash }" />

    <div v-if="phase === 'penalty'" class="penalty">
      <p class="penalty-title">False start</p>
      <p class="penalty-note">Wait for the gun</p>
    </div>

    <p v-if="lapsLeft > 0" :key="lapsLeft" class="lap-board" :class="{ bell: lapsLeft === 1 }">{{ lapText }}</p>


    <div v-if="phase === 'run' && stopKind === 'reaction'" class="reveal">
      <p class="eyebrow-text">Your reaction</p>
      <p class="reveal-time">{{ reactionReveal.seconds !== null ? `${reactionReveal.seconds.toFixed(3)}s` : 'Missed it' }}</p>
      <p class="reveal-tier">{{ reactionReveal.seconds !== null ? reactionTier(reactionReveal.seconds) : 'Asleep in the blocks' }}</p>
      <dl class="reveal-compare">
        <div v-if="reactionReveal.raceDay">
          <dt>Your best race start<small>{{ reactionReveal.raceDay.competition }}</small></dt>
          <dd>{{ reactionReveal.raceDay.seconds.toFixed(3) }}s</dd>
        </div>
        <div>
          <dt>World-class</dt>
          <dd>≈{{ WORLD_CLASS_REACTION.toFixed(3) }}s</dd>
        </div>
        <div v-if="challenge">
          <dt>{{ challenge.from }}’s challenge</dt>
          <dd>{{ challenge.reaction.toFixed(3) }}s</dd>
        </div>
      </dl>
      <p v-if="reactionReveal.verdict" class="reveal-verdict">{{ reactionReveal.verdict }}</p>
    </div>

    <p v-if="phase === 'run' && waiting && chapter" :key="`caption-${checkpointIndex}`" class="caption" :class="chapter.mood">
      <template v-for="(word, i) in captionWords" :key="i">
        <span class="word" :style="{ animationDelay: `${word.delay}ms` }"><span v-for="(part, j) in word.parts" :key="j" :class="{ hi: part.hi }">{{ part.text }}</span></span>{{ word.space ? ' ' : '' }}
      </template>
    </p>

    <div v-if="phase === 'run' && waiting" :key="checkpointIndex" class="auto">
      <span class="auto-bar" :style="{ animationDuration: `${holdMs}ms` }" />
      <p>Tap to continue</p>
    </div>
    <p v-if="dipPrompt" class="dip">{{ action.cue }}</p>
    <p v-if="waterPrompt" class="dip">Jump!</p>
    <div v-if="photoFlash" class="photo-flash" aria-hidden="true">
      <span class="viewfinder" />
      <p>Photo finish</p>
    </div>

    <div v-if="splashed" class="splash-screen" aria-hidden="true"><p>Splash!</p></div>

    <div ref="resultEl" class="result" :class="{ won: result?.won }">
      <p class="eyebrow-text">{{ endKind === 'run' ? 'Photo finish' : 'The measurement' }}</p>
      <p class="result-title">{{ result?.title }}</p>
      <p class="result-detail">{{ result?.detail }}</p>
      <img v-if="photoUrl" class="result-photo" :src="photoUrl" alt="Your photo finish" />
    </div>

    <header class="card" :class="{ gone: phase === 'share' }">
      <p ref="eyebrow" class="card-eyebrow">TrackWrapped {{ SEASON }}</p>
      <!-- Long names ("LONG JUMP") shrink to fit one line -->
      <h1 ref="title" class="card-title" :style="{ fontSize: titleSize }">{{ label }}</h1>
      <p ref="subtitle" class="card-subtitle">Wrapped.</p>
      <p ref="tagline" class="card-tagline">
        {{ stats.athleteName }} · SB {{ sbText(stats) }}
        <span class="card-archetype">{{ stats.archetype.title }}</span>
      </p>
    </header>

    <section v-if="phase === 'share'" class="share" :class="{ veiled: shareStage === 'pack', landed: shareStage === 'deck' }" @pointerdown.stop>
      <!-- First the guess, your photo and the pack; its top card lands on the deck's first -->
      <CardPack
        v-if="shareStage === 'pack'"
        :guess="guess"
        :total="cardsTotal"
        :season="SEASON"
        :name="stats.athleteName"
        :event="stats.discipline"
        :audio="audio"
        :photo="photoThumb"
        :photo-busy="photoBusy"
        :photo-error="photoError"
        :target="deckTarget"
        @photo="addPhotoFile"
        @pro="proOpen = proOpened = true"
        @landed="shareStage = 'deck'"
      />
      <!-- One line on top, the cards, one button: everything else is a quiet row underneath -->
      <header class="share-head">
        <p class="eyebrow-text">{{ cards.length ? `Your ${SEASON} · ${cardsTotal} cards` : 'Printing your cards…' }}</p>
      </header>
      <div ref="deck" class="deck" @scroll.passive="onDeckScroll">
        <!-- Face down until it's swiped to (and printed), then it flips -->
        <button
          v-for="(card, i) in shownCards"
          :key="card.kind"
          type="button"
          class="deck-card"
          :class="{ active: i === activeCard, revealed: revealed.has(card.kind) }"
          :style="{ '--i': i % 6 }"
          :aria-label="`${card.label}: ${i === activeCard ? 'share' : 'show'}`"
          @click="focusCard(i)"
        >
          <span class="flip">
            <span class="face back"><CardBack /></span>
            <span class="face front">
              <img :src="card.url" :alt="`${card.label} story card`" />
              <span class="shine" aria-hidden="true" />
            </span>
          </span>
        </button>
        <!-- The rest of the deck, for an email -->
        <div v-if="gateShown" class="deck-card gate" :class="{ active: onGate }" :style="{ '--i': GATE_AT }" @click="focusCard(GATE_AT, false)">
          <form class="gate-face" @submit.prevent="unlockDeck">
            <span class="gate-stack" aria-hidden="true">
              <span /><span /><span><CardBack /></span>
            </span>
            <p class="gate-count">{{ cardsTotal - GATE_AT }} more cards</p>
            <h3>The rest of your deck is right here.</h3>
            <label for="deck-email">Your email opens it</label>
            <input
              id="deck-email"
              ref="gateInput"
              v-model="deckEmail"
              type="email"
              required
              autocomplete="email"
              inputmode="email"
              placeholder="you@email.com"
              :tabindex="onGate ? 0 : -1"
              @pointerdown.stop
            />
            <button type="submit" :tabindex="onGate ? 0 : -1">Show me the rest</button>
            <p class="gate-small">Only for TrackWrapped news, like next year’s wrap. No spam.</p>
          </form>
        </div>
        <!-- Still printing the first: its back holds the place (the pack's card lands here) -->
        <div v-if="!cards.length" class="deck-card active ghost" aria-hidden="true">
          <span class="flip"><span class="face back"><CardBack /></span></span>
        </div>
      </div>
      <p class="counter" :class="{ hidden: !cards.length }" aria-hidden="true">
        <strong>{{ activeCard + 1 }}</strong> / {{ cardsTotal }}
      </p>
      <div class="share-actions" :class="{ hidden: !cards.length || onGate }">
        <button type="button" class="share-primary" :disabled="sharing !== null" @click="cards[activeCard] && share(cards[activeCard]!)">
          {{ sharing === cards[activeCard]?.kind ? 'Opening…' : 'Share to story' }}
        </button>
      </div>
      <div class="share-tools" :class="{ hidden: !cards.length }">
        <p v-if="photoError" class="photo-note bad">{{ photoError }}</p>
        <template v-else>
          <label class="tool" :class="{ busy: photoBusy }">
            <input ref="photoInput" type="file" accept="image/*" class="photo-input" :disabled="photoBusy" @change="addPhoto" />
            <span>{{ photoBusy ? 'Adding…' : userPhoto ? 'Change photo' : 'Your photo' }}</span>
          </label>
          <button type="button" class="tool pro" :disabled="photoBusy" @click="proOpen = proOpened = true">✦ Pro photos</button>
          <button type="button" class="tool" :disabled="sharing !== null || printing" @click="shareAll">
            {{ sharing === 'all' ? 'Opening…' : `Share all ${cardsTotal}` }}
          </button>
        </template>
      </div>
    </section>
    <!-- Kept once opened, so a pack that's made (or on its way) isn't lost by closing the sheet -->
    <ProPhotos v-if="proOpened" v-show="proOpen" :photo="userPhoto" :discipline="props.stats.discipline" @close="proOpen = false" @use="usePro" />
    <!-- Their own soundtrack: while it plays, the game's chords step aside -->
    <SpotifyDock ref="spotify" :in-game="phase !== 'enter'" @playing="audio.setMusicMode" />
  </div>
</template>

<style scoped>
.wrap {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #000;
  color: #fff;
  font-family: 'Archivo', system-ui, sans-serif;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

/* The outside, over the stage until it fades into the wrap's own intro */
.stage.exterior {
  transition: opacity 0.45s ease;
}

.stage.exterior.out {
  opacity: 0;
}

.broadcast {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: max(28px, calc(env(safe-area-inset-bottom) + 16px));
  display: grid;
  justify-items: start;
  gap: 18px;
  pointer-events: none;
  animation: rise 0.5s ease-out 0.3s both;
}

.broadcast-bug {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  background: rgba(0, 0, 0, 0.55);
  border-left: 3px solid var(--color-neon);
  border-radius: 2px 8px 8px 2px;
}

.live {
  color: #ff3b3b;
  animation: pulse 1.4s ease-in-out infinite;
}

.broadcast .skip {
  justify-self: center;
  font-size: 0.65rem;
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.5);
}

p {
  margin: 0;
}

.eyebrow-text {
  font-size: 0.8rem;
  font-weight: 700;
  font-stretch: 112%;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--color-neon);
}

/* ---- HUD */

.track-progress {
  position: absolute;
  top: max(14px, env(safe-area-inset-top));
  left: 16px;
  right: 16px;
  height: 3px;
  background: rgba(255, 255, 255, 0.18);
  border-radius: 2px;
  pointer-events: none;
}

.tick {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 9px;
  background: rgba(255, 255, 255, 0.45);
}

/* The bar doubles as the season's ups and downs */
.tick.high {
  top: -9px;
  height: 12px;
  background: var(--color-neon);
}

.tick.low {
  top: 0;
  height: 12px;
  background: #ff3b4f;
}

.tick.quiet {
  background: rgba(160, 180, 200, 0.5);
}

.dot {
  position: absolute;
  top: 50%;
  left: 0;
  width: 11px;
  height: 11px;
  margin: -5.5px 0 0 -5.5px;
  border-radius: 50%;
  background: var(--color-neon);
  box-shadow: 0 0 12px var(--color-neon);
}

.partner-bug {
  position: absolute;
  top: max(24px, calc(env(safe-area-inset-top) + 10px));
  left: 14px;
  z-index: 2;
  display: grid;
  gap: 4px;
  padding: 7px 12px 8px;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 10px;
  pointer-events: none;
  animation: bug-in 0.6s 0.4s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.partner-role {
  font: 700 0.56rem/1 'Archivo', sans-serif;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.7);
}

.partner-bug img {
  display: block;
  height: 26px;
  width: auto;
  max-width: 132px;
  object-fit: contain;
  object-position: left center;
}

@keyframes bug-in {
  from {
    opacity: 0;
    transform: translateX(-12px);
  }
}

.mute {
  position: absolute;
  top: max(22px, calc(env(safe-area-inset-top) + 8px));
  right: 16px;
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

.mute svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.mute.off {
  color: rgba(255, 255, 255, 0.5);
}

.result-photo {
  justify-self: center;
  width: min(72vw, 300px);
  margin-top: 10px;
  border: 1px solid rgba(125, 255, 30, 0.5);
  border-radius: 8px;
  box-shadow: 0 0 30px rgba(125, 255, 30, 0.25);
}

.calls {
  position: absolute;
  top: 24%;
  left: 16px;
  right: 16px;
  text-align: center;
  pointer-events: none;
}

.call {
  position: absolute;
  inset: 0 0 auto;
  opacity: 0;
  font-size: clamp(0.95rem, 3.6vw, 1.5rem);
  font-weight: 700;
  font-stretch: 125%;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--color-neon);
  text-shadow: 0 0 18px rgba(125, 255, 30, 0.55);
}

.call.big {
  font-size: clamp(2.2rem, 11vw, 4.5rem);
  font-weight: 900;
  color: #fff;
}

.gun-prompt {
  position: absolute;
  bottom: max(56px, calc(env(safe-area-inset-bottom) + 40px));
  left: 16px;
  right: 16px;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
  pointer-events: none;
}

.ring {
  width: 56px;
  height: 56px;
  margin-bottom: 6px;
  border: 2px solid var(--color-neon);
  border-radius: 50%;
  box-shadow: 0 0 18px rgba(125, 255, 30, 0.5);
  animation: ring 1.2s ease-out infinite;
}

.gun-prompt-title {
  font-size: clamp(1.1rem, 5vw, 1.6rem);
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
}

.gun-prompt-note {
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.65);
}

.challenge {
  color: var(--color-neon);
}

.gun-flash {
  position: absolute;
  inset: 0;
  background: #fff;
  opacity: 0;
  pointer-events: none;
}

.gun-flash.on {
  animation: flash 0.35s ease-out;
}

.penalty {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  gap: 10px;
  text-align: center;
  background: radial-gradient(circle, rgba(255, 30, 30, 0.25), rgba(80, 0, 0, 0.6));
  animation: shake 0.4s ease-in-out;
}

.penalty-title {
  font-size: clamp(2.4rem, 12vw, 5rem);
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  color: #ff3b3b;
  text-shadow: 0 0 30px rgba(255, 40, 40, 0.7);
}

.penalty-note {
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
}

.lap-board {
  position: absolute;
  /* Under the partner's badge */
  top: max(80px, calc(env(safe-area-inset-top) + 68px));
  left: 50%;
  transform: translateX(-50%);
  padding: 7px 16px;
  font-family: var(--font-display, 'Archivo', sans-serif);
  font-size: 0.82rem;
  font-weight: 900;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  white-space: nowrap;
  color: #fff;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 8px;
  pointer-events: none;
  animation: lap-flip 0.35s ease-out;
}

.lap-board.bell {
  color: #000;
  background: var(--color-neon);
  border-color: var(--color-neon);
  box-shadow: 0 0 24px rgba(125, 255, 30, 0.6);
}

@keyframes lap-flip {
  from {
    opacity: 0;
    transform: translateX(-50%) scale(1.25);
  }
}

.reveal {
  position: absolute;
  top: 16%;
  left: 16px;
  right: 16px;
  display: grid;
  justify-items: center;
  gap: 6px;
  text-align: center;
  pointer-events: none;
  animation: rise 0.35s ease-out;
}

.reveal-time {
  font-size: clamp(4rem, 22vw, 8rem);
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.03em;
  color: var(--color-neon);
  text-shadow: 0 0 34px rgba(125, 255, 30, 0.55);
}

.reveal-tier {
  font-size: clamp(1.4rem, 7vw, 2.4rem);
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
}

.reveal-compare {
  display: grid;
  gap: 8px;
  width: min(100%, 360px);
  margin: 14px 0 0;
  padding: 12px 14px;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(125, 255, 30, 0.35);
  border-radius: 12px;
}

.reveal-compare div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  text-align: left;
}

.reveal-compare dt {
  display: grid;
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.8);
}

.reveal-compare small {
  font-size: 0.7rem;
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: rgba(255, 255, 255, 0.55);
}

.reveal-compare dd {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 800;
  color: #fff;
}

.reveal-verdict {
  margin-top: 6px;
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-neon);
}

/* The narrator: what the gate's number means, word by word like subtitles */
.caption {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  /* The scrim runs to the bottom edge; the text sits above the skip bar */
  padding: 72px 24px max(116px, calc(env(safe-area-inset-bottom) + 100px));
  margin: 0;
  text-align: center;
  font-size: clamp(1.15rem, 5vw, 1.45rem);
  line-height: 1.38;
  font-weight: 600;
  text-wrap: balance;
  color: #fff;
  background: linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.7) 30%, rgba(0, 0, 0, 0.85));
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.9);
  pointer-events: none;
}

.caption .word {
  display: inline-block;
  opacity: 0;
  animation: word-in 0.32s ease-out forwards;
}

.caption .hi {
  font-weight: 800;
  color: var(--color-neon);
}

.caption.low .hi {
  color: #ff4d5e;
}

.caption.quiet {
  color: rgba(220, 230, 240, 0.85);
}

.caption.quiet .hi {
  color: #c4d4e4;
}

.caption.high .hi {
  text-shadow: 0 0 14px rgba(125, 255, 30, 0.7);
}

@keyframes word-in {
  from {
    opacity: 0;
    filter: blur(4px);
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    filter: none;
    transform: none;
  }
}

.auto {
  position: absolute;
  bottom: max(40px, calc(env(safe-area-inset-bottom) + 24px));
  left: 50%;
  display: grid;
  justify-items: center;
  gap: 8px;
  width: 120px;
  margin-left: -60px;
  pointer-events: none;
}

.auto-bar {
  display: block;
  width: 100%;
  height: 2px;
  background: var(--color-neon);
  transform-origin: left;
  animation: fill linear forwards;
}

.auto p {
  font-size: 0.65rem;
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.5);
}

.dip {
  position: absolute;
  top: 30%;
  left: 0;
  right: 0;
  text-align: center;
  font-size: clamp(4rem, 26vw, 10rem);
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  color: var(--color-neon);
  text-shadow: 0 0 40px rgba(125, 255, 30, 0.8);
  pointer-events: none;
  animation: pulse 0.3s ease-in-out infinite;
}

/* The photo-finish camera: a white flash, the viewfinder snapping in, the stamp */
.photo-flash {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  animation: photo-out 1.8s ease-in both;
}

.photo-flash::before {
  content: '';
  position: absolute;
  inset: 0;
  background: #fff;
  animation: photo-flash 0.6s ease-out both;
}

.photo-flash .viewfinder {
  position: absolute;
  inset: 18% 10%;
  --c: rgba(255, 255, 255, 0.95);
  background:
    linear-gradient(var(--c), var(--c)) top left / 34px 3px,
    linear-gradient(var(--c), var(--c)) top left / 3px 34px,
    linear-gradient(var(--c), var(--c)) top right / 34px 3px,
    linear-gradient(var(--c), var(--c)) top right / 3px 34px,
    linear-gradient(var(--c), var(--c)) bottom left / 34px 3px,
    linear-gradient(var(--c), var(--c)) bottom left / 3px 34px,
    linear-gradient(var(--c), var(--c)) bottom right / 34px 3px,
    linear-gradient(var(--c), var(--c)) bottom right / 3px 34px;
  background-repeat: no-repeat;
  filter: drop-shadow(0 0 6px rgba(0, 0, 0, 0.6));
  animation: viewfinder-in 0.35s cubic-bezier(0.2, 1.2, 0.4, 1) both;
}

.photo-flash p {
  position: relative;
  margin: 0 0 30vh;
  padding: 8px 16px;
  font-size: clamp(1.1rem, 6vw, 1.6rem);
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: #000;
  background: var(--color-neon);
  border-radius: 6px;
  box-shadow: 0 0 30px rgba(125, 255, 30, 0.6);
  animation: stamp-in 0.4s 0.08s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}

@keyframes photo-flash {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

@keyframes viewfinder-in {
  from {
    opacity: 0;
    transform: scale(1.18);
  }
}

@keyframes stamp-in {
  from {
    opacity: 0;
    transform: scale(1.6) rotate(-4deg);
  }
}

@keyframes photo-out {
  75% {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

.splash-screen {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  background: radial-gradient(ellipse at 50% 70%, rgba(40, 150, 255, 0.45), rgba(10, 60, 140, 0.25) 60%, transparent 85%);
  animation: splash-fade 1.6s ease-out both;
}

.splash-screen p {
  margin: 0 0 18vh;
  font-size: clamp(3.4rem, 20vw, 8rem);
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  color: #8fd8ff;
  text-shadow: 0 0 36px rgba(60, 170, 255, 0.9);
  animation: splash-pop 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}

@keyframes splash-fade {
  60% {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

@keyframes splash-pop {
  from {
    transform: scale(1.6) rotate(-6deg);
    opacity: 0;
  }
}

.result {
  position: absolute;
  top: 26%;
  left: 16px;
  right: 16px;
  display: grid;
  gap: 8px;
  text-align: center;
  opacity: 0;
  pointer-events: none;
}

.result-title {
  font-size: clamp(2.2rem, 11vw, 4.5rem);
  line-height: 1;
  font-weight: 900;
  font-stretch: 112%;
  text-transform: uppercase;
  color: #ff6b6b;
}

.result.won .result-title {
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.5);
}

.result-detail {
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

/* ---- Title card */

.card {
  position: absolute;
  top: 9%;
  left: 16px;
  right: 16px;
  text-align: center;
  pointer-events: none;
  transition: opacity 0.4s ease-out;
}

/* Gone before the guess comes in, so the two never read over each other */
.card.gone {
  opacity: 0;
}

.card-eyebrow,
.card-title,
.card-subtitle,
.card-tagline {
  margin: 0;
  opacity: 0;
}

.card-eyebrow {
  font-size: clamp(0.75rem, 2.6vw, 1rem);
  font-weight: 600;
  font-stretch: 112%;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.card-title {
  margin-top: 0.15em;
  font-size: clamp(4rem, min(24vw, 14vh), 10rem);
  line-height: 0.9;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.04em;
}

.card-subtitle {
  font-size: clamp(2.2rem, min(12vw, 7vh), 5rem);
  line-height: 0.95;
  font-weight: 900;
  font-stretch: 112%;
  letter-spacing: -0.03em;
  text-transform: uppercase;
  color: var(--color-neon);
  text-shadow: 0 0 30px rgba(125, 255, 30, 0.45);
}

.card-tagline {
  margin-top: 0.9em;
  font-size: clamp(0.95rem, 3.6vw, 1.2rem);
  font-weight: 500;
  color: rgba(255, 255, 255, 0.88);
}

.card-archetype {
  display: block;
  margin-top: 0.6em;
  font-weight: 800;
  font-stretch: 112%;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--color-neon);
}

/* ---- Athlete profile: the start list rests on your lane */

.profile {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  gap: 6px;
  padding: 64px 20px max(104px, calc(env(safe-area-inset-bottom) + 88px));
  background: linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.78) 26%, rgba(0, 0, 0, 0.92));
  pointer-events: none;
}

.profile-eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.72rem;
  font-weight: 700;
  font-stretch: 112%;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.75);
  animation: slide-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.profile-lane {
  padding: 4px 8px;
  color: #000;
  background: var(--color-neon);
  border-radius: 4px;
  letter-spacing: 0.18em;
}





.facts {
  display: grid;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.fact {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 12px;
  padding: 9px 12px;
  background: rgba(125, 255, 30, 0.07);
  border-left: 3px solid var(--color-neon);
  border-radius: 0 8px 8px 0;
  animation: slide-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.fact-label {
  align-self: center;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.65);
}

.fact-value {
  grid-row: span 2;
  align-self: center;
  font-size: clamp(1.3rem, 6.4vw, 1.8rem);
  font-weight: 900;
  font-stretch: 112%;
  color: var(--color-neon);
  text-shadow: 0 0 16px rgba(125, 255, 30, 0.4);
  white-space: nowrap;
}

.fact-quip {
  font-size: 0.92rem;
  line-height: 1.3;
  font-weight: 600;
}

.profile-auto {
  width: 200px;
  margin-left: -100px;
}

/* ---- Combined events: the stadium scoreboard of their best one, the last event still to run */

.scoreboard {
  margin-top: 8px;
  padding: 12px 12px 10px;
  background: rgba(4, 10, 4, 0.82);
  border: 1px solid rgba(125, 255, 30, 0.28);
  border-radius: 10px;
  box-shadow: 0 0 40px rgba(125, 255, 30, 0.08) inset;
  animation: slide-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.scoreboard-where {
  margin: 0 0 8px;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
}

.scoreboard-rows {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.leg {
  display: grid;
  grid-template-columns: 1.6em 1fr auto 3.2em;
  align-items: baseline;
  gap: 8px;
  padding: 3px 2px;
  font-family: 'Space Mono', ui-monospace, monospace;
  font-size: clamp(0.8rem, 3.6vw, 0.92rem);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  animation: board-row 0.28s steps(4, end) both;
}

.leg-no {
  color: rgba(255, 255, 255, 0.4);
  font-size: 0.82em;
}

.leg-event {
  font-family: inherit;
  color: rgba(255, 255, 255, 0.86);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.leg-mark {
  font-weight: 700;
  color: #fff;
}

.leg-points {
  text-align: right;
  font-weight: 700;
  color: var(--color-neon);
}

.scoreboard-total {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 8px;
  margin: 10px 2px 0;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
}

.scoreboard-total strong {
  font-family: 'Space Mono', ui-monospace, monospace;
  font-size: clamp(1.7rem, 8vw, 2.2rem);
  letter-spacing: 0.02em;
  color: var(--color-neon);
  text-shadow: 0 0 18px rgba(125, 255, 30, 0.45);
}

.scoreboard-quip {
  margin: 6px 2px 0;
  font-size: 1rem;
  font-weight: 800;
  font-stretch: 112%;
  animation: slide-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

@keyframes board-row {
  from {
    opacity: 0;
    transform: translateY(-4px);
    filter: brightness(2.4);
  }
}

@keyframes slide-in {
  from {
    opacity: 0;
    transform: translateX(-24px);
  }
}

/* ---- Share deck */

.share {
  --card-w: min(72vw, 40dvh, 360px);
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: auto 1fr auto auto auto;
  align-items: center;
  padding: max(28px, calc(env(safe-area-inset-top) + 20px)) 0 max(18px, env(safe-area-inset-bottom));
  background: radial-gradient(ellipse at 50% 45%, rgba(10, 30, 4, 0.72), rgba(0, 0, 0, 0.92) 70%);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  animation: fade-in 0.6s ease-out both;
}

.share-head {
  display: grid;
  gap: 4px;
  padding: 0 16px;
  text-align: center;
  animation: rise 0.5s 0.1s ease-out both;
}

.deck {
  display: flex;
  gap: 14px;
  padding: 18px calc(50% - var(--card-w) / 2);
  overflow-x: auto;
  overflow-y: visible;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.deck::-webkit-scrollbar {
  display: none;
}

.deck-card {
  position: relative;
  flex: 0 0 var(--card-w);
  aspect-ratio: 9 / 16;
  padding: 0;
  background: none;
  border: 0;
  scroll-snap-align: center;
  cursor: pointer;
  opacity: 0.5;
  transform: scale(0.86);
  perspective: 1100px;
  transition:
    transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1),
    opacity 0.35s;
  /* Dealt in from below, each as soon as it's printed */
  animation: deal 0.75s cubic-bezier(0.2, 0.9, 0.25, 1.15) backwards;
  animation-delay: calc(var(--i) * 70ms);
}

.deck-card.active {
  opacity: 1;
  transform: scale(1);
}

/* Front and back: it turns over the first time it's in the middle */
.flip {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transition: transform 0.8s cubic-bezier(0.3, 1.25, 0.45, 1);
}

.deck-card.revealed .flip {
  transform: rotateY(180deg);
}

.face {
  position: absolute;
  inset: 0;
  border-radius: 14px;
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

.face.front {
  overflow: hidden;
  background: #000;
  border: 1px solid rgba(125, 255, 30, 0.35);
  transform: rotateY(180deg);
  transition:
    border-color 0.35s,
    box-shadow 0.35s;
}

.deck-card.active .face.front {
  border-color: var(--color-neon);
  box-shadow:
    0 0 0 1px rgba(125, 255, 30, 0.4),
    0 0 40px rgba(125, 255, 30, 0.35),
    0 24px 60px rgba(0, 0, 0, 0.7);
}

.deck-card img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* The placeholder back never deals in: the pack's card lands right on it */
.deck-card.ghost {
  animation: none;
  cursor: default;
}

/* A glint across each card as it turns face up */
.shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 35%, rgba(255, 255, 255, 0.32) 48%, rgba(200, 255, 160, 0.18) 52%, transparent 65%);
  transform: translateX(-120%);
  pointer-events: none;
}

.deck-card.revealed .shine {
  animation: shine-flip 1.1s 0.45s ease-in-out both;
}

.deck-card.revealed.active .shine {
  animation:
    shine-flip 1.1s 0.45s ease-in-out both,
    shine-again 5s ease-in-out 3s infinite;
}

/* The email card: the rest of the deck, stacked face down behind a short form */
.deck-card.gate {
  cursor: default;
}

.gate-face {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding: 22px 18px;
  overflow: hidden auto;
  text-align: left;
  border-radius: 14px;
  border: 1px solid rgba(125, 255, 30, 0.35);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba(125, 255, 30, 0.16), transparent 70%),
    #050805;
  transition:
    border-color 0.35s,
    box-shadow 0.35s;
}

.deck-card.gate.active .gate-face {
  border-color: var(--color-neon);
  box-shadow:
    0 0 0 1px rgba(125, 255, 30, 0.4),
    0 0 40px rgba(125, 255, 30, 0.25),
    0 24px 60px rgba(0, 0, 0, 0.7);
}

/* Three backs fanned at the top: the cards still to come */
.gate-stack {
  position: relative;
  align-self: center;
  width: 30%;
  aspect-ratio: 9 / 16;
  margin-bottom: 8px;
}

.gate-stack > span {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 6px;
  border: 1px solid rgba(125, 255, 30, 0.3);
  background: #0b120b;
}

.gate-stack > span:nth-child(1) {
  transform: rotate(-11deg) translateX(-22%);
  opacity: 0.55;
}

.gate-stack > span:nth-child(2) {
  transform: rotate(9deg) translateX(20%);
  opacity: 0.75;
}

.deck-card.gate.active .gate-stack > span:nth-child(3) {
  animation: gate-bob 2.6s ease-in-out infinite;
}

@keyframes gate-bob {
  50% {
    transform: translateY(-5px);
  }
}

.gate-count {
  margin: 0;
  font-family: 'Space Mono', ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-neon);
}

.gate-face h3 {
  margin: 0 0 6px;
  font-size: clamp(18px, 5.4vw, 24px);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.01em;
}

.gate-face label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
}

.gate-face input {
  width: 100%;
  padding: 12px 14px;
  font: inherit;
  font-size: 16px;
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  outline: none;
  user-select: text;
  -webkit-user-select: text;
}

.gate-face input:focus {
  border-color: var(--color-neon);
}

.gate-face button {
  padding: 12px 14px;
  font: inherit;
  font-weight: 800;
  color: #000;
  background: var(--color-neon);
  border: 0;
  border-radius: 999px;
  cursor: pointer;
}

.gate-small {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.45);
}

/* Under the pack: laid out (so the pack knows where to land) but not seen yet */
.share.veiled > :not(.cp) {
  visibility: hidden;
}

/* Once the card has landed: the rest of the deck slides in from the side, the controls rise */
.share.landed .deck-card:not(:first-child) {
  animation: land-in 0.7s cubic-bezier(0.2, 0.9, 0.25, 1) backwards;
  animation-delay: calc(var(--i) * 70ms + 120ms);
}

.share.landed .share-head,
.share.landed .counter,
.share.landed .share-actions,
.share.landed .share-tools {
  animation: rise-in 0.55s 0.25s ease-out both;
}

.hidden {
  visibility: hidden;
}

.counter {
  padding: 2px 0 12px;
  text-align: center;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.2em;
  color: rgba(255, 255, 255, 0.5);
}

.counter strong {
  color: var(--color-neon);
}

.photo-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.photo-note {
  margin: 0;
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.5);
}

.photo-note.bad {
  color: #ff6b6b;
}

.share-actions {
  display: flex;
  justify-content: center;
  padding: 0 16px;
  animation: rise 0.5s 0.9s ease-out both;
}

.share-primary {
  padding: 17px 20px;
  font: 800 0.9rem/1 'Archivo', sans-serif;
  font-stretch: 112%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-radius: 999px;
  cursor: pointer;
}

.share-primary {
  flex: 0 1 320px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #000;
  background: var(--color-neon);
  border: 0;
  box-shadow: 0 0 26px rgba(125, 255, 30, 0.5);
}

.share-primary:disabled {
  opacity: 0.6;
}

/* The quiet row: your photo, the AI pack, all of them at once */
.share-tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 2px 14px;
  min-height: 44px;
  padding: 10px 12px 0;
}

.tool {
  position: relative;
  padding: 8px 4px;
  font: 700 0.68rem/1 'Archivo', sans-serif;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.72);
  background: none;
  border: 0;
  cursor: pointer;
}

.tool.pro {
  color: var(--color-neon);
}

.tool.busy,
.tool:disabled {
  opacity: 0.55;
}

@keyframes deal {
  from {
    opacity: 0;
    transform: translateY(70vh) rotate(calc(-10deg + var(--i) * 4deg)) scale(0.7);
  }
}

@keyframes land-in {
  from {
    opacity: 0;
    transform: translateX(55vw) rotate(8deg) scale(0.8);
  }
}

@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}

@keyframes shine-flip {
  from {
    transform: translateX(-120%);
  }
  to {
    transform: translateX(120%);
  }
}

@keyframes shine {
  from {
    transform: translateX(-120%);
  }
  to {
    transform: translateX(120%);
  }
}

@keyframes shine-again {
  0%,
  80% {
    transform: translateX(-120%);
  }
  100% {
    transform: translateX(120%);
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.55;
    transform: scale(0.97);
  }
}

@keyframes flash {
  from {
    opacity: 0.95;
  }
  to {
    opacity: 0;
  }
}

@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-10px);
  }
  75% {
    transform: translateX(10px);
  }
}

@keyframes ring {
  from {
    transform: scale(0.8);
    opacity: 1;
  }
  to {
    transform: scale(1.5);
    opacity: 0;
  }
}

@keyframes fill {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ring,
  .dip,
  .penalty,
  .deck-card,
  .shine {
    animation: none;
  }
}
</style>
