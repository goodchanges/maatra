import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="kn">
      <body>{children}</body>
    </html>
  );
}
