import { BRAND } from '@/lib/brand'
import { Bookshelf } from '@/components/fairytales/Bookshelf'
import { bookFonts } from './fonts'
import './fairytales.css'

export const metadata = { title: `Fairy tales · ${BRAND.app}` }

export default function Page() {
  return (
    <div className={bookFonts}>
      <Bookshelf />
    </div>
  )
}
