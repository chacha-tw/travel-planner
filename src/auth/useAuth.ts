import { computed, ref } from 'vue'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth'
import { auth } from '../firebase/app'

const user = ref<User | null>(null)
const ready = ref(false)
const email = computed(() => user.value?.email?.toLowerCase() ?? null)

onAuthStateChanged(auth, (u) => {
  user.value = u
  ready.value = true
})

export function useAuth() {
  async function signIn() {
    await signInWithPopup(auth, new GoogleAuthProvider())
  }
  async function signOut() {
    await fbSignOut(auth)
  }
  return { user, email, ready, signIn, signOut }
}
