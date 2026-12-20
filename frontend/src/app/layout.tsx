import type { Metadata } from "next";
import "./globals.css";
import { UserProvider } from "@/components/UserContext";

export const metadata: Metadata = {
  title: "PackGuard · Pilgrim Packaging QA",
  description:
    "Pack Artwork Checker & Tamper-Evident Version Tracker for Pilgrim",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-alabaster text-ink font-sans">
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
