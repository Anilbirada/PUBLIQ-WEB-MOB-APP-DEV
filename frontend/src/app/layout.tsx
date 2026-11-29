import type { Metadata, Viewport } from "next";
import "./globals.css";
import { TableSessionProvider } from "../context/TableSessionContext";
import { CartProvider } from "../context/CartContext";
import { AuthProvider } from "../context/AuthContext";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { PwaRegistrar } from "../components/PwaRegistrar";
import { NetworkStatusBanner } from "../components/NetworkStatusBanner";

export const viewport: Viewport = {
  themeColor: "#0B111E",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: "PUBLIQ Bar & Restaurant — The Art of Gastronomy & Mixology",
  description: "Experience culinary alchemy, bespoke mixology, and sophisticated nightlife dining at PUBLIQ Bar & Restaurant. Reserve your table or explore our menu.",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/logo-badge.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PUBLIQ",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-800 font-sans antialiased selection:bg-blue-600/20 selection:text-blue-900">
        <PwaRegistrar />
        <TableSessionProvider>
          <CartProvider>
            <AuthProvider>
              <Navbar />
              <main className="flex-1">
                {children}
              </main>
              <Footer />
              <NetworkStatusBanner />
            </AuthProvider>
          </CartProvider>
        </TableSessionProvider>
      </body>
    </html>
  );
}
