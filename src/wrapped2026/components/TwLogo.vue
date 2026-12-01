<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { drawLogo } from '../brand/logo'
import { ensureFonts, FONT } from '../wrap/draw'

/*
 * The logo on a page: drawn by the same code as on the share cards and flags, at the screen's
 * pixel density. `height` is the mark's height in CSS pixels.
 */

const props = withDefaults(defineProps<{ height?: number; tag?: string }>(), { height: 28, tag: undefined })

const canvas = ref<HTMLCanvasElement>()
const width = ref(props.height * 9)

onMounted(async () => {
  await ensureFonts()
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  const h = props.height
  // Room above for the finish line, below for the tag
  const padTop = h * 0.15
  const total = h + padTop + (props.tag ? h * 0.55 : h * 0.12)
  const measure = el.getContext('2d')!
  measure.font = `expanded 900 ${h * 1.05}px ${FONT}`
  const w = Math.ceil(drawWidth(measure, h))
  width.value = w
  el.width = w * dpr
  el.height = Math.ceil(total * dpr)
  el.style.width = `${w}px`
  el.style.height = `${total}px`
  const ctx = el.getContext('2d')!
  ctx.scale(dpr, dpr)
  drawLogo(ctx, h * 0.05, padTop + h / 2, h, { tag: props.tag })
})

/** The logo's drawn width, plus the lean of the last letter */
function drawWidth(ctx: CanvasRenderingContext2D, h: number) {
  const probe = document.createElement('canvas').getContext('2d')!
  probe.font = ctx.font
  return drawLogo(probe, 0, h / 2, h) + h * 0.35
}
</script>

<template>
  <canvas ref="canvas" class="tw-logo" role="img" aria-label="TrackWrapped" :style="{ width: `${width}px`, height: `${props.height * 1.3}px` }" />
</template>

<style scoped>
.tw-logo {
  display: block;
  max-width: 100%;
}
</style>
