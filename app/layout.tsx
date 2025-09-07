import "./globals.css";
import type { Metadata } from "next";
import Nav from "../components/Nav";

export const metadata: Metadata = {
  title: "KFO Next.js Starter",
  description: "Simple starter for KFO migration (mock data)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>
        <Nav />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
