import { z } from 'zod'
import type { LegalOperator } from '../../shared/legal.ts'

const value = (name: string) => process.env[name]?.trim() || null
function address(name: string) {
  const parsed = z.email().safeParse(value(name))
  return parsed.success ? parsed.data : null
}

export function legalOperator(): LegalOperator {
  return {
    name: value('LEGAL_OPERATOR_NAME'),
    inn: value('LEGAL_OPERATOR_INN'),
    registrationNumber: value('LEGAL_OPERATOR_REGISTRATION_NUMBER'),
    address: value('LEGAL_OPERATOR_ADDRESS'),
    privacyEmail: address('LEGAL_PRIVACY_EMAIL'),
    supportEmail: address('LEGAL_SUPPORT_EMAIL'),
  }
}
