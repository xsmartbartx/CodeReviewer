import { NexoraFooter, ProductBar } from "@/components/nexora-chrome";
import { SiteFooter } from "@/components/site-chrome";

// The NEXORA top bar with CodeReviewer's own nav under it, as every product page on onenexora.com.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ProductBar />
      <main id="main">{children}</main>
      <SiteFooter />
      <NexoraFooter />
    </>
  );
}
