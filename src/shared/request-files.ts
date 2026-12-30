export const MAX_REQUEST_FILE_BYTES = 10 * 1024 * 1024
export const MAX_REQUEST_FILES = 5
export const requestFormats = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])
export const requestAccept = [...requestFormats.keys()].join(',')
