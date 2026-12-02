<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { drawLogo } from '../brand/logo'
import { ensureFonts } from '../wrap/draw'

/*
 * The logo on a page: drawn by the same code as on the share cards and flags, at the screen's
 * pixel density. `height` is the mark's height in CSS pixels. The page is black, so no plate.
 */

const props = withDefaults(defineProps<{ height?: number; tag?: string }>(), { height: 28, tag: undefined })

const canvas = ref<HTMLCanvasElement>()
const width = ref(props.height * 6)
// Room for the mark's glow
const pad = props.height * 0.25
const total = props.height + pad * 2

onMounted(async () => {
  await ensureFonts()
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  const h = props.height
  const probe = document.createElement('canvas').getContext('2d')!
  const w = Math.ceil(drawLogo(probe, 0, h / 2, h, { tag: props.tag, plate: false }) + pad * 2)
  width.value = w
  el.width = w * dpr
  el.height = Math.ceil(total * dpr)
  const ctx = el.getContext('2d')!
  ctx.scale(dpr, dpr)
  drawLogo(ctx, pad, total / 2, h, { tag: props.tag, plate: false })
})
</script>

<template>
  <canvas ref="canvas" class="tw-logo" role="img" aria-label="TrackWrapped" :style="{ width: `${width}px`, height: `${total}px` }" />
</template>

<style scoped>
.tw-logo {
  display: block;
  max-width: 100%;
  margin-left: calc(v-bind(pad) * -1px);
}
</style>
