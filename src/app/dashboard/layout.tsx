import Image from "next/image";
import { Logo } from "@/components/logo";
import { GlobalBar } from "@/components/nexora-chrome";
import { requireViewer } from "@/lib/dashboard";
import { isPlatformOwner } from "@/lib/owner";
import { DashboardNav } from "./nav";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const { user } = viewer;
  const owner = isPlatformOwner(viewer);
  return (
    // nexora-app: the NEXORA Console's colours for everything signed in (globals.css).
    <div className="nexora-app min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <GlobalBar />
      <header className="sticky top-12 z-40 border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Logo href="/dashboard" />
          <DashboardNav owner={owner} className="ml-2 hidden sm:flex" />
          <div className="ml-auto flex min-w-0 items-center gap-3">
            {user.avatarUrl && (
              <Image src={user.avatarUrl} alt="" width={28} height={28} className="rounded-full" unoptimized />
            )}
            <span className="hidden truncate text-sm font-medium md:inline">{user.login}</span>
            {viewer.kind === "nexora" && (
              <span className="hidden rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 md:inline dark:bg-zinc-800 dark:text-zinc-400">
                NEXORA
              </span>
            )}
            <form action="/api/auth/logout" method="post" className="shrink-0">
              <button className="focus-visible:outline-brand-600 rounded-lg border border-zinc-300 px-3 py-1.5 text-[13px] font-medium hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:hover:bg-zinc-800">
                Sign out
              </button>
            </form>
          </div>
        </div>
        <DashboardNav
          owner={owner}
          className="flex overflow-x-auto border-t border-zinc-200 px-3 py-2 sm:hidden dark:border-zinc-800"
        />
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
