<script setup lang="ts">
import markUrl from '../brand/tw-mark.png'
import { SEASON } from '../config/season'

/*
 * The back of every TrackWrapped card: in the pack, in flight and in the deck before it flips. Sized
 * by its own width (container units), so the one flying out of the pack and the one waiting in the
 * deck look the same at any size.
 */
</script>

<template>
  <span class="card-back" aria-hidden="true">
    <span class="inner">
      <img :src="markUrl" alt="" class="mark" />
      <span class="word">TrackWrapped</span>
      <span class="year">{{ SEASON }}</span>
    </span>
  </span>
</template>

<style scoped>
.card-back {
  container-type: inline-size;
  position: absolute;
  inset: 0;
  display: block;
  overflow: hidden;
  border-radius: 14px;
  border: 2px solid var(--color-neon);
  background:
    repeating-linear-gradient(45deg, rgba(125, 255, 30, 0.07) 0 2px, transparent 2px 14px),
    radial-gradient(circle at 50% 45%, #1d3a0b, #050805 72%);
  box-shadow: 0 0 34px rgba(125, 255, 30, 0.28);
}

.inner {
  position: absolute;
  inset: 3.5cqw;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 3cqw;
  border: 1px solid rgba(125, 255, 30, 0.45);
  border-radius: 10px;
}

.mark {
  width: 44cqw;
  filter: drop-shadow(0 0 5cqw rgba(125, 255, 30, 0.55));
}

.word {
  font: 800 6.4cqw/1 'Instrument Sans', 'Archivo', sans-serif;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #fff;
}

.year {
  font: 900 4.6cqw/1 'Archivo', sans-serif;
  letter-spacing: 0.42em;
  color: var(--color-neon);
}
</style>
