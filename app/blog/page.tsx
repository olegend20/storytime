import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { LandingFooter, LandingHeader } from '@/components/landing/Chrome'
import { BRAND } from '@/lib/brand'
import { POSTS, postDate } from '@/lib/blog/posts'
import '../landing.css'
import './blog.css'

export const metadata: Metadata = {
  title: `Blog · ${BRAND.app}`,
  description: 'Notes from the parents behind The Last Ten: how families use bedtime stories that teach.',
}

/** The blog's list of posts, newest first. */
export default function BlogIndex() {
  const posts = [...POSTS].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div className="lt">
      <LandingHeader sections={false} />
      <main id="main" className="bl-index">
        <h1 className="bl-title">From the blog</h1>
        <p className="bl-dek">Notes from the parents behind {BRAND.wordmark}.</p>
        <ul className="bl-list">
          {posts.map((p) => (
            <li key={p.slug}>
              <Link href={`/blog/${p.slug}`} className="bl-card">
                <Image src={p.image.src} alt="" width={p.image.width} height={p.image.height} sizes="(max-width: 760px) 100vw, 360px" />
                <span className="bl-card-text">
                  <span className="bl-kicker">{postDate(p.date)} · {p.minutes} min read</span>
                  <span className="bl-card-title">{p.title}</span>
                  <span className="bl-card-dek">{p.dek}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <LandingFooter missionHref="/#mission" />
    </div>
  )
}
