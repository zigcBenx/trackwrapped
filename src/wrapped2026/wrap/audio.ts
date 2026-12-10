// Stadium sound effects, synthesised with WebAudio so there are no files to load.
// The crowd is synthesised too: a murmur bed that follows the fans on screen, and roars built from
// dozens of formant-filtered voices, claps and whistles (a real recording would still sound better).
// Browsers only allow audio after a user gesture: call `unlock()` from the first tap.

export function createStadiumAudio() {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let noise: AudioBuffer | null = null
  let muted = false
  /** Their Spotify soundtrack is playing: the musical stings step aside so nothing clashes with it */
  let musicMode = false
  /** The crowd murmur: always running, its level follows the stands */
  let bed: GainNode | null = null

  function startBed() {
    if (!ctx || !master) return
    // Four seconds of brown-ish noise, looped: a low rumble of thousands of conversations
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.06
      data[i] = last * 3.2
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const swell = ctx.createGain()
    swell.gain.value = 0.8
    // Slow, uneven swells, like a crowd breathing
    for (const [rate, depth] of [
      [0.23, 0.15],
      [0.61, 0.08],
    ] as const) {
      const lfo = ctx.createOscillator()
      lfo.frequency.value = rate
      const amount = ctx.createGain()
      amount.gain.value = depth
      lfo.connect(amount).connect(swell.gain)
      lfo.start()
    }
    bed = ctx.createGain()
    bed.gain.value = 0
    for (const [frequency, q] of [
      [420, 0.8],
      [1100, 1.1],
      [2400, 1.6],
    ] as const) {
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = frequency
      band.Q.value = q
      source.connect(band).connect(swell)
    }
    swell.connect(bed).connect(master)
    source.start()
  }

  /*
   * iPhones treat Web Audio like a ringtone: the silent switch mutes it, while a media player (the
   * Spotify embed) plays through. So the stadium stayed mute until the song dropped on the gun.
   * Declaring the page a media player fixes it: the Audio Session API (iOS 16.4+), or on older
   * phones a silent looping <audio>, which switches the page's audio session the same way.
   */
  let keepAlive: HTMLAudioElement | null = null
  function playThroughSilentSwitch() {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) {
      try {
        session.type = 'playback'
        return
      } catch {
        // Fall through to the <audio> trick
      }
    }
    if (!/iPhone|iPad|iPod/i.test(navigator.userAgent) || keepAlive) return
    keepAlive = new Audio(silentWav())
    keepAlive.loop = true
    keepAlive.setAttribute('playsinline', '')
    void keepAlive.play().catch(() => {})
  }

  function unlock() {
    if (ctx) return
    playThroughSilentSwitch()
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = muted ? 0 : 0.9
    master.connect(ctx.destination)

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    startBed()
    void loadGun()
    void loadAnnouncer()
  }

  /*
   * The starting gun is a real recording ("9 mm gunshot" by Mike Koenig, CC BY-SA 4.0, from Wikimedia
   * Commons, trimmed to the bang and its tail; credited on the home page). Loaded once the sound is unlocked, long
   * before the gun; if it hasn't arrived (or won't decode), the synthesised shot stands in.
   */
  let gunSample: AudioBuffer | null = null
  async function loadGun() {
    try {
      const response = await fetch('/sounds/starting-gun.mp3')
      if (!response.ok || !ctx) return
      const bytes = await response.arrayBuffer()
      gunSample = await ctx.decodeAudioData(bytes)
    } catch {
      gunSample = null
    }
  }

  /*
   * The stadium announcer's welcome, one read for every discipline: "Ladies and gentlemen, welcome to
   * TrackWrapped twenty twenty-six! Tonight... the athlete to beat!" (generated speech, OpenAI gpt-audio via
   * OpenRouter, voice "ash"). Loaded with the gun; if it isn't there in time, the outside plays without it.
   */
  let announcerSample: AudioBuffer | null = null
  /** When the welcome was asked for before the file arrived: it still plays if it lands soon after */
  let announcerWanted = 0
  async function loadAnnouncer() {
    try {
      const response = await fetch('/sounds/announcer.mp3')
      if (!response.ok || !ctx) return
      announcerSample = await ctx.decodeAudioData(await response.arrayBuffer())
      if (announcerWanted && performance.now() - announcerWanted < 1800) announce()
    } catch {
      announcerSample = null
    }
    announcerWanted = 0
  }
  let announcerOut: GainNode | null = null

  /**
   * The voice through the stadium PA: horn speakers (no deep lows or airy highs, a little driven),
   * the delayed speakers further round the bowl, and the whole stand ringing after it.
   */
  function announce(level = 1) {
    if (!ctx || !master) return
    if (!announcerSample) {
      announcerWanted = performance.now()
      return
    }
    announcerWanted = 0
    hushAnnouncer(0)
    const t = now()
    const source = ctx.createBufferSource()
    source.buffer = announcerSample
    const out = ctx.createGain()
    out.gain.value = level
    out.connect(master)
    announcerOut = out
    const low = ctx.createBiquadFilter()
    low.type = 'highpass'
    low.frequency.value = 220
    const high = ctx.createBiquadFilter()
    high.type = 'lowpass'
    high.frequency.value = 5200
    const horn = ctx.createBiquadFilter()
    horn.type = 'peaking'
    horn.frequency.value = 1900
    horn.gain.value = 5
    horn.Q.value = 0.9
    const drive = ctx.createWaveShaper()
    drive.curve = softClip()
    const pre = ctx.createGain()
    pre.gain.value = 0.55
    const voice = ctx.createGain()
    voice.gain.value = 1.1
    source.connect(low).connect(high).connect(horn).connect(pre).connect(drive).connect(voice).connect(out)
    // The far speakers, a beat behind and duller
    for (const [delay, gain, cutoff] of [
      [0.085, 0.32, 3400],
      [0.19, 0.2, 2400],
      [0.33, 0.1, 1700],
    ] as const) {
      const echo = ctx.createDelay(1)
      echo.delayTime.value = delay
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = cutoff
      const amount = ctx.createGain()
      amount.gain.value = gain
      voice.connect(echo).connect(tone).connect(amount).connect(out)
    }
    const verb = ctx.createConvolver()
    verb.buffer = stadiumReverb()
    const wet = ctx.createGain()
    wet.gain.value = 0.28
    voice.connect(verb).connect(wet).connect(out)
    source.start(t)
  }

  /** Fade the announcer out (a skip): over `seconds`, or cut at once */
  function hushAnnouncer(seconds = 0.4) {
    announcerWanted = 0
    if (!ctx || !announcerOut) return
    const out = announcerOut
    announcerOut = null
    out.gain.cancelScheduledValues(ctx.currentTime)
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime)
    out.gain.linearRampToValueAtTime(0, ctx.currentTime + Math.max(0.01, seconds))
    window.setTimeout(() => out.disconnect(), (seconds + 3.5) * 1000)
  }

  function noiseBurst(at: number, duration: number, filter: BiquadFilterType, frequency: number, level: number, q = 1) {
    if (!ctx || !master || !noise) return
    const source = ctx.createBufferSource()
    source.buffer = noise
    const biquad = ctx.createBiquadFilter()
    biquad.type = filter
    biquad.frequency.value = frequency
    biquad.Q.value = q
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(level, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    source.connect(biquad).connect(gain).connect(master)
    source.start(at, Math.random())
    source.stop(at + duration + 0.05)
  }

  function tone(at: number, frequency: number, duration: number, level: number, type: OscillatorType = 'sine', endFrequency?: number) {
    if (!ctx || !master) return
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(frequency, at)
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, at + duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    osc.connect(gain).connect(master)
    osc.start(at)
    osc.stop(at + duration + 0.05)
  }

  /** A soft sustained note: slow attack, long release */
  function pad(at: number, frequency: number, duration: number, level: number, type: OscillatorType = 'sine', endFrequency?: number) {
    if (!ctx || !master) return
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(frequency, at)
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, at + duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + duration * 0.25)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    osc.connect(gain).connect(master)
    osc.start(at)
    osc.stop(at + duration + 0.05)
  }

  const now = () => ctx?.currentTime ?? 0

  /** A stadium's reverb: 2.6 s of noise dying away and darkening, built once */
  let stadium: AudioBuffer | null = null
  function stadiumReverb() {
    if (stadium || !ctx) return stadium
    const rate = ctx.sampleRate
    const length = Math.round(rate * 2.6)
    stadium = ctx.createBuffer(2, length, rate)
    for (let channel = 0; channel < 2; channel++) {
      const data = stadium.getChannelData(channel)
      let low = 0
      for (let i = 0; i < length; i++) {
        const seconds = i / rate
        // Duller the longer it's been bouncing round the stands
        const darken = Math.min(0.92, 0.25 + seconds * 0.5)
        low = low * darken + (Math.random() * 2 - 1) * (1 - darken)
        data[i] = seconds < 0.03 ? 0 : low * Math.exp(-seconds * 2.4) * 2.2
      }
    }
    return stadium
  }

  /** As hot as the speaker goes, softly rounded at the top instead of crackling */
  let clipCurve: Float32Array<ArrayBuffer> | null = null
  function softClip() {
    if (clipCurve) return clipCurve
    clipCurve = new Float32Array(2048)
    for (let i = 0; i < clipCurve.length; i++) {
      const x = (i / (clipCurve.length - 1)) * 2 - 1
      clipCurve[i] = Math.tanh(x * 3) / Math.tanh(3)
    }
    return clipCurve
  }

  /**
   * The starter's pistol: a split-second crack, the blast's thump in the chest, the ring of it,
   * and the whole stadium throwing it back (slaps off the stands, then the long tail).
   * Everything through one soft clipper, so it's as loud as the phone allows.
   */
  function shot(t: number, level: number) {
    if (!ctx || !master || !noise) return
    if (gunSample) return recordedShot(t, level, gunSample)
    const bus = ctx.createGain()
    bus.gain.value = level
    const clip = ctx.createWaveShaper()
    clip.curve = softClip()
    clip.oversample = '4x'
    const drive = ctx.createGain()
    drive.gain.value = 0.9
    drive.connect(clip).connect(master)
    bus.connect(drive)
    // The stadium
    const verb = ctx.createConvolver()
    verb.buffer = stadiumReverb()
    const wet = ctx.createGain()
    wet.gain.value = 0.5
    bus.connect(verb).connect(wet).connect(drive)
    // Slaps off the near and far stands
    for (const [delay, gain, cutoff] of [
      [0.21, 0.32, 2600],
      [0.46, 0.18, 1600],
    ] as const) {
      const echo = ctx.createDelay(1)
      echo.delayTime.value = delay
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = cutoff
      const amount = ctx.createGain()
      amount.gain.value = gain
      bus.connect(echo).connect(tone).connect(amount).connect(drive)
    }

    const burst = (start: number, attack: number, peak: number, decay: number, filter: BiquadFilterType, frequency: number, q = 0.7) => {
      const source = ctx!.createBufferSource()
      source.buffer = noise
      const biquad = ctx!.createBiquadFilter()
      biquad.type = filter
      biquad.frequency.value = frequency
      biquad.Q.value = q
      const gain = ctx!.createGain()
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(peak, start + attack)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay)
      source.connect(biquad).connect(gain).connect(bus)
      source.start(start, Math.random())
      source.stop(start + attack + decay + 0.05)
    }
    // The crack: near-instant, every frequency at once
    burst(t, 0.0006, 2.4, 0.05, 'highpass', 250)
    // The blast: low and fast
    burst(t, 0.002, 1.6, 0.16, 'lowpass', 700)
    // The ring of it, a touch longer
    burst(t + 0.004, 0.004, 0.55, 0.3, 'bandpass', 2300, 0.9)
    // The thump in the chest: a pressure wave dropping away
    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(170, t)
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.2)
    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.0001, t)
    thumpGain.gain.linearRampToValueAtTime(1.4, t + 0.003)
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
    thump.connect(thumpGain).connect(bus)
    thump.start(t)
    thump.stop(t + 0.3)
  }

  /** The recording, with the stadium round it: a little of the reverb and the slaps off the stands */
  function recordedShot(t: number, level: number, sample: AudioBuffer) {
    if (!ctx || !master) return
    const source = ctx.createBufferSource()
    source.buffer = sample
    const bus = ctx.createGain()
    bus.gain.value = level
    source.connect(bus).connect(master)
    const verb = ctx.createConvolver()
    verb.buffer = stadiumReverb()
    const wet = ctx.createGain()
    wet.gain.value = 0.22 * level
    source.connect(verb).connect(wet).connect(master)
    for (const [delay, gain, cutoff] of [
      [0.21, 0.22, 2600],
      [0.46, 0.12, 1600],
    ] as const) {
      const echo = ctx.createDelay(1)
      echo.delayTime.value = delay
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = cutoff
      const amount = ctx.createGain()
      amount.gain.value = gain * level
      source.connect(echo).connect(tone).connect(amount).connect(master)
    }
    source.start(t)
  }

  /**
   * The crowd let down: a low "ohhh" from the whole stand, sliding down and dying away. Many quiet
   * voices under a broad murmur, so it reads as a stadium rather than any one person.
   */
  function groan(t: number, length: number) {
    if (!ctx || !master || !noise) return
    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, t)
    out.gain.exponentialRampToValueAtTime(1, t + 0.3)
    out.gain.setValueAtTime(1, t + length * 0.4)
    out.gain.exponentialRampToValueAtTime(0.0001, t + length)
    // Far away: soft top and a slap of echo off the far stand
    const air = ctx.createBiquadFilter()
    air.type = 'lowpass'
    air.frequency.value = 2200
    out.connect(air).connect(master)
    const echo = ctx.createDelay(1)
    echo.delayTime.value = 0.23
    const echoGain = ctx.createGain()
    echoGain.gain.value = 0.3
    air.connect(echo).connect(echoGain).connect(master)

    // The murmur under it, darkening as it fades
    const body = ctx.createBufferSource()
    body.buffer = noise
    body.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.7
    band.frequency.setValueAtTime(650, t)
    band.frequency.exponentialRampToValueAtTime(380, t + length)
    const bodyGain = ctx.createGain()
    bodyGain.gain.value = 0.7
    body.connect(band).connect(bodyGain).connect(out)
    body.start(t, Math.random())
    body.stop(t + length + 0.1)

    // "Ohhh" and "awww": each voice starts a touch high and slides down
    const vowels = [
      [570, 840], // "oh"
      [640, 1190], // "aw"
      [500, 900],
    ]
    for (let i = 0; i < 34; i++) {
      const start = t + Math.random() * 0.3
      const end = start + length * (0.7 + Math.random() * 0.3)
      const female = Math.random() < 0.4
      const base = female ? 260 + Math.random() * 120 : 115 + Math.random() * 70
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(base * 1.12, start)
      osc.frequency.exponentialRampToValueAtTime(base * (0.62 + Math.random() * 0.12), end)
      const gain = ctx.createGain()
      const level = (0.014 + Math.random() * 0.014) * (female ? 0.7 : 1)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(level, start + 0.2 + Math.random() * 0.2)
      gain.gain.exponentialRampToValueAtTime(0.0001, end)
      const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)]!
      for (const [frequency, q] of [
        [f1!, 6],
        [f2!, 8],
      ] as const) {
        const formant = ctx.createBiquadFilter()
        formant.type = 'bandpass'
        formant.frequency.value = frequency * (0.94 + Math.random() * 0.12)
        formant.Q.value = q
        osc.connect(formant).connect(gain)
      }
      gain.connect(out)
      osc.start(start)
      osc.stop(end + 0.05)
    }
  }

  return {
    unlock,
    announce,
    hushAnnouncer,
    get muted() {
      return muted
    },
    get musicMode() {
      return musicMode
    },
    setMusicMode(value: boolean) {
      musicMode = value
    },
    setMuted(value: boolean) {
      muted = value
      if (master && ctx) master.gain.setTargetAtTime(value ? 0 : 0.9, ctx.currentTime, 0.05)
    },

    /** A floodlight bank slamming on */
    clunk() {
      const t = now()
      tone(t, 90, 0.35, 0.5, 'sine', 40)
      noiseBurst(t, 0.08, 'highpass', 2500, 0.25)
    },

    heartbeat() {
      const t = now()
      tone(t, 60, 0.18, 0.5, 'sine', 45)
      tone(t + 0.22, 55, 0.2, 0.35, 'sine', 40)
    },

    /** Deeper, slower beat for bullet time */
    slowHeartbeat() {
      const t = now()
      tone(t, 48, 0.32, 0.75, 'sine', 32)
      noiseBurst(t, 0.06, 'lowpass', 180, 0.25)
      tone(t + 0.3, 44, 0.36, 0.5, 'sine', 30)
    },

    /** A spike hitting the track */
    step() {
      const t = now()
      tone(t, 110, 0.09, 0.22, 'sine', 55)
      noiseBurst(t, 0.035, 'bandpass', 2600, 0.05, 1.5)
    },

    gun() {
      shot(now(), 1)
    },

    /**
     * A false start, as in a real stadium: the gun, then straight away the recall gun (the second
     * shot that calls the field back), and the crowd's groan.
     */
    falseStart() {
      if (!ctx || !master || !noise) return
      const t = now()
      // (the two shots overlap their echoes, so each a touch quieter than the start gun)
      shot(t, 0.8)
      shot(t + 0.38, 0.85)
      groan(t + 0.55, 2.4)
    },

    /** The photo-finish camera: the flash tube's pop, the shutter's click-clack, the flash recharging */
    shutter() {
      if (!ctx || !master || !noise) return
      const t = now()
      noiseBurst(t, 0.05, 'highpass', 3000, 0.45)
      noiseBurst(t + 0.004, 0.02, 'bandpass', 5200, 0.7, 2)
      tone(t + 0.004, 1900, 0.025, 0.14, 'square', 900)
      noiseBurst(t + 0.08, 0.035, 'bandpass', 3400, 0.6, 2)
      tone(t + 0.08, 260, 0.06, 0.3, 'sine', 120)
      tone(t + 0.18, 2200, 0.8, 0.02, 'sine', 7600)
    },

    /** A burst of speed */
    whoosh() {
      if (!ctx || !master || !noise) return
      const t = now()
      const source = ctx.createBufferSource()
      source.buffer = noise
      const biquad = ctx.createBiquadFilter()
      biquad.type = 'bandpass'
      biquad.Q.value = 1.4
      biquad.frequency.setValueAtTime(300, t)
      biquad.frequency.exponentialRampToValueAtTime(2400, t + 0.35)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.1)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
      source.connect(biquad).connect(gain).connect(master)
      source.start(t, Math.random())
      source.stop(t + 0.6)
    },

    /**
     * The lane lines shooting down the track: a sci-fi "zoom". A detuned saw pair sweeps up through
     * an opening filter over a sub thump, with a sizzle of noise and a tail bouncing off the stands.
     */
    zoom() {
      if (!ctx || !master || !noise) return
      const t = now()
      const length = 0.9
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = 9
      filter.frequency.setValueAtTime(300, t)
      filter.frequency.exponentialRampToValueAtTime(7000, t + length * 0.7)
      filter.frequency.exponentialRampToValueAtTime(1200, t + length)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.06)
      gain.gain.setValueAtTime(0.16, t + length * 0.55)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
      // Echo off the stands
      const delay = ctx.createDelay(1)
      delay.delayTime.value = 0.16
      const feedback = ctx.createGain()
      feedback.gain.value = 0.32
      const wet = ctx.createGain()
      wet.gain.value = 0.5
      filter.connect(gain).connect(master)
      gain.connect(delay).connect(feedback).connect(delay)
      delay.connect(wet).connect(master)
      for (const detune of [-14, 9]) {
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.detune.value = detune
        osc.frequency.setValueAtTime(110, t)
        osc.frequency.exponentialRampToValueAtTime(1760, t + length * 0.8)
        osc.connect(filter)
        osc.start(t)
        osc.stop(t + length + 0.05)
      }
      tone(t, 70, 0.5, 0.45, 'sine', 38)
      const sizzle = ctx.createBufferSource()
      sizzle.buffer = noise
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = 3
      band.frequency.setValueAtTime(1500, t)
      band.frequency.exponentialRampToValueAtTime(9000, t + length * 0.8)
      const sizzleGain = ctx.createGain()
      sizzleGain.gain.setValueAtTime(0.0001, t)
      sizzleGain.gain.exponentialRampToValueAtTime(0.12, t + length * 0.6)
      sizzleGain.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.1)
      sizzle.connect(band).connect(sizzleGain).connect(master)
      sizzle.start(t, Math.random())
      sizzle.stop(t + length + 0.2)
      // Let the echo ring out, then free the loop
      setTimeout(() => {
        feedback.disconnect()
        delay.disconnect()
      }, 2500)
    },

    /** The crowd clapping the rhythm for a jumper or thrower */
    clap() {
      const t = now()
      for (let i = 0; i < 4; i++) noiseBurst(t + Math.random() * 0.03, 0.05, 'bandpass', 1100 + Math.random() * 900, 0.16, 1.1)
      tone(t, 120, 0.08, 0.12, 'sine', 70)
    },

    /** A HUD blip; `step` climbs the scale (lane numbers lighting up one by one) */
    blip(step = 0) {
      const t = now()
      const f = 660 * Math.pow(2, (step * 2) / 12)
      tone(t, f, 0.12, 0.06, 'square')
      tone(t, f * 2, 0.08, 0.03, 'sine')
    },

    /** The crowd murmur level, 0..1 (eased, so call it every frame) */
    setCrowd(level: number) {
      if (!ctx || !bed) return
      bed.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * (musicMode ? 0.14 : 0.28), ctx.currentTime, 0.35)
    },

    /**
     * The crowd roars: a swell of voices ("wooo" and "aaah" through vowel formants, gliding up),
     * a storm of claps, a couple of whistles, echoing off the stands. `strength` 0..1, `length` in seconds.
     */
    roar(strength = 1, length = 4) {
      if (!ctx || !master || !noise) return
      const t = now()
      const peak = 0.75 * strength
      const out = ctx.createGain()
      out.gain.setValueAtTime(0.0001, t)
      out.gain.exponentialRampToValueAtTime(peak, t + 0.45)
      out.gain.setValueAtTime(peak, t + length * 0.45)
      out.gain.exponentialRampToValueAtTime(0.0001, t + length)
      // Heard from the middle of the stadium: soft top, and an echo off the far stand
      const air = ctx.createBiquadFilter()
      air.type = 'lowpass'
      air.frequency.value = 3800
      out.connect(air).connect(master)
      const echo = ctx.createDelay(1)
      echo.delayTime.value = 0.23
      const echoGain = ctx.createGain()
      echoGain.gain.value = 0.35
      air.connect(echo).connect(echoGain).connect(master)

      // The body: broadband roar
      const body = ctx.createBufferSource()
      body.buffer = noise
      body.loop = true
      for (const [frequency, q, level] of [
        [700, 0.6, 0.5],
        [1700, 0.9, 0.35],
      ] as const) {
        const band = ctx.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = frequency
        band.Q.value = q
        const gain = ctx.createGain()
        gain.gain.value = level
        body.connect(band).connect(gain).connect(out)
      }
      body.start(t, Math.random())
      body.stop(t + length + 0.1)

      // Voices: each a buzzing throat through two vowel formants, cheering upwards
      const vowels = [
        [730, 1090], // "aah"
        [570, 840], // "ooh"
        [440, 1020], // "woo"
        [660, 1720], // "yeah"
      ]
      const voices = Math.round(14 + strength * 16)
      for (let i = 0; i < voices; i++) {
        const start = t + Math.random() * 0.5
        const end = start + length * (0.5 + Math.random() * 0.45)
        const female = Math.random() < 0.4
        const base = female ? 300 + Math.random() * 180 : 140 + Math.random() * 120
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(base, start)
        osc.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * 0.35), start + 0.5 + Math.random() * 0.4)
        osc.frequency.exponentialRampToValueAtTime(base * (0.95 + Math.random() * 0.15), end)
        const vibrato = ctx.createOscillator()
        vibrato.frequency.value = 5 + Math.random() * 2.5
        const vibratoDepth = ctx.createGain()
        vibratoDepth.gain.value = base * 0.018
        vibrato.connect(vibratoDepth).connect(osc.frequency)
        const gain = ctx.createGain()
        const level = (0.012 + Math.random() * 0.016) * (female ? 0.8 : 1)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(level, start + 0.15 + Math.random() * 0.2)
        gain.gain.exponentialRampToValueAtTime(0.0001, end)
        const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)]!
        for (const [frequency, q] of [
          [f1!, 7],
          [f2!, 9],
        ] as const) {
          const formant = ctx.createBiquadFilter()
          formant.type = 'bandpass'
          formant.frequency.value = frequency * (0.95 + Math.random() * 0.1)
          formant.Q.value = q
          osc.connect(formant).connect(gain)
        }
        gain.connect(out)
        osc.start(start)
        vibrato.start(start)
        osc.stop(end + 0.05)
        vibrato.stop(end + 0.05)
      }

      // Applause: hundreds of hands, thinning out as the roar fades
      const claps = Math.round(length * 26 * strength)
      for (let i = 0; i < claps; i++) {
        const at = t + 0.2 + Math.pow(Math.random(), 1.4) * length * 0.85
        noiseBurst(at, 0.025 + Math.random() * 0.02, 'bandpass', 1300 + Math.random() * 1500, (0.04 + Math.random() * 0.06) * strength, 1.2)
      }
      // A whistle or two
      for (let i = 0; i < (strength > 0.7 ? 2 : 1); i++) {
        const at = t + 0.3 + Math.random() * length * 0.4
        const f = 2300 + Math.random() * 500
        tone(at, f, 0.35, 0.025 * strength, 'sine', f * 1.25)
        tone(at + 0.42, f * 1.25, 0.5, 0.02 * strength, 'sine', f * 0.9)
      }
    },

    /** Smashing through a holographic gate */
    shatter() {
      const t = now()
      noiseBurst(t, 0.3, 'highpass', 5000, 0.35)
      tone(t, 1320, 0.5, 0.12, 'sine', 1760)
      tone(t + 0.03, 1980, 0.4, 0.06, 'sine')
    },

    /** The bell for the last lap: a bright brass clang, rung three times */
    bell() {
      const t = now()
      for (let k = 0; k < 3; k++) {
        const at = t + k * 0.34
        ;[1, 2.76, 5.4, 8.93].forEach((ratio, i) => tone(at, 760 * ratio, 1.4 - i * 0.25, 0.16 / (i + 1), 'sine'))
        noiseBurst(at, 0.03, 'highpass', 5000, 0.06)
      }
    },

    /** Into the water jump: a heavy splash and some bubbles */
    splash() {
      const t = now()
      noiseBurst(t, 0.55, 'lowpass', 900, 0.5)
      noiseBurst(t + 0.02, 0.3, 'bandpass', 2200, 0.25, 0.8)
      for (let i = 0; i < 6; i++) tone(t + 0.18 + i * 0.07, 300 + ((i * 137) % 500), 0.09, 0.05, 'sine', 900 + ((i * 211) % 600))
    },

    /** A short bright confirmation, e.g. a stat appearing */
    ping() {
      const t = now()
      tone(t, 880, 0.25, 0.1, 'sine')
      tone(t + 0.06, 1320, 0.3, 0.07, 'sine')
    },

    /** A high: a bright major chord blooming open */
    rise() {
      const t = now()
      noiseBurst(t, 0.9, 'highpass', 7000, 0.08)
      // Their song is the soundtrack: no chord to clash with it
      if (musicMode) return
      ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(t + i * 0.07, f, 1.6, 0.09, 'triangle')
        pad(t + i * 0.07, f * 2, 1.4, 0.025)
      })
      tone(t, 130.81, 1.2, 0.3, 'sine')
    },

    /** A low: everything sinks, a dark minor drone */
    sink() {
      const t = now()
      noiseBurst(t, 1.4, 'lowpass', 300, 0.12)
      if (musicMode) return
      pad(t, 220, 2.2, 0.16, 'sine', 98)
      pad(t, 110, 2.6, 0.2, 'sine')
      pad(t + 0.1, 130.81, 2.4, 0.08, 'triangle')
    },

    /** The quiet months: wind over an empty stadium */
    hush() {
      const t = now()
      noiseBurst(t, 2.6, 'bandpass', 500, 0.06, 0.6)
      if (!musicMode) pad(t, 196, 2.4, 0.04, 'sine')
    },

    /** The page went to the background (app switch, closed in-app browser): silence everything */
    suspend() {
      if (ctx?.state === 'running') void ctx.suspend()
      keepAlive?.pause()
    },
    /** Back on the page: the stadium picks up where it was */
    resume() {
      if (keepAlive?.paused) void keepAlive.play().catch(() => {})
      if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
    },
    dispose() {
      keepAlive?.pause()
      if (keepAlive) URL.revokeObjectURL(keepAlive.src)
      keepAlive = null
      void ctx?.close()
      ctx = null
    },
  }
}

export type StadiumAudio = ReturnType<typeof createStadiumAudio>

/** Half a second of silence as a WAV blob URL (8 kHz, 8-bit mono), for the silent-switch workaround */
function silentWav() {
  const samples = 4000
  const buffer = new ArrayBuffer(44 + samples)
  const view = new DataView(buffer)
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, 8000, true)
  view.setUint32(28, 8000, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  new Uint8Array(buffer, 44).fill(128) // 8-bit silence is the midpoint
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }))
}
