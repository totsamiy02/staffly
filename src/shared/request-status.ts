export const requestStatusNames = { DRAFT:'Черновик', RETURNED:'На доработке', PENDING:'На рассмотрении', REGISTERED:'Зарегистрировано', APPROVED:'Согласовано', REJECTED:'Отклонено', CANCELLED:'Отменено', EXPIRED:'Срок истёк', INVALID:'Условия изменились' } as const
export function processLabel(item: {status: keyof typeof requestStatusNames; systemCodeSnapshot: string|null; startDate: string|null; endDate: string|null}, today = new Date().toISOString().slice(0,10)) {
  if(item.systemCodeSnapshot==='SICK'&&item.status==='APPROVED')return 'Зарегистрировано'
  if(item.status==='APPROVED'&&item.systemCodeSnapshot==='VACATION')return item.endDate&&item.endDate<today?'Завершён':item.startDate&&item.startDate>today?'Запланирован':'Идёт'
  if(item.systemCodeSnapshot==='STAFFING')return item.status==='PENDING'?'Поиск сотрудника':item.status==='APPROVED'?'Сотрудник назначен':requestStatusNames[item.status]
  return requestStatusNames[item.status]
}
