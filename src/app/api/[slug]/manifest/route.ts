import { NextRequest, NextResponse } from "next/server";
import { getCompanyBySlug } from "@/lib/auth";
import { fail, handle } from "@/lib/server/http";

// The web-app manifest for one workplace, so staff can put "Dillon" on the home
// screen and the installed app opens straight on that portal. Public: it carries
// only the company's name (shown on the portal before sign-in anyway).

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("manifest GET", { slug }, async () => {
    const company = await getCompanyBySlug(slug);
    if (!company) return fail("company_not_found", 404);
    const manifest = {
      id: `/${slug}`,
      name: `Tímavörður – ${company.name}`,
      short_name: company.name.length <= 12 ? company.name : "Tímavörður",
      description: "Stimpilklukka, vaktaplan og áminningar.",
      start_url: `/${slug}`,
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#0f1117",
      theme_color: "#6c63ff",
      lang: "is",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    };
    return NextResponse.json(manifest, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
  });
}
