import { NextResponse, type NextRequest } from "next/server";
import type { Account } from "@/db/schema";
import { cookieOptions, currentSession } from "@/lib/auth/session";
import { accountForUser, accountsForUser } from "@/lib/dashboard";
import { env, nexora } from "@/lib/env";
import { canLink, isFreshSignIn, LINK_COOKIE, LINK_MINUTES, startLink } from "@/lib/nexora/link";

export const dynamic = "force-dynamic";

/**
 * Step 1 of linking an account to a NEXORA organisation. The billing page sends the user through
 * GitHub sign-in with this route as the destination, so GitHub has just confirmed who they are
 * and refreshed which installations they can access. Then the user is sent to Console, where an
 * organisation admin confirms (see src/lib/nexora/link.ts).
 *
 * `account` is optional: the dashboard of an organisation with nothing linked cannot name one,
 * because only a GitHub sign-in shows which accounts the user has. Without it, the only account
 * they could link is used; with none or several, the dashboard lists what they have.
 */
export async function GET(request: NextRequest) {
  if (!nexora()) return new Response("Not found", { status: 404 });
  const login = request.nextUrl.searchParams.get("account") ?? "";
  const dashboard = () => NextResponse.redirect(new URL("/dashboard", env().APP_URL));
  const back = (result: string) =>
    NextResponse.redirect(new URL(`/dashboard/${encodeURIComponent(login)}/billing?link=${result}`, env().APP_URL));

  const session = await currentSession();
  if (!session || !isFreshSignIn(session.signedInAt)) {
    const next = `/api/nexora/link/continue${login ? `?account=${encodeURIComponent(login)}` : ""}`;
    return NextResponse.redirect(new URL(`/api/auth/login?next=${encodeURIComponent(next)}`, env().APP_URL));
  }

  let account: Account | null;
  if (login) {
    account = await accountForUser(session.user.id, login);
    if (!account) return dashboard();
    if (!canLink(session.user, account)) return back("forbidden");
    if (account.nexoraOrgId) return back("linked");
  } else {
    const linkable = (await accountsForUser(session.user.id)).filter(
      (a) => a.installationId !== null && !a.nexoraOrgId && canLink(session.user, a),
    );
    if (linkable.length !== 1) return dashboard();
    account = linkable[0]!;
  }

  const { nonce, consoleUrl } = await startLink(session.user, account);
  const response = NextResponse.redirect(consoleUrl);
  response.cookies.set(LINK_COOKIE, nonce, cookieOptions(LINK_MINUTES * 60));
  return response;
}
