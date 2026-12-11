import type { Metadata } from "next";
import localFont from "next/font/local";
import "katex/dist/katex.min.css";
import "./globals.css";

const poppins = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/poppins/files/poppins-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/poppins/files/poppins-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/poppins/files/poppins-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/poppins/files/poppins-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://chatterbox-buildcore-tech.vercel.app"),
  title: "Chatterbox | Your campus life, all in one place",
  description:
    "Find your people, keep chats moving, share campus moments, and call your friends with Chatterbox.",
  openGraph: {
    title: "Chatterbox | Your campus life, all in one place",
    description: "Chats, campus moments, and calls — all in one place.",
    type: "website",
    url: "https://chatterbox-buildcore-tech.vercel.app",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-[#F8F7FF] text-[#201A4B]">{children}</body>
    </html>
  );
}
