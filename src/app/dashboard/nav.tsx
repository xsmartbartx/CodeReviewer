"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const OWNER = "/dashboard/owner";

/** The dashboard's own pages. An account's page and its reviews belong to "Accounts". */
export function DashboardNav({ owner, className = "" }: { owner: boolean; className?: string }) {
  const pathname = usePathname();
  const onOwner = pathname === OWNER || pathname.startsWith(`${OWNER}/`);
  const items = [
    { href: "/dashboard", label: "Accounts", current: !onOwner },
    ...(owner ? [{ href: OWNER, label: "All accounts", current: onOwner }] : []),
    { href: "/docs", label: "Docs", current: false },
  ];
  return (
    <nav aria-label="Dashboard" className={`items-center gap-1 ${className}`}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          className={`focus-visible:outline-brand-600 shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 ${
            item.current
              ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
              : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
