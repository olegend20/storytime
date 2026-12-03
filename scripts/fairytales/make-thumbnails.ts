/**
 * Write the small copy of every fairy-tale plate (`cover.jpg` → `cover-480.jpg`), so the shelf
 * and the reader do not send phones full-size pictures. Re-run after adding or replacing a plate.
 *
 *   pnpm tsx scripts/fairytales/make-thumbnails.ts
 */
import path from 'node:path'
import sharp from 'sharp'
import { SMALL_WIDTH, TALES, smallSrc, taleIllustrations } from '../../lib/fairytales'

const PUBLIC = path.join(process.cwd(), 'public')

async function main() {
  for (const tale of TALES) {
    for (const art of taleIllustrations(tale.slug)) {
      await sharp(path.join(PUBLIC, art.src))
        .resize({ width: SMALL_WIDTH })
        .jpeg({ quality: 78, mozjpeg: true })
        .toFile(path.join(PUBLIC, smallSrc(art)))
      console.log(smallSrc(art))
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
