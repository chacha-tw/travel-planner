import { expect, test } from 'vitest'
import { googleMapsUrl } from '../../src/domain/maps'

test('uses coordinates when present', () => {
  expect(googleMapsUrl({ name: '伏見稻荷', lat: 34.9671, lng: 135.7727 }))
    .toBe('https://www.google.com/maps/search/?api=1&query=34.9671%2C135.7727')
})
test('falls back to encoded name', () => {
  expect(googleMapsUrl({ name: '錦市場 & 午餐', lat: null, lng: null }))
    .toBe('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('錦市場 & 午餐'))
})
