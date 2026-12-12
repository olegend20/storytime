import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Check } from '@/components/Icons'
import { LandingFooter, LandingHeader } from '@/components/landing/Chrome'
import { Prose } from '@/components/reader/Prose'
import { BRAND } from '@/lib/brand'
import { postBySlug, postDate, type BlogBlock } from '@/lib/blog/posts'
import { COMING_SOON, HERO } from '@/lib/landing/copy'
import { waitlistEnabled } from '@/lib/waitlist/mode'
import '../../landing.css'
import '../blog.css'

/**
 * Rendered per request, not at build time: the closing button follows the waitlist switch
 * (WAITLIST_ENABLED) as the server has it now, the same way the homepage does.
 */
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = postBySlug((await params).slug)
  if (!post) return {}
  return {
    title: `${post.title} · ${BRAND.app}`,
    description: post.dek,
    // An absolute picture address, so a shared link shows the picture from the live site.
    // Read directly, not through serverEnv(): a bad unrelated variable must not turn this public page into a 500.
    metadataBase: new URL(process.env.SITE_URL || 'https://lastten.org'),
    openGraph: { title: post.title, description: post.dek, images: [post.image.src] },
  }
}

/**
 * One blog post (owner's request, 2026-12-07). Public, static, no client JavaScript: the words
 * are lib/blog/posts.ts. The action at the end is the same one as the rest of the public pages.
 */
export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = postBySlug((await params).slug)
  if (!post) notFound()
  const action = waitlistEnabled() ? { href: '/#join', label: COMING_SOON.joinButton } : { href: '/new', label: HERO.cta }

  return (
    <div className="lt">
      <LandingHeader sections={false} />
      <main id="main">
        <article className="bl-post" aria-labelledby="post-h">
          <p className="bl-kicker">
            <Link href="/blog">Blog</Link> · {postDate(post.date)} · {post.minutes} min read
          </p>
          <h1 id="post-h" className="bl-title">
            {post.title}
          </h1>
          <p className="bl-dek">{post.dek}</p>
          <p className="bl-by">{post.author}</p>

          <figure className="bl-hero">
            <Image src={post.image.src} alt={post.image.alt} width={post.image.width} height={post.image.height} preload sizes="(max-width: 760px) 100vw, 720px" />
            <figcaption>{post.image.caption}</figcaption>
          </figure>

          {post.blocks.map((block, i) => (
            <Block key={i} block={block} />
          ))}

          <div className="bl-cta">
            <Link href={action.href} className="st-primary lt-primary ln-moon-button">
              {action.label} <ArrowRight />
            </Link>
          </div>
          {post.note ? <p className="bl-note">{post.note}</p> : null}
        </article>
      </main>
      <LandingFooter missionHref="/#mission" />
    </div>
  )
}

function Block({ block }: { block: BlogBlock }) {
  switch (block.kind) {
    case 'p':
      return <p className="bl-p">{block.text}</p>
    case 'h2':
      return <h2 className="bl-h2">{block.text}</h2>
    case 'excerpt':
      return (
        <figure className="bl-excerpt">
          <figcaption>From the story · {block.from}</figcaption>
          <Prose text={block.text} />
        </figure>
      )
    case 'scenes':
      return (
        <ol className="bl-scenes">
          {block.items.map((s, n) => (
            <li key={s.idea}>
              <span className="ln-step-n" aria-hidden>
                {n + 1}
              </span>
              <div>
                <p className="bl-idea">On the sheet: {s.idea}</p>
                <p className="bl-scene">In the story: {s.scene}</p>
              </div>
            </li>
          ))}
        </ol>
      )
    case 'benefits':
      return (
        <ul className="bl-benefits">
          {block.items.map((b) => (
            <li key={b.title}>
              <Check width={18} height={18} />
              <div>
                <h3>{b.title}</h3>
                <p>{b.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )
  }
}
