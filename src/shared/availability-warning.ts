import type { AvailabilityWarning } from './availability.ts'

export function availabilityWarningFrom(error: unknown): AvailabilityWarning | null {
  const failure = error as { code?: string; errors?: Partial<AvailabilityWarning> } | null
  if (failure?.code !== 'AVAILABILITY_WARNING') return null
  const data = failure.errors
  if (!data?.availabilityConfirmation || !Array.isArray(data.availabilityConflicts)) return null
  return {
    availabilityConfirmation: data.availabilityConfirmation,
    availabilityConflicts: data.availabilityConflicts,
    canOverrideAvailability: data.canOverrideAvailability === true,
  }
}
