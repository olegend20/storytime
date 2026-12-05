import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { clientIp, rateLimitHeaders, checkRateLimit, RATE_LIMITED_BODY } from '@/lib/http/ratelimit'
import { canonicalUrl } from '@/lib/http/canonical'

/**
 * Three jobs, in this order:
 *
 *  1. F11 - IP rate limit on every `/api/*` request (30/min, then 429). Doing it here
 *     rather than per route means a route added by another lane is covered the day it
 *     lands, and an unauthenticated flood is turned away before it touches the database.
 *  2. Refresh the Supabase session cookie so Server Components see a live session.
 *  3. F2 AC - "Unauthenticated users can only see the landing page and login."
 *     Protected pages redirect to /login; protected API routes get a 401 JSON body.
 *
 * Reads the NEXT_PUBLIC_ mirrors rather than `lib/env.ts`: this must not pull the
 * server secret schema into the edge bundle.
 */

/** Page prefixes that require a session. `/stories` is lane 4's reader (F11 VT). */
const PROTECTED_PAGES = ['/dashboard', '/children', '/settings', '/stories', '/new', '/library', '/fairytales', '/admin', '/plans']

/**
 * Mock mode (`UI_MOCK_API=1`, e2e only): lane 4's pages run against `/api/mock/*`, which has
 * no Supabase users. The form and the library open freely. A story URL needs the mock
 * backend's session cookie - the mock stand-in for being signed in - so a visitor with no
 * session is still redirected, exactly as the F11 VT requires. Real mode protects all three.
 */
const MOCK_OPEN_PAGES = ['/new', '/library', '/fairytales']
const MOCK_SESSION_PAGES = ['/stories']
/** `MOCK_SESSION_COOKIE` in lib/mock/store.ts, inlined to keep the mock store out of the proxy. */
const MOCK_SESSION_COOKIE = 'st_mock_sid'

/** API prefixes that require a session. `/api/health` and friends stay public. */
const PROTECTED_API = [
  '/api/children',
  '/api/family',
  '/api/account',
  '/api/stories',
  '/api/quota',
  '/api/topics',
  // The creator's series line (issue #163).
  '/api/series',
  // Issue #135. Not /api/stripe/webhook: Stripe has no session, it signs its requests.
  '/api/billing',
]

/** The public ways in (issue #92): rate-limited apart from the rest of the API. Covers /api/waitlist/confirm (#95). */
const PUBLIC_ENTRY_API = ['/api/auth/prepare', '/api/waitlist']

function isUnder(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // www.lastten.org -> lastten.org (issue #101): signing in only works on one origin.
  const canonical = canonicalUrl(request.url, request.headers.get('host'), process.env.SITE_URL)
  if (canonical) return NextResponse.redirect(canonical, 308)

  // A sign-in code that lands on the home page (Supabase falls back to `site_url` when the
  // requested redirect is not allow-listed) is forwarded to the callback that can use it,
  // instead of leaving the parent signed out on the landing page.
  if (pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const callback = request.nextUrl.clone()
    callback.pathname = '/auth/callback'
    return NextResponse.redirect(callback)
  }

  // ---------------------------------------------------------------- 1. rate limit
  // Lane 4's mock backend is exempt, and only when it is switched on (it 404s otherwise, so
  // this can never open a hole in production). The whole e2e suite reaches it from one IP,
  // and 30/min turned 66 of 118 e2e tests into 429s the day the limiter and the UI merged.
  const mockApi = process.env.UI_MOCK_API === '1' && isUnder(pathname, ['/api/mock'])
  if (pathname.startsWith('/api/') && !mockApi) {
    // Issue #92: signing in and joining the waitlist go through our API now, so they get a
    // bucket of their own - a parent's dashboard loading must never use up the requests a
    // sign-in needs, nor the other way round. Supabase still limits emails per address.
    const bucket = isUnder(pathname, PUBLIC_ENTRY_API) ? 'entry:' : ''
    const verdict = checkRateLimit(bucket + clientIp(request.headers))
    if (!verdict.allowed) {
      return NextResponse.json(RATE_LIMITED_BODY, {
        status: 429,
        headers: rateLimitHeaders(verdict),
      })
    }
  }

  let response = NextResponse.next({ request })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    // Misconfigured deployment. Fail closed on anything that needs a session rather than
    // letting a request through unauthenticated.
    if (isUnder(pathname, PROTECTED_API)) {
      return NextResponse.json(
        { code: 'server_error', message: 'The server is not configured correctly.', field: null },
        { status: 500 },
      )
    }
    return response
  }

  // ---------------------------------------------------------------- 2. refresh session
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options)
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // ---------------------------------------------------------------- 3. route guards
  if (!user) {
    if (isUnder(pathname, PROTECTED_API)) {
      return NextResponse.json(
        { code: 'unauthorized', message: 'Please sign in.', field: null },
        { status: 401, headers: response.headers },
      )
    }
    const mockUi =
      process.env.UI_MOCK_API === '1' &&
      (isUnder(pathname, MOCK_OPEN_PAGES) ||
        (isUnder(pathname, MOCK_SESSION_PAGES) && request.cookies.has(MOCK_SESSION_COOKIE)))
    if (isUnder(pathname, PROTECTED_PAGES) && !mockUi) {
      const login = request.nextUrl.clone()
      login.pathname = '/login'
      login.search = ''
      // Where to land after signing in. Relative path only - never an absolute URL.
      login.searchParams.set('next', `${pathname}${request.nextUrl.search}`)
      return NextResponse.redirect(login)
    }
    return response
  }

  // Signed in: the login page has nothing to offer.
  if (pathname === '/login') {
    const dashboard = request.nextUrl.clone()
    dashboard.pathname = '/dashboard'
    dashboard.search = ''
    return NextResponse.redirect(dashboard)
  }

  return response
}

export const config = {
  /**
   * Everything except Next's own assets and static files. The negative lookahead keeps
   * the session refresh off image and font requests, which would otherwise triple the
   * auth traffic for one page view.
   */
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
