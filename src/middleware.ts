import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

/** Creator-only sections covered by this milestone. */
const CREATOR_PREFIXES = ['/dashboard', '/courses'];

function isCreatorPath(pathname: string) {
  return CREATOR_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  try {
    const { response, supabase, user } = await updateSession(request);

    console.log('[mw] path:', pathname, '| isCreatorPath:', isCreatorPath(pathname));
    console.log('[mw] user:', user?.id ?? 'NONE');

    if (!isCreatorPath(pathname)) return response;

    if (!user) {
      console.log('[mw] -> redirect /login (no user)');
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.searchParams.set('redirectTo', pathname);
      return NextResponse.redirect(url);
    }

    const { data: profile, error } = await supabase
      .from('profiles').select('role').eq('id', user.id).single();

    console.log('[mw] profile:', profile, '| error:', error?.message ?? 'none');

    if (error || !profile) {
      console.log('[mw] -> fail-open (let through, layout will gate)');
      return response;
    }
    if (profile.role !== 'creator') {
      console.log('[mw] -> redirect / (role:', profile.role, ')');
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }

    console.log('[mw] -> allow');
    return response;
  } catch (e) {
    console.error('[mw] THREW:', e);
    return NextResponse.next({ request });
  }
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets. The handler itself
     * decides whether the path is creator-scoped.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
