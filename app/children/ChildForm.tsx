'use client'

import { useState } from 'react'
import { ChildInput, MAX_AIDS_PER_CHILD, type ChildAidKey, type ReadingLevel } from '@/lib/schemas'
import { FIELD_MAX_LENGTH } from '@/lib/http/sanitize'
import { AID_OPTIONS } from '@/lib/children/aid-options'

/**
 * F3: the child form, used for both "add" and "edit".
 *
 * Client-side validation uses the same `ChildInput` schema the API route uses, so the two
 * cannot drift (F3 AC: "validation on client and server"). The server remains the
 * authority - this only saves the parent a round trip.
 */

export interface ChildDraft {
  first_name: string
  age: string
  likes: string[]
  notes: string
  reading_level: '' | ReadingLevel
  /** Issue #155: the things the child uses, ticked from the list. */
  aids: ChildAidKey[]
  aid_other: string
  /** "I agree to store this": needed while any aid is set. */
  aids_consent: boolean
}

export const EMPTY_DRAFT: ChildDraft = {
  first_name: '',
  age: '',
  likes: [],
  notes: '',
  reading_level: '',
  aids: [],
  aid_other: '',
  aids_consent: false,
}

export function draftFromChild(child: {
  first_name: string
  age: number
  likes: string[]
  notes: string | null
  reading_level: ReadingLevel | null
  aids?: string[]
  aid_other?: string | null
}): ChildDraft {
  const aids = (child.aids ?? []) as ChildAidKey[]
  return {
    first_name: child.first_name,
    age: String(child.age),
    likes: [...child.likes],
    notes: child.notes ?? '',
    reading_level: child.reading_level ?? '',
    aids: [...aids],
    aid_other: child.aid_other ?? '',
    // Stored aids were stored with the parent's agreement.
    aids_consent: aids.length > 0 || !!child.aid_other,
  }
}

export interface ChildPayload {
  /** `null` when left blank: the server chooses a name (issue #43). */
  first_name: string | null
  age: number
  likes: string[]
  notes: string | null
  reading_level: ReadingLevel | null
  /** Issue #155: sent only while the feature is switched on. */
  aids?: ChildAidKey[]
  aid_other?: string | null
  aids_consent?: boolean
}

const MAX_LIKES = 10

/** Issue #155: the parent-facing wording, kept here so the tests read the same text. */
export const AIDS_HEADING = (name: string) => `Things ${name || 'your child'} uses`
export const AIDS_HELP = (name: string) =>
  `We use this so stories fit ${name || 'your child'}. It is mentioned lightly and is never the point of the story.`
export const AIDS_CONSENT =
  'I agree to StoryTime storing this. We keep only what you tick, never a diagnosis, and you can remove it at any time.'

const inputClass =
  'w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-base dark:border-white/20 dark:bg-white/5'

export default function ChildForm({
  draft,
  setDraft,
  onSubmit,
  onCancel,
  submitLabel,
  busy,
  serverError,
  aidsEnabled = false,
}: {
  draft: ChildDraft
  setDraft: (next: ChildDraft) => void
  onSubmit: (payload: ChildPayload) => void
  onCancel?: () => void
  submitLabel: string
  busy: boolean
  serverError: string | null
  /** Issue #155: the switch, read on the server and passed down. Off hides the section. */
  aidsEnabled?: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const [likeDraft, setLikeDraft] = useState('')

  function addLike() {
    const tag = likeDraft.trim()
    if (tag === '') return
    if (draft.likes.length >= MAX_LIKES) {
      setError(`Up to ${MAX_LIKES} likes per child.`)
      return
    }
    if (draft.likes.some((l) => l.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      setLikeDraft('')
      return
    }
    setDraft({ ...draft, likes: [...draft.likes, tag.slice(0, FIELD_MAX_LENGTH.like)] })
    setLikeDraft('')
    setError(null)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const candidate = {
      first_name: draft.first_name.trim() === '' ? null : draft.first_name,
      age: draft.age.trim() === '' ? Number.NaN : Number(draft.age),
      likes: draft.likes,
      notes: draft.notes.trim() === '' ? null : draft.notes,
      reading_level: draft.reading_level === '' ? null : draft.reading_level,
      ...(aidsEnabled
        ? { aids: draft.aids, aid_other: draft.aid_other.trim() === '' ? null : draft.aid_other.trim() }
        : {}),
    }
    if (!Number.isFinite(candidate.age)) {
      setError('Age must be between 1 and 17.')
      return
    }
    const parsed = ChildInput.safeParse(candidate)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the details.')
      return
    }
    const anyAid = aidsEnabled && (parsed.data.aids.length > 0 || !!parsed.data.aid_other)
    if (anyAid && !draft.aids_consent) {
      setError('Please tick the box to agree before we save the things your child uses.')
      return
    }
    setError(null)
    const { aids, aid_other, ...rest } = parsed.data
    onSubmit(aidsEnabled ? { ...rest, aids, aid_other, aids_consent: anyAid ? draft.aids_consent : false } : rest)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="sm:flex-1">
          <label htmlFor="first_name" className="block text-sm font-medium">
            First name <span className="font-normal opacity-55">(optional)</span>
          </label>
          <input
            id="first_name"
            name="first_name"
            value={draft.first_name}
            maxLength={FIELD_MAX_LENGTH.first_name}
            onChange={(e) => setDraft({ ...draft, first_name: e.target.value })}
            className={`mt-1.5 ${inputClass}`}
            autoComplete="off"
          />
          <p className="mt-1 mb-0 text-xs opacity-55">
            First name only — never a surname. Leave it blank and we&apos;ll choose a name for
            the stories.
          </p>
        </div>
        <div className="sm:w-28">
          <label htmlFor="age" className="block text-sm font-medium">
            Age
          </label>
          <input
            id="age"
            name="age"
            type="number"
            inputMode="numeric"
            min={1}
            max={17}
            value={draft.age}
            onChange={(e) => setDraft({ ...draft, age: e.target.value })}
            className={`mt-1.5 ${inputClass}`}
            required
          />
        </div>
      </div>

      <div>
        <label htmlFor="like" className="block text-sm font-medium">
          Likes <span className="font-normal opacity-55">({draft.likes.length}/{MAX_LIKES})</span>
        </label>
        {draft.likes.length > 0 ? (
          <ul className="mt-2 mb-2 flex list-none flex-wrap gap-2 p-0">
            {draft.likes.map((like) => (
              <li
                key={like}
                className="flex items-center gap-1.5 rounded-full border border-black/15 px-2.5 py-1 text-sm dark:border-white/20"
              >
                {like}
                <button
                  type="button"
                  aria-label={`Remove ${like}`}
                  onClick={() =>
                    setDraft({ ...draft, likes: draft.likes.filter((l) => l !== like) })
                  }
                  className="opacity-55 hover:opacity-100"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-1.5 flex gap-2">
          <input
            id="like"
            value={likeDraft}
            maxLength={FIELD_MAX_LENGTH.like}
            placeholder="football"
            onChange={(e) => setLikeDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault()
                addLike()
              }
            }}
            className={inputClass}
            autoComplete="off"
          />
          <button
            type="button"
            onClick={addLike}
            disabled={draft.likes.length >= MAX_LIKES}
            className="shrink-0 rounded-lg border border-black/15 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-white/20"
          >
            Add
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="notes" className="block text-sm font-medium">
          Notes <span className="font-normal opacity-55">(optional)</span>
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          value={draft.notes}
          maxLength={FIELD_MAX_LENGTH.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          className={`mt-1.5 ${inputClass}`}
          placeholder="Loves goalkeeping; a bit wary of the dark."
        />
        <p className="mt-1 mb-0 text-xs opacity-55">
          {draft.notes.length}/{FIELD_MAX_LENGTH.notes}
        </p>
      </div>

      <div>
        <label htmlFor="reading_level" className="block text-sm font-medium">
          Reading level <span className="font-normal opacity-55">(optional)</span>
        </label>
        <select
          id="reading_level"
          name="reading_level"
          value={draft.reading_level}
          onChange={(e) =>
            setDraft({ ...draft, reading_level: e.target.value as ChildDraft['reading_level'] })
          }
          className={`mt-1.5 ${inputClass}`}
        >
          <option value="">Match their age</option>
          <option value="younger">Younger than their age</option>
          <option value="typical">Typical for their age</option>
          <option value="older">Older than their age</option>
        </select>
      </div>

      {aidsEnabled ? (
        <fieldset className="m-0 border-0 p-0" data-testid="aids-section">
          <legend className="block text-sm font-medium">
            {AIDS_HEADING(draft.first_name.trim())}{' '}
            <span className="font-normal opacity-55">(optional)</span>
          </legend>
          <p className="mt-1 mb-2 text-xs opacity-65">{AIDS_HELP(draft.first_name.trim())}</p>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {AID_OPTIONS.map((option) => {
              const key = option.key as ChildAidKey
              const checked = draft.aids.includes(key)
              const full = !checked && draft.aids.length >= MAX_AIDS_PER_CHILD
              return (
                <label key={key} className={`flex items-center gap-2 text-sm ${full ? 'opacity-45' : ''}`}>
                  <input
                    type="checkbox"
                    name="aids"
                    value={key}
                    checked={checked}
                    disabled={full}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        aids: e.target.checked ? [...draft.aids, key] : draft.aids.filter((a) => a !== key),
                      })
                    }
                  />
                  {option.label}
                </label>
              )
            })}
          </div>
          <label htmlFor="aid_other" className="mt-3 block text-sm">
            Something else <span className="opacity-55">(optional)</span>
          </label>
          <input
            id="aid_other"
            name="aid_other"
            value={draft.aid_other}
            maxLength={FIELD_MAX_LENGTH.aid_other}
            placeholder="weighted blanket"
            onChange={(e) => setDraft({ ...draft, aid_other: e.target.value })}
            className={`mt-1.5 ${inputClass}`}
            autoComplete="off"
          />
          {draft.aids.length > 0 || draft.aid_other.trim() !== '' ? (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="aids_consent"
                checked={draft.aids_consent}
                onChange={(e) => setDraft({ ...draft, aids_consent: e.target.checked })}
                className="mt-1"
              />
              <span>{AIDS_CONSENT}</span>
            </label>
          ) : null}
        </fieldset>
      ) : null}

      {error ?? serverError ? (
        <p role="alert" className="m-0 text-sm text-red-700 dark:text-red-400">
          {error ?? serverError}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60 dark:bg-paper dark:text-ink"
        >
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  )
}
