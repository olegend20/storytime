import { describe, expect, it } from 'vitest'
import { allFixtureStories, LIBRARY_FIXTURE_COUNT } from '@/lib/mock/store'
import { MOCK_CHILDREN } from '@/lib/mock/children'
import { mockSeries } from '@/lib/mock/series'
import { possessive, SeriesResponse, seriesFor, seriesLine, type SeriesSummary } from '@/lib/newstory/series'
import { childKey } from '@/lib/bible/keys'

/**
 * UX spike 3: the creator's series line follows the EXACT set of children, the same key
 * generation uses (`childKey`), so it never promises a series the story will not join.
 */

const MILO = 'c1111111-1111-4111-8111-111111111111'
const JUNO = 'c2222222-2222-4222-8222-222222222222'
const THEO = 'c3333333-3333-4333-8333-333333333333'

const all: SeriesSummary[] = [
  { child_ids: [MILO, JUNO].sort(), story_count: 2, last: { id: 's2', title: 'The Shark Submarine' } },
  { child_ids: [THEO], story_count: 0, last: null },
]

describe('seriesFor', () => {
  it('VT-SL1: matches the exact set, in any order', () => {
    expect(seriesFor(all, [JUNO, MILO])?.story_count).toBe(2)
    expect(seriesFor(all, [MILO, JUNO])?.story_count).toBe(2)
    // The match agrees with the key generation files the story under.
    expect(childKey([JUNO, MILO])).toBe(childKey([MILO, JUNO]))
  })

  it('VT-SL1: a subset or superset is a different series', () => {
    expect(seriesFor(all, [MILO])).toBeNull()
    expect(seriesFor(all, [MILO, JUNO, THEO])).toBeNull()
  })

  it('VT-SL1: a series with no stories left is still that series, and nobody selected is nothing', () => {
    expect(seriesFor(all, [THEO])).toEqual(all[1])
    expect(seriesFor(all, [])).toBeNull()
  })
})

describe('seriesLine', () => {
  it('VT-SL2: names the next story number and the last story', () => {
    expect(seriesLine(all[0]!, 'Milo & Juno')).toEqual({
      kind: 'continues',
      prefix: 'Story 3 in Milo & Juno’s adventures · last time: ',
      last: { id: 's2', title: 'The Shark Submarine' },
    })
  })

  it('VT-SL2: a series whose stories were all deleted carries on, never "starts"', () => {
    expect(seriesLine(all[1]!, 'Theo')).toEqual({
      kind: 'resumes',
      text: 'Tonight carries on Theo’s series. The characters and jokes carry on each night.',
    })
  })

  it('VT-SL2: says a new group starts its own series', () => {
    expect(seriesLine(null, 'Maya')).toEqual({
      kind: 'starts',
      text: 'Tonight starts Maya’s series. The characters and jokes carry on each night.',
    })
  })

  it('says nothing without names', () => {
    expect(seriesLine(null, '')).toBeNull()
  })

  it('VT-SL3: stays calm: no counts of nights, no streaks', () => {
    const text = [seriesLine(all[0]!, 'Milo & Juno'), seriesLine(null, 'Maya')]
      .map((l) => (l?.kind === 'continues' ? l.prefix : l?.text))
      .join(' ')
    expect(text).not.toMatch(/streak|badge|in a row|don.t break|keep it up/i)
  })

  it('possessive of a name ending in s', () => {
    expect(possessive('Max & James')).toBe('Max & James’')
  })
})

describe('mock series', () => {
  it('groups the fixture library by children, newest story last-time', () => {
    const series = SeriesResponse.parse({
      series: mockSeries(allFixtureStories().slice(0, LIBRARY_FIXTURE_COUNT)),
    }).series
    const miloJuno = seriesFor(series, [MILO, JUNO])
    expect(miloJuno?.story_count).toBe(2)
    expect(miloJuno?.last?.title).toBe('Milo, Juno and the Shark Submarine')
    expect(seriesFor(series, [THEO])?.story_count).toBe(1)
    expect(seriesFor(series, MOCK_CHILDREN.map((c) => c.id))).toBeNull()
  })
})

describe('listSeriesSummaries', () => {
  it('VT-SL4: counts readable stories per series and picks the newest', async () => {
    const { listSeriesSummaries } = await import('@/lib/stories/series')
    const rows = {
      series: [
        { id: 'A', child_ids: [JUNO, MILO] },
        { id: 'B', child_ids: [THEO] },
      ],
      // Newest first, as the query orders them.
      stories: [
        { id: 's2', series_id: 'A', title: 'Second', created_at: '2026-09-22' },
        { id: 's1', series_id: 'A', title: 'First', created_at: '2026-09-20' },
      ],
    }
    const eqs: string[] = []
    const chain = (data: unknown) => {
      const q = {
        select: () => q,
        eq: (col: string, val: string) => (eqs.push(`${col}=${val}`), q),
        in: () => q,
        order: () => q,
        then: (r: (v: unknown) => void) => r({ data, error: null }),
      }
      return q
    }
    const db = { from: (t: 'series' | 'stories') => chain(rows[t]) }
    const out = await listSeriesSummaries(db as never, 'fam-1')
    // Both reads are filtered to the family, not left to RLS alone.
    expect(eqs).toEqual(['family_id=fam-1', 'family_id=fam-1'])
    expect(out).toEqual([
      { child_ids: [MILO, JUNO].sort(), story_count: 2, last: { id: 's2', title: 'Second' } },
      { child_ids: [THEO], story_count: 0, last: null },
    ])
  })
})
