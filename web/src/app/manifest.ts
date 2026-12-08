import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "QoriPay",
    short_name: "QoriPay",
    description: "Cobra en bolivianos y recibe tUSD8 en QDay Aevum.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#16133B",
    theme_color: "#16133B",
    lang: "es-BO",
    categories: ["finance", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Cobrar", url: "/checkout", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Convertir", url: "/ramp", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Agentes", url: "/agents", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
