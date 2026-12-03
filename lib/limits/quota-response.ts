import { QuotaResponse } from '@/lib/schemas/api'
import { billingEnabled } from '@/lib/billing/config'
import { creditsApplyTo } from './credits'
import { balanceWithFreeMonthly } from './free-monthly'
import { generationAvailable } from './guard'
import { quotaStatus } from './quota'

/**
 * The quota a parent is shown ("2 of 3 stories left today"), as `GET /api/quota` returns it.
 *
 * One function, so the API route and the pages that render the creator on the server
 * (issue #17) cannot disagree. Reads only: quota is consumed by `consumeQuota()` after a
 * successful story insert, never here.
 */
export async function quotaResponseFor(family: { id: string; timezone: string }): Promise<QuotaResponse> {
  const [quota, availability] = await Promise.all([
    quotaStatus({ familyId: family.id, timezone: family.timezone }),
    generationAvailable(),
  ])
  // Issue #128: only when balances are switched on, and not for the owner's family.
  // Issue #152: this month's free stories are granted first, for a family with no plan.
  const balance = creditsApplyTo(quota) ? await balanceWithFreeMonthly({ familyId: family.id, timezone: quota.timezone }) : null
  return QuotaResponse.parse({
    used: quota.used,
    limit: quota.limit,
    ...(quota.unlimited ? { unlimited: true } : {}),
    resets_at: quota.resetsAt,
    generation_enabled: availability.enabled,
    ...(balance === null ? {} : { credits: { balance } }),
    ...(balance !== null && billingEnabled() ? { plans_available: true as const } : {}),
  })
}
