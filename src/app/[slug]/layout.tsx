import type { Metadata, Viewport } from "next";

// Company pages share one manifest per workplace (home-screen install) and the
// Apple touch icon; the pages themselves stay client components.

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return {
    manifest: `/api/${slug}/manifest`,
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Tímavörður", statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = {
  themeColor: "#6c63ff",
  width: "device-width",
  initialScale: 1,
};

export default function CompanyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
