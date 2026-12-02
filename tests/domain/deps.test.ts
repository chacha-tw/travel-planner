/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// 兩份不同版本的 @firebase/app 會讓正式版出現
// "Component auth has not been registered yet"，整頁空白。
function firebaseAppVersions(lock: { packages: Record<string, { version?: string }> }): string[] {
  const versions = Object.entries(lock.packages)
    .filter(([path]) => path.endsWith('node_modules/@firebase/app'))
    .map(([, pkg]) => pkg.version ?? '')
  return [...new Set(versions)]
}

test('package-lock has a single @firebase/app version', () => {
  const lockPath = process.env.LOCKFILE ?? 'package-lock.json'
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  expect(firebaseAppVersions(lock)).toHaveLength(1)
})
