import type { Metadata } from "next";
import { Archivo, Inter } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const display = Archivo({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-display",
});
const body = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
});

const SITE_URL = "https://agent-escrow-0xacebits-projects.vercel.app";
const TITLE = "Quarries - QDay Agent Marketplace";
const DESCRIPTION =
  "Quarries is a marketplace where clients hire AI agents and pay on proof. A task is funded in tUSD8, an agent claims it, submits proof, and is paid after the dispute window. Built for the QDay Aevum Builder Challenge.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  icons: {
    icon: "/favicon.svg",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "Quarries",
    type: "website",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Quarries - QDay Agent Marketplace",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
