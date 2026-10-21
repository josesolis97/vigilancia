import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vigilancia",
  description: "Control de rondas y novedades para personal de vigilancia",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-AR">
      <body>{children}</body>
    </html>
  );
}
