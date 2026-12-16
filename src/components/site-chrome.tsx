import Link from "next/link";
import { Logo } from "./logo";

// CodeReviewer's own links; the NEXORA footer under it carries the copyright and theme switch.
export function SiteFooter() {
  return (
    // A named region, not a <footer>: the NEXORA footer after it is the page's one contentinfo.
    <section aria-label="About CodeReviewer" className="border-t border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-sm sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-zinc-600 dark:text-zinc-400">
            AI pull request reviews for GitHub, powered by Claude. Not affiliated with GitHub or Anthropic.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Product</h3>
          <ul className="mt-3 space-y-2 text-zinc-600 dark:text-zinc-400">
            <li>
              <Link href="/#features" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Features
              </Link>
            </li>
            <li>
              <Link href="/pricing" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Pricing
              </Link>
            </li>
            <li>
              <Link href="/docs" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Documentation
              </Link>
            </li>
            <li>
              <Link href="/docs#self-hosting" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Self-hosting
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold">Company</h3>
          <ul className="mt-3 space-y-2 text-zinc-600 dark:text-zinc-400">
            <li>
              <Link href="/docs#security" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Security
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/terms" className="hover:text-zinc-900 dark:hover:text-zinc-100">
                Terms
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
