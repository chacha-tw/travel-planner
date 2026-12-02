import type { Stop } from './types'

export function googleMapsUrl(stop: Pick<Stop, 'name' | 'lat' | 'lng'>): string {
  const query = stop.lat !== null && stop.lng !== null ? `${stop.lat},${stop.lng}` : stop.name
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
