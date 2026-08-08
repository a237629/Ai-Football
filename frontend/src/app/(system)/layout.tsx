import type { ReactNode } from "react";
import { AppLayout } from "@/layouts/AppLayout";

export default function SystemLayout({ children }: { children: ReactNode }) {
  return <AppLayout>{children}</AppLayout>;
}
