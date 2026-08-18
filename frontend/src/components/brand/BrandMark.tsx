import Image from "next/image";
import { BrandConfig } from "@/config/brand";
export function BrandMark({ size = 40, className = "" }: { size?: number; className?: string }) { return <Image src={BrandConfig.mark} width={size} height={size} alt="KickLens" priority className={className} />; }
