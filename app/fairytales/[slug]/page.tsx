import { BRAND } from '@/lib/brand'
import { notFound } from 'next/navigation'
import { TaleReader } from '@/components/fairytales/TaleReader'
import { getTale, illustration, TALES, taleIllustrations, type Illustration, type SceneId } from '@/lib/fairytales'
import { bookFonts } from '../fonts'
import '../fairytales.css'

export const dynamicParams = false

export function generateStaticParams() {
  return TALES.map((t) => ({ slug: t.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const tale = getTale((await params).slug)
  return { title: tale ? `${tale.title} · ${BRAND.app}` : `Fairy tales · ${BRAND.app}` }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const tale = getTale((await params).slug)
  if (!tale) notFound()

  const plates: Partial<Record<SceneId, Illustration>> = {}
  for (const scene of ['scene-1', 'scene-2', 'scene-3'] as const) {
    const art = illustration(tale.slug, scene)
    if (art) plates[scene] = art
  }
  const credits = [...new Set(taleIllustrations(tale.slug).map((i) => i.credit))]

  return (
    <div className={bookFonts}>
      <TaleReader tale={tale} plates={plates} credits={credits} />
    </div>
  )
}
