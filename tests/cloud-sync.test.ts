import { describe, expect, it } from 'vitest'
import { shouldAdoptRemote, shouldPushLocal } from '@/lib/cloud-sync'

describe('cloud sync reconciliation helpers', () => {
  it('adopts remote only when remote timestamp is strictly newer (or local is uninitialized)', () => {
    expect(shouldAdoptRemote(0, 1000)).toBe(true)
    expect(shouldAdoptRemote(1000, 2000)).toBe(true)
    expect(shouldAdoptRemote(2000, 2000)).toBe(false)
    expect(shouldAdoptRemote(3000, 2000)).toBe(false)
    expect(shouldAdoptRemote(0, 0)).toBe(false)
  })

  it('pushes local only when remote is missing or local is strictly newer', () => {
    expect(shouldPushLocal(0, null)).toBe(true)
    expect(shouldPushLocal(1000, null)).toBe(true)
    expect(shouldPushLocal(2000, 1000)).toBe(true)
    // Equal timestamps must NOT trigger redundant Firestore writes on reload/syncNow.
    expect(shouldPushLocal(2000, 2000)).toBe(false)
    expect(shouldPushLocal(0, 0)).toBe(false)
    expect(shouldPushLocal(1000, 2000)).toBe(false)
  })
})
