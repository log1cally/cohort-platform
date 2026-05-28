import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

// Creator-only sections.
const CREATOR_PREFIXES = ['/dashboard', '/courses'];

function hasPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function middleware(request: NextRequest) {
  try {
    const { response, supabase, user } = await updateSession(request);
    const { pathname } = request.nextUrl;

    if (!hasPrefix(pathname, CREATOR_PREFIXES)) return response;

    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.searchParams.set('redirectTo', pathname);
      return NextResponse.redirect(url);
    }

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    // Fail-open: if the role can't be read here, let the page's
    // requireCreator() be the authority instead of bouncing a valid creator.
    if (error || !profile) return response;

    if (profile.role !== 'creator') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }

    return response;
  } catch {
    return NextResponse.next({ request });
  }
}

export const config = {
  // Stripe onboarding enforcement lives in the cohort pages/actions, not here,
  // so /onboarding and public routes (/c, /learn) are intentionally not matched.
  matcher: ['/dashboard/:path*', '/courses/:path*'],
};
