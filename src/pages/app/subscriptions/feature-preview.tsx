import type { PlanNotice } from '../../../app/subscriptions/context.ts'

const examples = {
  reports: ['Экспорт Excel', 'Смены', 'Часы', 'Орлова', '12', '96 ч', 'Белов', '10', '80 ч'],
  timesheets: ['Табель', 'План', 'Факт', 'Орлова', '8 ч', '7 ч 45 м', 'Белов', '8 ч', '8 ч'],
  availability: ['Доступность', 'Пн', 'Вт', 'Орлова', '9–18', 'Выходной', 'Белов', '12–20', '9–18'],
  customRoles: ['Права роли', 'Редактор', 'Стажёр', 'График', 'Правка', 'Чтение', 'Заявки', 'Решение', 'Подача'],
  planning: ['Потребность', 'Нужно', 'В смене', 'Бариста', '3', '2', 'Кассиры', '2', '2'],
  discussion: ['Согласование', 'Смена', 'Ответ', 'Орлова', '9–18', 'Принято', 'Белов', '12–20', 'Ожидание'],
  vacationBalances: ['Отпуск', 'Взято', 'Остаток', 'Орлова', '14 дн.', '14 дн.', 'Белов', '7 дн.', '21 дн.'],
  limits: ['Лимиты', 'Команда', 'Бизнес', 'Участники', '25', '100', 'Точки', '3', '10'],
}

export default function FeaturePreview({ feature, discussion }: PlanNotice) {
  const cells = examples[discussion ? 'discussion' : feature ?? 'limits']
  return <div className="feature-preview" aria-hidden="true">
    <div>{cells.map((cell, index) => <span key={index}>{cell}</span>)}</div>
  </div>
}
