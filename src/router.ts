import { createRouter, createWebHashHistory } from 'vue-router'
import { watch } from 'vue'
import { useAuth } from './auth/useAuth'
import LoginView from './views/LoginView.vue'
import TripListView from './views/TripListView.vue'
import TripView from './views/TripView.vue'
import TripSettingsView from './views/TripSettingsView.vue'
import DayView from './views/DayView.vue'
import WeekView from './views/WeekView.vue'
import JournalView from './views/JournalView.vue'
import SearchView from './views/SearchView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', component: LoginView },
    { path: '/', component: TripListView },
    { path: '/search', component: SearchView },
    { path: '/trip/:tripId', component: TripView },
    { path: '/trip/:tripId/settings', component: TripSettingsView },
    { path: '/trip/:tripId/week', component: WeekView },
    { path: '/trip/:tripId/journal', component: JournalView },
    { path: '/trip/:tripId/day/:date', component: DayView },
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
