import { BRAND } from '@/lib/brand'
import { LibraryPage } from '@/components/LibraryPage'

export const metadata = { title: `Story library · ${BRAND.app}` }

export default function Page() {
  return <LibraryPage />
}
