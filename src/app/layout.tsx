import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";

import { APP_URL } from "@/shared/supabase/entorno";
import { ThemeProvider } from "@/shared/ui/theme-provider";
import { Toaster } from "@/shared/ui/sonner";
import { TooltipProvider } from "@/shared/ui/tooltip";

import "./globals.css";

const DESCRIPCION =
  "Control de rondas, fichajes y novedades para personal de vigilancia";

// favicon.ico, icon.svg, apple-icon.png y opengraph-image.png (src/app) los publica Next por
// convencion de archivos; no usar `icons` aca porque pisa a icon.svg.
export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { default: "Vigilancia", template: "%s | Vigilancia" },
  description: DESCRIPCION,
  appleWebApp: {
    capable: true,
    title: "Vigilancia",
    statusBarStyle: "default",
  },
  // Vista previa al compartir el link (WhatsApp, Telegram, redes).
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: "Vigilancia",
    title: "Vigilancia",
    description: DESCRIPCION,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vigilancia",
    description: DESCRIPCION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e3a5f" },
    { media: "(prefers-color-scheme: dark)", color: "#0a111e" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-AR"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
