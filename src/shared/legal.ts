export const bundledLegalVersions = { data: 'account-consent-v2', terms: 'account-terms-v3' } as const
export const pendingRegistrationDays = 7

export type LegalOperator = {
  name: string | null
  inn: string | null
  registrationNumber: string | null
  address: string | null
  privacyEmail: string | null
  supportEmail: string | null
}

export const privacyServices = [
  { name: 'Яндекс ID', purpose: 'Вход по выбору пользователя', data: 'Идентификатор, email, имя и аватар', verification: 'Условия и регион требуют подтверждения' },
  { name: 'SMTP', purpose: 'Коды, рабочие и служебные письма', data: 'Адрес получателя и содержимое письма', verification: 'Провайдер, условия и регион зависят от окружения' },
  { name: 'S3-совместимое хранилище', purpose: 'Файлы и резервные копии', data: 'Файлы, ключи объектов, резервные копии при настройке', verification: 'Провайдер, условия и регион зависят от окружения' },
  { name: 'PostgreSQL', purpose: 'Учётные записи и рабочие данные', data: 'Профили, записи организаций, журналы', verification: 'Размещение и сроки требуют подтверждения' },
  { name: 'CDN / пограничный прокси', purpose: 'Обработка входящего трафика при настройке', data: 'Сетевые и HTTP-метаданные', verification: 'Маршрут, условия и регионы требуют подтверждения' },
  { name: 'Telegram Bot API', purpose: 'Операторская проверка доставки при настройке', data: 'Тестовое сообщение, код и адресат доставки', verification: 'Включение и условия требуют подтверждения' },
] as const
