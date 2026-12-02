import { createRouter, createWebHashHistory } from 'vue-router'
import { h, watch } from 'vue'
import { useAuth } from './auth/useAuth'
import LoginView from './views/LoginView.vue'
import TripListView from './views/TripListView.vue'
import TripView from './views/TripView.vue'
import TripSettingsView from './views/TripSettingsView.vue'

// 之後的任務會以實際頁面取代
const Placeholder = { render: () => h('p', '建構中') }

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', component: LoginView },
    { path: '/', component: TripListView },
    { path: '/trip/:tripId', component: TripView },
    { path: '/trip/:tripId/settings', component: TripSettingsView },
    { path: '/trip/:tripId/day/:date', component: Placeholder },
  ],
})

router.beforeEach(async (to) => {
  const { user, ready } = useAuth()
  if (!ready.value) {
    await new Promise<void>((resolve) => {
      const stop = watch(ready, (r) => {
        if (r) {
          stop()
          resolve()
        }
      })
    })
  }
  if (!user.value && to.path !== '/login') return '/login'
  if (user.value && to.path === '/login') return '/'
})
