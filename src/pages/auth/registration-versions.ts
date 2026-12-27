import { useQuery } from '@tanstack/react-query'

export type RegistrationVersions = { dataConsentVersion: string; termsVersion: string }

export function useRegistrationVersions(enabled = true) {
  return useQuery<RegistrationVersions>({
    queryKey: ['registration-documents'],
    enabled,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/public/registration-documents', { credentials: 'omit', signal })
      if (!response.ok) throw new Error('Не удалось загрузить версии документов.')
      return response.json()
    },
  })
}

