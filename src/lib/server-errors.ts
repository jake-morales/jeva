import i18n from '@/i18n'
import { MAX_UPLOAD_LABEL } from '@/lib/uploads'

/**
 * The database functions, the Edge Function and Supabase Auth answer in English.
 * Known messages are matched here and shown in the reader's language; anything
 * else is shown as it arrived, which is more useful than a vague translation.
 */
const KNOWN = [
  [/^not signed in/i, 'notSignedIn'],
  [/^no jeva profile/i, 'noProfile'],
  [/^report not found/i, 'reportNotFound'],
  [/^only (partners|staff|admins) can/i, 'notAllowed'],
  [/^(cannot (submit|edit|start review)|only reports with changes requested|start the review before)/i, 'wrongStatus'],
  [/^fill in every section/i, 'needsText'],
  [/^attach a narrative/i, 'needsNarrative'],
  [/^attach a financial/i, 'needsFinancial'],
  [/^add a comment/i, 'needsComment'],
  [/valid email address|unable to validate email/i, 'invalidEmail'],
  [/^enter a full name/i, 'needsName'],
  [/^partners must belong/i, 'needsOrganization'],
  [/^organization not found/i, 'organizationNotFound'],
  [/already been registered|user already exists/i, 'emailTaken'],
  [/^password (must|should) be at least/i, 'passwordTooShort'],
  [/new password should be different/i, 'samePassword'],
  [/rate limit|for security purposes/i, 'rateLimited'],
  [/failed to fetch|networkerror|load failed|failed to send a request/i, 'network'],
  [/^the agent is not set up/i, 'agentNotSetUp'],
  [/resource already exists/i, 'fileExists'],
  [/exceeded the maximum allowed size|payload too large/i, 'fileTooLarge'],
] as const

export function serverErrorMessage(message: string | null | undefined) {
  if (!message) return i18n.t('common.unknownError')
  const known = KNOWN.find(([pattern]) => pattern.test(message))
  return known ? i18n.t(`serverError.${known[1]}`, { max: MAX_UPLOAD_LABEL }) : message
}
