<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRoute } from 'vue-router'
import DisciplineIntro from '../components/DisciplineIntro.vue'
import { availableIntros, DEFAULT_INTRO } from '../intro/disciplines'

const route = useRoute()
const discipline = computed(() => String(route.params.discipline || DEFAULT_INTRO))
const debug = computed(() => route.query.debug !== undefined)
const at = computed(() => (route.query.at !== undefined ? Number(route.query.at) : undefined))
// The discipline switcher appears together with the timeline (press T in ?debug mode)
const showTimeline = ref(false)
const onKey = (event: KeyboardEvent) => {
  if (debug.value && event.key.toLowerCase() === 't') showTimeline.value = !showTimeline.value
}
window.addEventListener('keydown', onKey)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const athleteName = computed(() => (route.query.name ? String(route.query.name) : undefined))
</script>

<template>
  <!-- Keyed so switching discipline builds a fresh scene -->
  <DisciplineIntro :key="discipline" :discipline="discipline" :athlete-name="athleteName" :debug="debug" :at="at" />
  <nav v-if="debug && showTimeline" class="switcher">
    <RouterLink v-for="slug in availableIntros" :key="slug" :to="{ path: `/intro/${slug}`, query: route.query }">
      {{ slug }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.switcher {
  position: fixed;
  top: 12px;
  right: 12px;
  display: flex;
  gap: 8px;
  font: 12px/1 ui-monospace, monospace;
}

.switcher a {
  padding: 6px 10px;
  color: #fff;
  text-decoration: none;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 6px;
}

.switcher a.router-link-active {
  color: #000;
  background: var(--color-neon);
}
</style>
