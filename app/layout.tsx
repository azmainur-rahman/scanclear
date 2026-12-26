import type { Metadata, Viewport } from "next";
import { Public_Sans } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { Shell } from "@/components/shell";

const font = Public_Sans({ variable: "--font-public", subsets: ["latin"] });
export const metadata: Metadata = {
  title: { default: "ScanClear: payer-ready MRI prior authorization", template: "%s | ScanClear" },
  description: "Know what the payer will ask for before you press submit. A demo prior authorization copilot for MRI orders, using synthetic data only.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9f8" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={font.variable}><body><StoreProvider><Shell>{children}</Shell></StoreProvider></body></html>;
}
