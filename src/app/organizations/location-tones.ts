import { createContext, useContext } from 'react'
import type { LocationColor } from '../../shared/organization-profile.ts'
import { locationTone } from './format.ts'

export const LocationColorsContext = createContext<ReadonlyMap<string, LocationColor | null | undefined> | null>(null)

export function useLocationTone() {
  const colors = useContext(LocationColorsContext)
  return (id: string) => locationTone(id, colors?.get(id))
}
