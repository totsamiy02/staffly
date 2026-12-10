import { useQuery } from '@tanstack/react-query'
import type { LegalOperator } from '../../shared/legal.ts'

export const legalLinks = [
  { label: 'Политика обработки данных', href: '/privacy-policy' },
  { label: 'Согласие на обработку данных', href: '/personal-data-consent' },
  { label: 'Пользовательское соглашение', href: '/terms' },
  { label: 'Условия сервиса и возвраты', href: '/offer' },
]

export function useLegalOperator() {
  return useQuery<LegalOperator>({
    queryKey: ['legal-operator'],
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/public/legal-operator', { signal, credentials: 'omit' })
      if (!response.ok) throw new Error('Не удалось загрузить реквизиты.')
      return response.json()
    },
  })
}
