import type { MetadataRoute } from "next";

// R6.1: /guardia es una PWA instalable. start_url apunta a la pantalla de fichaje.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vigilancia",
    short_name: "Vigilancia",
    description: "Control de rondas y novedades para personal de vigilancia",
    id: "/guardia",
    start_url: "/guardia",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "es-AR",
    background_color: "#ffffff",
    theme_color: "#1e3a5f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
