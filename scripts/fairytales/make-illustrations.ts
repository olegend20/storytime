/**
 * Make the missing fairy-tale pictures with fal.ai (GPT Image 2.5 Sunburst), in the manner of
 * an antique colour plate.
 *
 *   FAL_KEY=... pnpm tsx scripts/fairytales/make-illustrations.ts          # dry run: plan + cost
 *   FAL_KEY=... pnpm tsx scripts/fairytales/make-illustrations.ts --yes    # spend and write
 *   ... --only the-ugly-duckling                                           # one tale
 *
 * A tale that already has any antique plate is skipped: one book, one illustrator. Within a
 * tale, scene-1 is drawn from text and the cover and other scenes are drawn with it as the
 * reference, so the characters look the same on every page. Never runs in CI or the app.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { TALES, type Illustration, type Slot } from '../../lib/fairytales'

const MODEL = 'openai/gpt-image-2.5/sunburst'
/** fal's listed price for one 1024×1536 high-quality image (fetched 2026-12-03); edits add input tokens. */
const EST_USD_PER_IMAGE = 0.05
const SIZE = { width: 1024, height: 1536 }
const ROOT = process.cwd()
const MANIFEST = path.join(ROOT, 'lib/fairytales/illustrations.json')

const STYLE =
  'A colour plate from an antique children’s fairy-tale book printed around 1905: fine pen-and-ink ' +
  'linework with soft hand-applied watercolour washes, a muted earthy palette of sage, ochre, rust ' +
  'and faded blue, warm cream paper showing gentle age and faint foxing, a quiet storybook ' +
  'composition. Gentle and cosy, never frightening, suitable for children aged three to eight. ' +
  'No text, no lettering, no captions, no signature, no frame or border, no modern elements.'

type Manifest = Record<string, Partial<Record<Slot, Illustration>>>

async function fal(endpoint: string, input: Record<string, unknown>): Promise<{ url: string; width: number | null; height: number | null }> {
  const res = await fetch(`https://fal.run/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, image_size: SIZE, quality: 'high', output_format: 'jpeg', output_compression: 85, num_images: 1 }),
  })
  if (!res.ok) throw new Error(`${endpoint} ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const body = (await res.json()) as { images?: { url: string; width: number | null; height: number | null }[] }
  const image = body.images?.[0]
  if (!image) throw new Error(`${endpoint}: no image in response`)
  return image
}

async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download ${res.status}`)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, Buffer.from(await res.arrayBuffer()))
}

async function main() {
  const spend = process.argv.includes('--yes')
  const onlyIdx = process.argv.indexOf('--only')
  const only = onlyIdx > 0 ? process.argv[onlyIdx + 1] : undefined
  // A key kept in a file (FAL_KEY_FILE) stays out of shell history and process listings.
  if (!process.env.FAL_KEY && process.env.FAL_KEY_FILE) {
    process.env.FAL_KEY = (await readFile(process.env.FAL_KEY_FILE, 'utf8')).trim()
  }
  if (!process.env.FAL_KEY) throw new Error('FAL_KEY (or FAL_KEY_FILE) is not set')

  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8')) as Manifest
  const plan = TALES.filter((t) => (!only || t.slug === only))
    .filter((t) => !Object.values(manifest[t.slug] ?? {}).some((i) => i?.kind === 'antique'))
    .map((t) => ({ tale: t, slots: (['scene-1', 'scene-2', 'scene-3', 'cover'] as const).filter((s) => !manifest[t.slug]?.[s]) }))
    .filter((p) => p.slots.length > 0)

  const count = plan.reduce((n, p) => n + p.slots.length, 0)
  for (const p of plan) console.log(`${p.tale.slug}: ${p.slots.join(', ')}`)
  console.log(`${count} images, about $${(count * EST_USD_PER_IMAGE).toFixed(2)} with ${MODEL}`)
  if (!spend) return console.log('Dry run. Re-run with --yes to make them.')

  for (const { tale, slots } of plan) {
    const entry = (manifest[tale.slug] ??= {})
    // The reference that keeps one book's characters consistent: scene-1, made first.
    let reference = entry['scene-1'] ? `data:image/jpeg;base64,${(await readFile(path.join(ROOT, 'public', entry['scene-1'].src))).toString('base64')}` : null
    for (const slot of slots) {
      const subject =
        slot === 'cover'
          ? `The frontispiece of "${tale.title}": the most beloved, characteristic moment of the tale, with its main characters, in a calm, inviting composition.`
          : tale.scenes[slot]
      const prompt = `${STYLE}\n\nThe fairy tale "${tale.title}". Scene: ${subject}`
      const image = reference
        ? await fal(`${MODEL}/edit`, {
            prompt: `${prompt}\n\nKeep exactly the same illustration style, palette, paper and character designs as the reference plate from the same book.`,
            image_urls: [reference],
          })
        : await fal(`${MODEL}/text-to-image`, { prompt })
      const src = `/fairytales/${tale.slug}/${slot}.jpg`
      await download(image.url, path.join(ROOT, 'public', src))
      entry[slot] = {
        src,
        // GPT Image responses on fal leave width/height null; the requested size is what comes back.
        width: image.width ?? SIZE.width,
        height: image.height ?? SIZE.height,
        credit: 'Pictures made for StoryTime in the manner of an antique storybook.',
        kind: 'generated',
      }
      if (slot === 'scene-1') reference = image.url
      // Re-read before writing: one process per tale may be running at once (--only).
      const latest = JSON.parse(await readFile(MANIFEST, 'utf8')) as Manifest
      latest[tale.slug] = { ...latest[tale.slug], [slot]: entry[slot] }
      await writeFile(MANIFEST, JSON.stringify(latest, null, 2) + '\n')
      console.log(`made ${src}`)
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
