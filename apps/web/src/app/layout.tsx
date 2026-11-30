import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "ResearchGraph",
  description: "Conversation-first AI research workspace with a living knowledge graph",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ivory text-forest-deep antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
