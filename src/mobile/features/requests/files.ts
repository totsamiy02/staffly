import { perform } from '../../../platform/android'
import { requestFileMime } from '../../../app/requests/files'

export function attachment(org: string, path: string) {
  return (
    path.startsWith('/organizations/' + org + '/requests/') &&
    /\/attachments\/[a-f0-9-]{36}(?:\?|$)/.test(path)
  )
}

export async function uploadAttachment<T>(org: string, path: string, file: File): Promise<T> {
  if (!path.startsWith('/organizations/' + org + '/requests/') || !/\/attachments(?:\?|$)/.test(path))
    throw new Error('Недоступная операция.')
  const mime = requestFileMime(file)
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject(new Error('Не удалось прочитать файл.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
  return (await perform('team', {
    resource: path.slice(1),
    verb: 'PUT',
    body: { mime, name: encodeURIComponent(file.name), content },
  })) as T
}
