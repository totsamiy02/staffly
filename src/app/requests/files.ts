import { documentMime } from '../file-preview/formats.ts'
import { MAX_REQUEST_FILE_BYTES, requestFormats } from '../../shared/request-files.ts'

export function requestFileMime(file: File) {
  if (!file.size || file.size > MAX_REQUEST_FILE_BYTES) throw new Error('Выберите непустой файл до 10 МБ.')
  const mime = documentMime(file.name) || file.type
  if (!requestFormats.has(mime)) throw new Error('Доступны PDF, JPEG, PNG и WebP.')
  return mime
}
