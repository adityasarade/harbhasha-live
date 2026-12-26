import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import "./globals.css";

const title = "HarBhasha Live: hear the match in your language";
const description = "Commentate in any of 23 languages. Viewers hear it in 11 and read it in 23, in step with the picture.";

export const metadata: Metadata = {
  metadataBase: new URL("https://harbhasha-live.vercel.app"),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "HarBhasha Live", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = { themeColor: "#ffc21a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
