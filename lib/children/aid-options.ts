import childAids from '@/config/child-aids.json'

/**
 * Issue #155: the tick boxes on the child's profile, in config order. Labels only, and no
 * server code, so the browser can load it.
 */
export const AID_OPTIONS: readonly { key: string; label: string }[] = (
  childAids as { aids: { key: string; label: string }[] }
).aids.map(({ key, label }) => ({ key, label }))

export const AID_LABEL: Readonly<Record<string, string>> = Object.fromEntries(
  AID_OPTIONS.map((o) => [o.key, o.label]),
)
