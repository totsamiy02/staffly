export type AdminChallengePurpose = 'LOGIN' | 'RESET_PIN'

export type AdminEmailChallenge = {
  challengeId: string
  purpose: AdminChallengePurpose
  expiresAt: string
  retryAt: string
}
