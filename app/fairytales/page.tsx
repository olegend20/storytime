import { Bookshelf } from '@/components/fairytales/Bookshelf'
import { bookFonts } from './fonts'
import './fairytales.css'

export const metadata = { title: 'Fairy tales · StoryTime' }

export default function Page() {
  return (
    <div className={bookFonts}>
      <Bookshelf />
    </div>
  )
}
