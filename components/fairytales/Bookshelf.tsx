import Link from 'next/link'
import { TALES, taleMinutes } from '@/lib/fairytales'
import { BookCover } from './BookCover'
import { ShelfProgress } from './ShelfProgress'

/**
 * The fairy-tale shelf, laid out like an e-reader's library: covers in a grid, the cover is
 * the link, and a thin bar under it shows how far this device has read.
 */
export function Bookshelf() {
  return (
    <main id="main" className="st-main">
      <div className="ft-shelf-wrap">
        <div className="ft-shelf-head">
          <h1 className="st-h1 st-h1-page">Fairy tales</h1>
          <p className="st-lead">
            Eight old favourites, retold gently for bedtime. Free to read, as often as you like.
          </p>
        </div>
        <ul className="ft-shelf" aria-label="Fairy tale books">
          {TALES.map((tale, i) => (
            <li key={tale.slug}>
              <Link href={`/fairytales/${tale.slug}`} className="ft-book-link">
                <BookCover tale={tale} priority={i < 4} />
                <span className="ft-book-title">{tale.title}</span>
                <span className="ft-book-meta">{taleMinutes(tale)} min read aloud</span>
                <ShelfProgress slug={tale.slug} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
