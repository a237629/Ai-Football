import type { MetadataRoute } from "next";
import { BrandConfig } from "@/config/brand";
export default function manifest(): MetadataRoute.Manifest { return { name: BrandConfig.name, short_name: BrandConfig.name, description: BrandConfig.subtitle, start_url: "/", display: "standalone", background_color: "#050b14", theme_color: "#050b14", icons: [{ src: BrandConfig.mark, sizes: "any", type: "image/svg+xml" }] }; }
