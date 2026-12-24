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

export const metadata: Metadata = {
  title: "Maatra: read the language you already speak",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${story.variable} ${controls.variable}`}>
      <body>{children}</body>
    </html>
  );
}
