import type { CSSProperties } from 'react'
import { isCustomLocationColor, locationColors, type LocationColor } from '../../shared/organization-display.ts'

const participantPlural = new Intl.PluralRules('ru-RU')

export function participantLabel(count: number) {
  const form = participantPlural.select(count)
  return form === 'one' ? 'участник' : form === 'few' ? 'участника' : 'участников'
}

export function pointCountWord(count: number) {
  const form = participantPlural.select(count)
  return form === 'one' ? 'точка' : form === 'few' ? 'точки' : 'точек'
}

// The same point keeps its accent in the roster, documents and requests.
function locationTone(id: string, color?: LocationColor | null) {
  if (color) return color
  let hash = 0
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  return locationColors[hash % locationColors.length]
}

export function locationAccent(id: string, color?: LocationColor | null) {
  const tone = locationTone(id, color)
  return {
    'data-tone': tone,
    style: isCustomLocationColor(tone) ? { '--point-custom-color': tone } as CSSProperties : undefined,
  }
}
