import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const router = createRouter({
  history: createWebHistory('/'),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      // Preview of the discipline intros, e.g. /intro/100m?debug
      path: '/intro/:discipline?',
      name: 'intro-preview',
      component: () => import('../views/IntroPreviewView.vue'),
    },
    {
      // Interactive wrap MVP, e.g. /wrap/100m
      path: '/wrap/:discipline?',
      name: 'wrap',
      component: () => import('../views/WrapView.vue'),
    },
  ],
})

export default router
