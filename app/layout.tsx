import type { Metadata, Viewport } from "next";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

import { instrumentSans, instrumentSansExtended } from "@/app/fonts";
import { siteConfig } from "@/config/site";
import { themeConfig } from "@/config/visual";

import "./globals.css";

const themeBootstrapScript = `
  (() => {
    try {
      const savedTheme = window.localStorage.getItem(${JSON.stringify(themeConfig.storageKey)});
      const theme = savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : ${JSON.stringify(themeConfig.defaultTheme)};
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme;
    } catch {
      document.documentElement.dataset.theme = ${JSON.stringify(themeConfig.defaultTheme)};
      document.documentElement.style.colorScheme = ${JSON.stringify(themeConfig.defaultTheme)};
    }
  })();
`;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: siteConfig.tabTitle,
  description: siteConfig.description,
  metadataBase: new URL(siteConfig.url),
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
  },
  openGraph: {
    title: siteConfig.title,
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.title,
    type: "website",
    images: [
      {
        url: siteConfig.socialPreview.src,
        width: siteConfig.socialPreview.width,
        height: siteConfig.socialPreview.height,
        alt: siteConfig.socialPreview.alt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.title,
    description: siteConfig.description,
    images: [
      {
        url: siteConfig.socialPreview.src,
        alt: siteConfig.socialPreview.alt,
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${instrumentSansExtended.variable}`}
      data-theme={themeConfig.defaultTheme}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        {children}
        {process.env.VERCEL === "1" && (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
      </body>
    </html>
  );
}
