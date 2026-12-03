import { illustration, smallSrc, srcSet, type Tale } from '@/lib/fairytales'

/**
 * A cloth-bound cover: gilt title, a pasted-in colour plate when the tale has a picture, and a
 * fleuron when it does not - so a tale still waiting for pictures looks finished, not broken.
 */
export function BookCover({ tale, priority = false }: { tale: Tale; priority?: boolean }) {
  const plate = illustration(tale.slug, 'cover') ?? illustration(tale.slug, 'scene-1')
  return (
    <div className="ft-cover" data-cloth={tale.cloth} data-plate={plate ? 'yes' : 'no'} aria-hidden="true">
      <span className="ft-cover-title">{tale.title}</span>
      {plate ? (
        <span className="ft-cover-plate">
          {/* eslint-disable-next-line @next/next/no-img-element -- static files, sized by CSS */}
          <img
            src={smallSrc(plate)}
            srcSet={srcSet(plate)}
            sizes="(max-width: 560px) 45vw, 170px"
            alt=""
            width={plate.width}
            height={plate.height}
            loading={priority ? 'eager' : 'lazy'}
          />
        </span>
      ) : (
        <span className="ft-cover-fleuron">❦</span>
      )}
      <span className="ft-cover-foot">Fairy Tales</span>
    </div>
  )
}
