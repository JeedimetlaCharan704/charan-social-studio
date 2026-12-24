import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter } from "next/font/google";
import { ThemeProvider } from "./_components/ThemeProvider";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://charan-social-studio.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Charan Social Studio — Instagram Scheduler & Safe AI DM Automation",
    template: "%s · Charan Social Studio",
  },
  description:
    "Self-hosted cloud Instagram Creator Studio for Reels & Story scheduling, Reel-to-Story reposting, Grok AI comment-to-DM automation, Follow Gate verification, and account safety controls.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} font-sans min-h-screen bg-[#faf9f6] text-[#22221f] antialiased selection:bg-[#22221f] selection:text-[#faf9f6] dark:bg-[#09090b] dark:text-neutral-100 dark:selection:bg-neutral-100 dark:selection:text-neutral-950`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange={false}
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
