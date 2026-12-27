export const businessActions = {
  'shift-replacement': { label: 'Назначение замен по доступности', units: ['замена', 'замены', 'замен'] },
  'review-transfer': { label: 'Передача согласования заявок', units: ['передача', 'передачи', 'передач'] },
  'timesheet-close': { label: 'Фиксация табелей', units: ['закрытая версия', 'закрытые версии', 'закрытых версий'] },
} as const

export type BusinessAction = keyof typeof businessActions
export type BusinessActionMetric = { action: BusinessAction; total: number; startedAt: string }
