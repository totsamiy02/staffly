import { createContext, useContext } from 'react'
import type { LocationColor } from '../../shared/organization-profile.ts'
import { locationAccent } from './format.ts'

export const LocationColorsContext = createContext<ReadonlyMap<string, LocationColor | null | undefined> | null>(null)

export type LocationAccent = ReturnType<typeof locationAccent>

export function useLocationAccent() {
  const colors = useContext(LocationColorsContext)
  return (id: string) => locationAccent(id, colors?.get(id))
}
