import { locationColors, type LocationColor } from '../../shared/organization-profile.ts'

const participantPlural = new Intl.PluralRules('ru-RU')

export function participantLabel(count: number) {
  const form = participantPlural.select(count)
  return form === 'one' ? 'участник' : form === 'few' ? 'участника' : 'участников'
}

// The same point keeps its accent in the roster, documents and requests.
export function locationTone(id: string, color?: LocationColor | null) {
  if (color) return color
  let hash = 0
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  return locationColors[hash % locationColors.length]
}
