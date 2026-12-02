/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, type Firestore } from 'firebase/firestore'

/** 每個測試檔各自一個 projectId，彼此資料互不干擾。 */
export async function setupEnv(): Promise<RulesTestEnvironment> {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
  return initializeTestEnvironment({
    projectId: `demo-tp-${randomUUID().slice(0, 8)}`,
    firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') },
  })
}

/** email 為 null 代表未登入；否則 token 帶 email 與 email_verified: true。 */
export function dbAs(env: RulesTestEnvironment, email: string | null): Firestore {
  const ctx = email === null
    ? env.unauthenticatedContext()
    : env.authenticatedContext(email, { email, email_verified: true })
  return ctx.firestore() as unknown as Firestore
}

export async function seedAdmin(env: RulesTestEnvironment, email: string): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, 'admins', email), {})
  })
}
