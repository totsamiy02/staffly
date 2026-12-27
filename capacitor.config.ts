import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'ru.staffly.app',
  appName: 'Staffly',
  webDir: 'dist-android',
  android: { allowMixedContent: false, loggingBehavior: 'none' },
}
export default config
