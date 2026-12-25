import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Vyora", short_name: "Vyora", description: "Voice billing, stock and khata for neighbourhood shops", start_url: "/app", display: "standalone", background_color: "#ffffff", theme_color: "#a30f2d", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
