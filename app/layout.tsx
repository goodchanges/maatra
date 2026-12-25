import type { Metadata } from "next";
import { Anek_Kannada, Tiro_Kannada } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const story = Tiro_Kannada({
  weight: "400",
  subsets: ["latin", "kannada"],
  variable: "--story",
});

const controls = Anek_Kannada({
  weight: "variable",
  subsets: ["latin", "kannada"],
  variable: "--controls",
});

const title = "Maatra: read the language you already speak";
const description = "A book reader for people who speak Kannada but can't read it. Kannada letters take over from English ones, one at a time.";
const image = {
  url: "/preview.png",
  alt: "A yellow railway station board with a name in Kannada and an empty strip below it.",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://maatra-wheat.vercel.app"),
  title,
  description,
  openGraph: {
    type: "website",
    url: "/",
    title,
    description,
    images: [{ ...image, width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [image],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${story.variable} ${controls.variable}`}>
      <body>{children}</body>
    </html>
  );
}
