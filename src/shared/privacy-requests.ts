export const privacyRequestKinds = ['ACCESS', 'RECTIFY', 'RESTRICT', 'ERASE'] as const
export const privacyRequestStatuses = ['RECEIVED', 'IN_REVIEW', 'RESOLVED', 'DECLINED'] as const
export type PrivacyRequestKind = typeof privacyRequestKinds[number]
export type PrivacyRequestStatus = typeof privacyRequestStatuses[number]
export const privacyRequestLabels = {
  ACCESS: 'Запросить сведения об обработке',
  RECTIFY: 'Исправить данные',
  RESTRICT: 'Прекратить обработку или отозвать согласие',
  ERASE: 'Запросить удаление данных',
} satisfies Record<PrivacyRequestKind, string>
export const privacyStatusLabels = {
  RECEIVED: 'Принято',
  IN_REVIEW: 'На проверке',
  RESOLVED: 'Рассмотрено',
  DECLINED: 'Отказано',
} satisfies Record<PrivacyRequestStatus, string>
export type PrivacyRequestItem = {
  id: string
  kind: PrivacyRequestKind
  status: PrivacyRequestStatus
  comment: string | null
  result: string | null
  createdAt: string
  updatedAt: string
}
