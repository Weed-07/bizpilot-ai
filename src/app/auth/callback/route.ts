import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { sanitizeNextPath } from "@/lib/auth/redirect";

export const dynamic = "force-dynamic";

type EmailOtpType = "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "email";

function loginError(request: NextRequest) {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", "auth_callback");
  return NextResponse.redirect(url);
}

/**
 * Supabase Auth PKCE callback used for email verification and password recovery.
 * Local auth does not use this route.
 */
export async function GET(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return loginError(request);

  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const next = sanitizeNextPath(request.nextUrl.searchParams.get("next"), "/app");

  if (!code && !(tokenHash && type)) return loginError(request);

  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        },
      },
    });

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return loginError(request);
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as EmailOtpType,
      });
      if (error) return loginError(request);
    }

    return NextResponse.redirect(new URL(next, request.url));
  } catch {
    return loginError(request);
  }
}
