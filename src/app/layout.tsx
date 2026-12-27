import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";

const heading = Bricolage_Grotesque({ variable: "--font-heading", subsets: ["latin"] });
const bodyFont = Figtree({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Twiggy Genie: order food by chatting",
  description: "Tell Genie what you feel like eating. It respects your diet, allergies and budget, and orders only after you say yes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${bodyFont.variable} antialiased`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
