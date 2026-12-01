import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";

export const metadata: Metadata = {
  title: "Tímavörður | Stimpilklukka, vaktaplan og laun eftir kjarasamningi",
  description: "Starfsfólk klukkar inn, sér vaktirnar sínar og launin í beinni. Þú færð vikuyfirlit, veikindi og launauppgjör reiknað eftir kjarasamningi SA og Eflingar, tilbúið fyrir bókarann.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="is" data-theme="dark">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
