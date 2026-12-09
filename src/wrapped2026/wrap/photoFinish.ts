import { fitFont, NEON_CSS, setFont } from './draw'

/*
 * The photo-finish selfie. Real photo-finish cameras don't take photos: they record one column of
 * pixels at the line over and over, so a runner is drawn by time passing. We do the same with the
 * front camera while the player dips (the slit-scan streak), grab their face as they hit the line,
 * and print it like a finish-line image.
 *
 * Everything stays on the device: frames are drawn into canvases, never uploaded, and the camera
 * is switched off as soon as the finish is captured.
 */

const WORK_W = 240
const WORK_H = 320

export interface PhotoFinishLabels {
  /** The print's header: "PHOTO FINISH" for runs, "TAKEOFF" / "RELEASE" for the runway */
  heading?: string
  name: string
  discipline: string
  /** The time printed at the finish line */
  mark: string
  verdict: string
}

let filterWorks: boolean | null = null
/** Whether this browser really applies ctx.filter (some expose it and ignore it): draw red through grayscale and look */
function canvasFilterWorks() {
  if (filterWorks !== null) return filterWorks
  try {
    const probe = document.createElement('canvas')
    probe.width = probe.height = 1
    const ctx = probe.getContext('2d', { willReadFrequently: true })!
    ctx.filter = 'grayscale(1)'
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    filterWorks = Math.abs(r! - g!) < 8 && Math.abs(g! - b!) < 8
  } catch {
    filterWorks = false
  }
  return filterWorks
}

export function createPhotoFinish() {
  let stream: MediaStream | null = null
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.setAttribute('playsinline', '')

  const streak = document.createElement('canvas')
  streak.width = 220
  streak.height = WORK_H
  const streakCtx = streak.getContext('2d')!
  let columns = 0
  let face: HTMLCanvasElement | null = null

  /** Mirrored, cover-fitted video frame */
  function drawFrame(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) return false
    const scale = Math.max(width / vw, height / vh)
    const w = vw * scale
    const h = vh * scale
    ctx.save()
    ctx.translate(width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h)
    ctx.restore()
    return true
  }

  return {
    get active() {
      return stream !== null
    },

    /** Must be called from a tap: browsers only open the camera on a user gesture */
    async start() {
      if (!navigator.mediaDevices?.getUserMedia) return false
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
          audio: false,
        })
        video.srcObject = stream
        await video.play()
        return true
      } catch {
        stream = null
        return false
      }
    },

    /** One column per frame while dipping: the middle of the picture, straight from the video */
    sample() {
      if (!stream || columns >= streak.width || video.readyState < 2) return
      const vw = video.videoWidth
      const vh = video.videoHeight
      if (!vw || !vh) return
      // The same crop as a cover-fitted frame (mirroring doesn't move the middle column)
      const scale = Math.max(WORK_W / vw, WORK_H / vh)
      const sh = WORK_H / scale
      streakCtx.drawImage(video, Math.floor(vw / 2), (vh - sh) / 2, 1, sh, columns, 0, 1, WORK_H)
      columns++
    },

    /** The face at the line */
    snap() {
      if (!stream || video.readyState < 2) return
      const canvas = document.createElement('canvas')
      canvas.width = 540
      canvas.height = 960
      if (drawFrame(canvas.getContext('2d')!, canvas.width, canvas.height)) face = canvas
    },

    stop() {
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
      video.srcObject = null
    },

    get captured() {
      return face !== null
    },

    /** The finished photo-finish print, 960x1200 */
    compose(labels: PhotoFinishLabels) {
      if (!face) return null
      const W = 960
      const H = 1200
      const top = 110
      const bottom = 140
      const line = 400
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)

      // The print: time streak up to the line, the face at the line. Grayscale, contrast 1.35,
      // brightness 1.15: by the canvas filter where it works (fast), by hand where it doesn't (iOS Safari)
      const imageH = H - top - bottom
      const gpu = canvasFilterWorks()
      if (gpu) ctx.filter = 'grayscale(1) contrast(1.35) brightness(1.15)'
      if (columns > 0) ctx.drawImage(streak, 0, 0, columns, WORK_H, 0, top, line, imageH)
      ctx.drawImage(face, 0, 0, face.width, face.height, line, top, W - line, imageH)
      if (gpu) ctx.filter = 'none'
      else {
        const image = ctx.getImageData(0, top, W, imageH)
        const px = image.data
        for (let i = 0; i < px.length; i += 4) {
          const luma = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!
          const value = (((luma - 127.5) * 1.35 + 127.5) * 1.15) | 0
          px[i] = px[i + 1] = px[i + 2] = value < 0 ? 0 : value > 255 ? 255 : value
        }
        ctx.putImageData(image, 0, top)
      }
      // Neon-tinted monochrome
      ctx.globalCompositeOperation = 'multiply'
      ctx.fillStyle = 'rgb(175, 255, 120)'
      ctx.fillRect(0, top, W, imageH)
      ctx.globalCompositeOperation = 'source-over'
      // Fine vertical scan lines, like a line-scan sensor
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      for (let x = 0; x < W; x += 5) ctx.fillRect(x, top, 1, imageH)

      // The finish line
      ctx.shadowColor = 'rgba(125,255,30,0.9)'
      ctx.shadowBlur = 24
      ctx.fillStyle = NEON_CSS
      ctx.fillRect(line - 3, top - 20, 6, imageH + 40)
      ctx.shadowBlur = 0

      // Header
      ctx.textAlign = 'left'
      setFont(ctx, 800, 40, 10)
      ctx.fillStyle = NEON_CSS
      ctx.fillText(labels.heading ?? 'PHOTO FINISH', 32, 72)
      ctx.textAlign = 'right'
      setFont(ctx, 700, 34, 6)
      ctx.fillStyle = '#fff'
      ctx.fillText(labels.discipline.toUpperCase(), W - 32, 72)

      // Time ruler in hundredths, the athlete's mark at the line
      const rulerY = H - bottom
      ctx.fillStyle = '#000'
      ctx.fillRect(0, rulerY, W, bottom)
      ctx.fillStyle = 'rgba(255,255,255,0.8)'
      // "10.85", or "1:52.34" past a minute (the ruler reads the same way)
      const base = String(labels.mark).split(':').reduce((total, part) => total * 60 + Number.parseFloat(part), 0)
      const tick = (value: number) => {
        if (value < 60) return value.toFixed(2)
        const minutes = Math.floor(value / 60)
        return `${minutes}:${(value - minutes * 60).toFixed(2).padStart(5, '0')}`
      }
      for (let k = -2; k <= 7; k++) {
        const x = line - k * 72
        for (let minor = 1; minor < 4; minor++) ctx.fillRect(x + minor * 18, rulerY, 1, 10)
        ctx.fillRect(x - 1, rulerY, 2, 22)
        if (Number.isFinite(base) && k >= 0) {
          ctx.textAlign = 'center'
          setFont(ctx, k === 0 ? 800 : 600, k === 0 ? 30 : 22, 1, false)
          ctx.fillStyle = k === 0 ? NEON_CSS : 'rgba(255,255,255,0.6)'
          ctx.fillText(tick(base + k * 0.01), x, rulerY + 54)
          ctx.fillStyle = 'rgba(255,255,255,0.8)'
        }
      }

      // Caption
      ctx.textAlign = 'left'
      ctx.fillStyle = '#fff'
      fitFont(ctx, labels.name.toUpperCase(), 900, 44, 470, 24, 2)
      ctx.fillText(labels.name.toUpperCase(), 32, H - 34)
      ctx.textAlign = 'right'
      setFont(ctx, 800, 30, 4)
      ctx.fillStyle = NEON_CSS
      ctx.fillText(labels.verdict.toUpperCase(), W - 32, H - 36)
      return canvas
    },
  }
}

export type PhotoFinish = ReturnType<typeof createPhotoFinish>
