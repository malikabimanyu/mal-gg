import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

const geist = Geist({ subsets: ["latin"], variable: "--font-mo-geist", display: "swap" });

export const metadata: Metadata = {
  title: "Motion — mal.gg",
  description: "Interaction and motion design work by Mal.",
  alternates: { canonical: "/motion" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

/**
 * Motion is a self-contained sub-app: tokens live in the "Motion" section of globals.css
 * under the `mo-` prefix and its base styles are scoped to `.mo-root`.
 */
export default function MotionLayout({ children }: { children: React.ReactNode }) {
  return <div className={`mo-root ${geist.variable}`}>{children}</div>;
}
