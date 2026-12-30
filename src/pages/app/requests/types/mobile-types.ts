import type { RequestType } from '../../../../app/requests/types.ts'

const captions: Record<string, string> = {
  DAY_OFF: 'Один свободный день',
  SICK: 'Болезнь или личные обстоятельства без согласования',
  ABSENCE: 'Освобождение на несколько дней',
  SHIFT_PROPOSAL: 'Дополнительная смена после одобрения',
  SHIFT_CHANGE: 'Изменить время назначенной смены',
  STAFFING: 'Открытая смена для сотрудников других точек',
  VACATION: 'Выбрать период отдыха',
  OTHER: 'Обращение в свободной форме',
}
const order = Object.keys(captions)
function rank(type: RequestType) {
  const index = order.indexOf(type.systemCode ?? '')
  return index < 0 ? order.length : index
}
export function mobileOrder(a: RequestType, b: RequestType) {
  return rank(a) - rank(b)
}
export function mobileCaption(type: RequestType) {
  return captions[type.systemCode ?? ''] ?? type.description ?? 'Обращение сотрудника'
}
export function mobileIcon(type: RequestType) {
  if (['VACATION', 'DAY_OFF', 'SICK', 'ABSENCE'].includes(type.systemCode ?? '')) return 'CALENDAR'
  if (['SHIFT_PROPOSAL', 'SHIFT_CHANGE', 'STAFFING'].includes(type.systemCode ?? '')) return 'SWAP'
  return 'DOCUMENT'
}
