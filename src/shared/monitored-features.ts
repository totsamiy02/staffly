export const monitoredFeatureLabels = {
  schedule: 'Расписание и смены',
  planning: 'Планирование графика',
  availability: 'Доступность и подбор замен',
  timesheets: 'Табели',
  'work-time': 'Учёт рабочего времени',
  requests: 'Заявки и задачи',
  vacations: 'Отпуска и остатки',
  employees: 'Кадровые карточки и действия',
  departures: 'Выход из организации и передача работы',
  documents: 'Документы',
  reports: 'Отчёты',
  events: 'События',
  attention: 'Очередь внимания',
  subscription: 'Изменение подписки',
} as const

export type MonitoredFeature = keyof typeof monitoredFeatureLabels
