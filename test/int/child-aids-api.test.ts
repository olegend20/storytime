import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ensureFamily } from '@/lib/family/service'
import { handleCreateChild, handleUpdateChild, type ChildRequestContext } from '@/lib/children/handlers'
import { cleanupUser, createTestUser, localDbAvailable, serviceClient, SKIP_REASON, type TestUser } from './support/lane1-db'

/**
 * Issue #155 VT-AID5 against the real database and RLS, with the switch on: consent is
 * required to add, is recorded, and is cleared when the last aid goes - even by a patch that
 * sends only one of the two fields (code review of #157).
 */

const dbUp = await localDbAvailable()
if (!dbUp) console.warn(`[aids int] skipped: ${SKIP_REASON}`)

type Child = { id: string; aids: string[]; aid_other: string | null; aids_consent_at: string | null }

describe.runIf(dbUp)('VT-AID5: aids and consent in the database', () => {
  let user: TestUser | null = null
  let ctx: ChildRequestContext

  beforeAll(async () => {
    vi.stubEnv('CHILD_AIDS_ENABLED', 'true')
    user = await createTestUser('child-aids-api')
    const family = await ensureFamily(user.client, user.userId)
    ctx = { db: user.client, familyId: family.id }
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await cleanupUser(user)
  })

  async function stored(id: string): Promise<Child> {
    const { data } = await serviceClient().from('children').select('id, aids, aid_other, aids_consent_at').eq('id', id).single()
    return data as Child
  }

  it('refuses aids without the agreement, with a field the form can point at', async () => {
    const res = await handleCreateChild(ctx, { first_name: 'Maya', age: 7, likes: [], aids: ['wheelchair'] })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { field?: string }).field).toBe('aids_consent')
  })

  it('stores them with the agreement, and clears it when a patch removes the last aid', async () => {
    const res = await handleCreateChild(ctx, { first_name: 'Maya', age: 7, likes: [], aids: ['wheelchair'], aids_consent: true })
    expect(res.status).toBe(201)
    const { child } = (await res.json()) as { child: Child }
    expect(await stored(child.id)).toMatchObject({ aids: ['wheelchair'], aid_other: null })
    expect((await stored(child.id)).aids_consent_at).not.toBeNull()

    const patched = await handleUpdateChild(ctx, child.id, { aids: [] })
    expect(patched.status).toBe(200)
    expect(await stored(child.id)).toMatchObject({ aids: [], aid_other: null, aids_consent_at: null })
  })

  it('the database itself refuses an unknown aid and aids with no agreement', async () => {
    const db = serviceClient()
    const { data: fam } = await db.from('children').select('family_id').limit(1).single()
    const bad = await db.from('children').insert({ family_id: fam!.family_id, first_name: 'Zed', age: 6, likes: [], aids: ['cerebral_palsy'], aids_consent_at: new Date().toISOString() })
    expect(bad.error).not.toBeNull()
    const noConsent = await db.from('children').insert({ family_id: fam!.family_id, first_name: 'Zed', age: 6, likes: [], aids: ['glasses'] })
    expect(noConsent.error?.message).toMatch(/children_aids_need_consent/)
  })
})
