import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Distressed Property Leads — Massachusetts",
  description: "Tax-lien and foreclosure deal-sourcing leads for Massachusetts",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
