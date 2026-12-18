import type { Metadata } from "next";
import { Instrument_Serif, Inter } from "next/font/google";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HideOnAdmin } from "@/components/HideOnAdmin";
import { ThemeProvider } from "@/components/ThemeProvider";
import { buildMenu } from "@/lib/article-queries";
import { getPublishedArticles, getSettings, getTaxonomy } from "@/lib/content-store";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    metadataBase: new URL("https://tourismbanff.com"),
    title: {
      default: `${settings.siteName} — Independent Canadian Rockies Travel Guides`,
      template: `%s | ${settings.siteName}`,
    },
    description: settings.metaDescription,
    alternates: {
      canonical: "/",
    },
  };
}

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var saved = localStorage.getItem('tb-theme');
    var theme = (saved === 'light' || saved === 'dark')
      ? saved
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {}
})();
`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [settings, taxonomy, published] = await Promise.all([
    getSettings(),
    getTaxonomy(),
    getPublishedArticles(),
  ]);
  const menu = buildMenu(taxonomy, published);
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${instrumentSerif.variable} ${inter.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col bg-canvas text-ink antialiased">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <ThemeProvider>
          <SiteHeader siteName={settings.siteName} tagline={settings.tagline} menu={menu} />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <HideOnAdmin>
            <SiteFooter siteName={settings.siteName} about={settings.footerAbout} />
          </HideOnAdmin>
        </ThemeProvider>
      </body>
    </html>
  );
}
