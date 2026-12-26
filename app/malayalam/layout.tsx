import type { ReactNode } from "react";
import { Anek_Malayalam, Noto_Serif_Malayalam } from "next/font/google";

const story = Noto_Serif_Malayalam({
  weight: "400",
  subsets: ["latin", "malayalam"],
  variable: "--story",
});

const controls = Anek_Malayalam({
  weight: "variable",
  subsets: ["latin", "malayalam"],
  variable: "--controls",
});

export default function MalayalamLayout({ children }: { children: ReactNode }) {
  return <div className={`${story.variable} ${controls.variable}`}>{children}</div>;
}
