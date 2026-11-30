import 'server-only'
import { NextResponse } from 'next/server'
import type { ActionResult } from '@/app/admin/actions'

// A GET route for an admin list that already has a Server Action (it does the login check and the
// search: ?q=text plus the list's own params). A plain GET so the search box can abort a request
// that newer typing has overtaken (src/app/admin/use-admin-list.ts). Answers { ok, data } like the action.
export function actionRoute<T>(run: (params: URLSearchParams) => Promise<ActionResult<T>>) {
  return async function GET(request: Request) {
    const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
    try {
      const res = await run(new URL(request.url).searchParams)
      return NextResponse.json(res, { status: res.ok ? 200 : (res.status ?? 400), headers })
    } catch (e) {
      console.error('Admin list failed:', e)
      return NextResponse.json({ ok: false, error: 'Could not load the list. Please try again.' }, { status: 500, headers })
    }
  }
}

export const num = (p: URLSearchParams, name: string, fallback = 0) => Number(p.get(name)) || fallback
export const q = (p: URLSearchParams) => (p.get('q') ?? '').slice(0, 60)
