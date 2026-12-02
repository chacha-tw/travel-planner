/// <reference types="node" />
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

type Trip = { name: string; startDate: string; endDate: string; ownerEmail: string; memberEmails: string[] }
type PhotoMeta = { driveFileId: string; uploadedBy: string }
type Gas = {
  parseTripDoc(doc: unknown): Trip
  parsePhotoDoc(doc: unknown): PhotoMeta
  callerEmail(payload: unknown): string
  checkId(id: unknown): void
  checkMember(trip: Trip, email: string): void
  checkDate(trip: Trip, date: unknown): void
  checkCanDelete(trip: Trip, photo: PhotoMeta, email: string): void
  dayFolderPath(tripName: string, tripId: string, date: string): string[]
  checkFileInFolder(parentIds: string[], dayFolderId: string): void
  checkCanTrashFile(trip: Trip, fileUploader: string, email: string): void
  isTripFolderName(name: string, tripId: string): boolean
  checkJpeg(bytes: number[]): void
  publicError(err: unknown): string
  checkSize(base64: string): void
}

const ctx: Record<string, unknown> = {}
vm.runInNewContext(readFileSync('gas/validate.gs', 'utf8'), ctx)
const gas = ctx as unknown as Gas

const s = (v: string) => ({ stringValue: v })
const tripFields = {
  name: s('京都'), startDate: s('2027-05-10'), endDate: s('2027-05-14'), ownerEmail: s('owner@x.com'),
  timeZone: s('Asia/Tokyo'),
  memberEmails: { arrayValue: { values: [s('owner@x.com'), s('Mem@X.com')] } },
}
const tripDoc = { name: 'projects/travel-planner-d5997/databases/(default)/documents/trips/t1', fields: tripFields }
const trip: Trip = gas.parseTripDoc(tripDoc)

describe('parseTripDoc', () => {
  it('reads the Firestore REST format', () => {
    expect({ ...trip, memberEmails: [...trip.memberEmails] }).toEqual({
      name: '京都', startDate: '2027-05-10', endDate: '2027-05-14', ownerEmail: 'owner@x.com',
      memberEmails: ['owner@x.com', 'mem@x.com'],
    })
  })
  it('throws when a field is missing', () => {
    const rest: Record<string, unknown> = { ...tripFields }
    delete rest.startDate
    expect(() => gas.parseTripDoc({ fields: rest })).toThrow()
  })
  it('throws on an empty or non-document response', () => {
    expect(() => gas.parseTripDoc({})).toThrow()
    expect(() => gas.parseTripDoc(null)).toThrow()
  })
  it('treats an empty member array as no members', () => {
    const t = gas.parseTripDoc({ fields: { ...tripFields, memberEmails: { arrayValue: {} } } })
    expect(t.memberEmails.length).toBe(0)
  })
})

describe('parsePhotoDoc', () => {
  it('reads driveFileId and uploadedBy', () => {
    const p = gas.parsePhotoDoc({ fields: { driveFileId: s('d1'), uploadedBy: s('Up@x.com'), stopId: { nullValue: null } } })
    expect({ ...p }).toEqual({ driveFileId: 'd1', uploadedBy: 'up@x.com' })
  })
  it('throws when driveFileId is missing', () => {
    expect(() => gas.parsePhotoDoc({ fields: { uploadedBy: s('a@x.com') } })).toThrow()
  })
})

describe('callerEmail', () => {
  it('lowercases a verified email', () => {
    expect(gas.callerEmail({ email: 'A@X.com', email_verified: true })).toBe('a@x.com')
  })
  it('rejects an unverified email', () => {
    expect(() => gas.callerEmail({ email: 'a@x.com', email_verified: false })).toThrow()
    expect(() => gas.callerEmail({ email: 'a@x.com', email_verified: 'true' })).toThrow()
  })
  it('rejects a missing email', () => {
    expect(() => gas.callerEmail({ email_verified: true })).toThrow()
  })
})

describe('checkId', () => {
  it('accepts a Firestore auto id', () => { expect(() => gas.checkId('aB3_x-9ZqLmN0pQrStUv')).not.toThrow() })
  it('rejects path tricks and empty values', () => {
    for (const bad of ['', 't1/days/2027-05-10', '..', 't1?x=1', 't1#a', 'a b', 5, null]) {
      expect(() => gas.checkId(bad)).toThrow('bad request')
    }
  })
})

describe('checkMember', () => {
  it('passes a member regardless of case', () => { expect(() => gas.checkMember(trip, 'mem@x.com')).not.toThrow() })
  it('rejects a non-member', () => { expect(() => gas.checkMember(trip, 'evil@x.com')).toThrow('forbidden') })
})

describe('checkDate', () => {
  it('accepts the first and last day', () => {
    expect(() => gas.checkDate(trip, '2027-05-10')).not.toThrow()
    expect(() => gas.checkDate(trip, '2027-05-14')).not.toThrow()
  })
  it('rejects a bad format', () => { expect(() => gas.checkDate(trip, '2027-5-1')).toThrow('bad date') })
  it('rejects dates outside the trip', () => {
    expect(() => gas.checkDate(trip, '2027-05-09')).toThrow('bad date')
    expect(() => gas.checkDate(trip, '2027-05-15')).toThrow('bad date')
  })
  it('rejects path traversal', () => { expect(() => gas.checkDate(trip, '../x')).toThrow('bad date') })
  it('rejects impossible dates and non-strings', () => {
    const long = { ...trip, startDate: '2027-02-01', endDate: '2027-03-31' }
    expect(() => gas.checkDate(long, '2027-02-30')).toThrow('bad date')
    expect(() => gas.checkDate(trip, 20270510)).toThrow('bad date')
  })
})

describe('checkCanDelete', () => {
  const photo = { driveFileId: 'd1', uploadedBy: 'mem@x.com' }
  it('uploader may delete', () => { expect(() => gas.checkCanDelete(trip, photo, 'mem@x.com')).not.toThrow() })
  it('owner may delete', () => { expect(() => gas.checkCanDelete(trip, photo, 'owner@x.com')).not.toThrow() })
  it('another member may not', () => {
    const t = { ...trip, memberEmails: [...trip.memberEmails, 'other@x.com'] }
    expect(() => gas.checkCanDelete(t, photo, 'other@x.com')).toThrow('forbidden')
  })
})

describe('dayFolderPath', () => {
  it('builds 旅行手帳/{name}_{id}/{date}', () => {
    expect([...gas.dayFolderPath('京都', 't1', '2027-05-12')]).toEqual(['旅行手帳', '京都_t1', '2027-05-12'])
  })
})

describe('checkFileInFolder', () => {
  it('passes when the day folder is a parent', () => { expect(() => gas.checkFileInFolder(['f1', 'f2'], 'f2')).not.toThrow() })
  it('rejects a file elsewhere', () => { expect(() => gas.checkFileInFolder(['root'], 'f2')).toThrow('forbidden') })
  it('rejects a file with no parents', () => { expect(() => gas.checkFileInFolder([], 'f2')).toThrow('forbidden') })
})

describe('checkCanTrashFile', () => {
  it('the file uploader may trash it (case-insensitive)', () => {
    expect(() => gas.checkCanTrashFile(trip, 'Mem@x.com', 'mem@x.com')).not.toThrow()
  })
  it('the trip owner may trash it', () => { expect(() => gas.checkCanTrashFile(trip, 'mem@x.com', 'owner@x.com')).not.toThrow() })
  it('attack: photo doc claims caller uploaded it, but the file was uploaded by someone else', () => {
    const forgedDoc = { driveFileId: 'victimFile', uploadedBy: 'evil@x.com' }
    const t = { ...trip, memberEmails: [...trip.memberEmails, 'evil@x.com'] }
    expect(() => gas.checkCanDelete(t, forgedDoc, 'evil@x.com')).not.toThrow()
    expect(() => gas.checkCanTrashFile(t, 'mem@x.com', 'evil@x.com')).toThrow('forbidden')
  })
  it('a file with no recorded uploader is owner-only', () => {
    expect(() => gas.checkCanTrashFile(trip, '', 'mem@x.com')).toThrow('forbidden')
    expect(() => gas.checkCanTrashFile(trip, '', 'owner@x.com')).not.toThrow()
  })
})

describe('isTripFolderName', () => {
  it('matches {name}_{tripId}', () => { expect(gas.isTripFolderName('京都_abc', 'abc')).toBe(true) })
  it('still matches after the trip is renamed', () => { expect(gas.isTripFolderName('舊名字_abc', 'abc')).toBe(true) })
  it('names containing underscores still match by suffix', () => { expect(gas.isTripFolderName('a_b_abc', 'abc')).toBe(true) })
  it('does not match another trip id that merely ends the same', () => {
    expect(gas.isTripFolderName('x_abc', 'bc')).toBe(false)
    expect(gas.isTripFolderName('abc', 'abc')).toBe(false)
    expect(gas.isTripFolderName('x_abc_', 'abc')).toBe(false)
  })
})

describe('checkJpeg', () => {
  it('accepts JPEG magic bytes (unsigned or GAS signed bytes)', () => {
    expect(() => gas.checkJpeg([0xff, 0xd8, 0xff, 0xe0, 0])).not.toThrow()
    expect(() => gas.checkJpeg([-1, -40, -1, -32, 0])).not.toThrow()
  })
  it('rejects other content', () => {
    expect(() => gas.checkJpeg([0x89, 0x50, 0x4e, 0x47])).toThrow('not image')
    expect(() => gas.checkJpeg([0xff, 0xd8])).toThrow('not image')
    expect(() => gas.checkJpeg([])).toThrow('not image')
  })
})

describe('publicError', () => {
  it('passes known codes through', () => {
    for (const code of ['forbidden', 'bad date', 'bad request', 'not image', 'too large']) {
      expect(gas.publicError(new Error(code))).toBe(code)
    }
  })
  it('hides everything else', () => {
    expect(gas.publicError(new Error('Exception: Service error: Drive quota at /Users/x'))).toBe('server error')
    expect(gas.publicError('forbidden')).toBe('server error')
    expect(gas.publicError(null)).toBe('server error')
  })
})

describe('checkSize', () => {
  it('accepts up to 4,000,000 chars', () => { expect(() => gas.checkSize('a'.repeat(4000000))).not.toThrow() })
  it('rejects longer', () => { expect(() => gas.checkSize('a'.repeat(4000001))).toThrow('too large') })
})
