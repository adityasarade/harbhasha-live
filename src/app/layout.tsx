import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "HarBhasha Live: hear the match in your language",
  description: "One person commentates. Viewers hear it in 11 Indian languages and read it in 23, in sync with the picture.",
};

export const viewport: Viewport = { themeColor: "#0c43ad" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
