import Link from "next/link";
import { Showcase } from "./_home/Showcase";

// What the product does, in two lists: what the employer gets and what the staff get.
const FOR_EMPLOYERS = [
  { icon: "📊", title: "Laun eftir kjarasamningi", desc: "Dagvinna, 33%, 45%, 55% næturálag kráa og 90% stórhátíðarálag, aldurs- og starfsaldursþrep, yfirvinna eftir þínum reglum. Reiknað úr staðfestum taxtatöflum SA og Eflingar." },
  { icon: "🧾", title: "Uppgjör sem bókarinn fær tilbúið", desc: "Læstu launatímabilinu 25.–24. með óbreytanlegu afriti og sæktu Excel með tímum í hverjum álagsflokki, veikindum og skriftum, eða skrána sem dk Laun les beint inn í launakeyrsluna." },
  { icon: "📅", title: "Vaktaplan og vikuyfirlit", desc: "Stakar og fastar vaktir, vikuyfirlit sem leggur plan, raun og veikindi saman, og Viðveru-gluggi til að laga daginn á staðnum." },
  { icon: "💸", title: "Launakostnaður áður en vikan er unnin", desc: "Hvað planið kostar með orlofi, lífeyri og tryggingagjaldi, á dag og á starfsmann, og hvað vikan hefur kostað til þessa. Sláðu inn áætlaða veltu og sjáðu launahlutfallið." },
  { icon: "🤒", title: "Veikindi rétt reiknuð", desc: "Veikindadagur skráist á vaktina sem átti að vinna og er greiddur eins og hún, með sínu álagi. Veikindarétturinn telst eftir starfstíma (gr. 8.1) og kerfið lætur vita þegar hann er búinn." },
  { icon: "✏️", title: "Leiðréttingar með slóð", desc: "Starfsfólk sendir beiðni, vaktstjóri samþykkir eða lagar beint. Ógreitt hlé skiptir vakt í tvennt. Hver breyting fer í aðgerðaskrá með ástæðu, hver gerði og hvenær." },
  { icon: "🔔", title: "Áminningar sem spara símtöl", desc: "Fyrir vakt ef ekki er stimplað inn, til vaktstjóra ef enginn mætir, og „gleymdist að stimpla út?“ áður en 15 tíma vakt verður til." },
  { icon: "🍺", title: "Skriftir starfsfólks", desc: "Það sem starfsfólk tekur yfir barinn skráist á það, með sögu, og fer samanlagt til bókarans með uppgjörinu." },
  { icon: "🏢", title: "Fleiri en einn staður", desc: "Staðir í sömu samstæðu deila innskráningum. Starfsmaður sem vinnur á tveimur stöðum stimplar sig inn á öðrum í einu og hvor staður fær sitt uppgjör." },
  { icon: "🔒", title: "Hlutverk og öryggi", desc: "Starfsmaður, vaktstjóri, stjórnandi, eigandi. Vaktstjóri sér viðveru en ekki laun. Fyrirtæki eru aðskilin, PIN berst í pósti, allt skráð, gögnin þín sækjanleg og eyðanleg." },
];

const FOR_STAFF = [
  { icon: "⏱", title: "Klukka inn á sekúndu", desc: "Notendanafn og PIN, í eigin síma eða á sameiginlegu tæki. Appið fer á heimaskjáinn eins og hvert annað app." },
  { icon: "💰", title: "Launin í beinni", desc: "Brúttólaun tímabilsins til þessa, sundurliðuð í launaseðilslínur, og hvað vaktirnar sem eftir eru bæta við. Hver vakt í planinu sýnir áætluð laun." },
  { icon: "🔁", title: "Vaktaskipti og lausar vaktir", desc: "Bjóddu vakt eða skiptu beint við samstarfsmann, vaktstjóri samþykkir. Vanti fólk á vakt færðu ýtiskilaboð um lausa vakt og grípur hana með einum smelli, fyrstur kemur, fyrstur fær." },
  { icon: "🌐", title: "Íslenska og enska", desc: "Allt viðmót starfsfólks á báðum málum, valið með einum smelli." },
];

const RULES = [
  ["Álagstímabil", "33% virka daga 17–24, 45% nætur og helgar, 55% kl. 00–05 aðfararnótt laugardags og sunnudags á krám og skemmtistöðum, 90% á stórhátíðum. Vakt sem fer yfir miðnætti skiptist rétt milli flokka."],
  ["Þrep eftir aldri og starfsaldri", "Fæðingardagur úr kennitölu, starfsaldur úr ráðningardegi og fyrri reynslu. Þrep hækkar sjálfkrafa á réttum degi og talan á launaseðlinum rekjanleg til taxtaskrár."],
  ["Veikindaréttur", "Tveir dagar á mánuð fyrsta árið, síðan mánuður á staðgengilslaunum eftir ár, lengra eftir tvö, þrjú og fimm ár, talið yfir síðustu 12 mánuði."],
  ["Hvíldartími", "Viðvörun ef hvíld milli vakta fer undir 11 klst, en hlé innan sama vinnudags er ekki talið brot."],
  ["Launakostnaður", "Orlof 10,17% og hærra eftir starfsaldri, mótframlag í lífeyrissjóð, sjóðsgjöld og tryggingagjald ofan á brúttólaunin, svo þú sérð hvað vaktin kostar í raun."],
];

const STEPS = [
  { step: "01", title: "Skráðu staðinn", desc: "Skráðu þig inn með Google, sláðu inn nafn og kennitölu. Staðurinn er tilbúinn á tveimur mínútum, með eigin hlekk." },
  { step: "02", title: "Hengdu upp QR-kóða", desc: "Starfsfólk skannar, skráir sig og fær PIN í pósti þegar þú samþykkir. Lágmarkskjör allra stofnast með einum smelli." },
  { step: "03", title: "Raðaðu á vaktir", desc: "Fastar vaktir fyrir þá sem vinna alltaf sömu kvöld, stakar fyrir hitt. Starfsfólk sér planið og áminningarnar sjá um mætinguna." },
  { step: "04", title: "Læstu og sendu bókaranum", desc: "Farðu yfir vikuyfirlitið, lagaðu það sem þarf, læstu tímabilinu og sæktu Excel. Starfsfólkið hefur þegar séð tölurnar sínar." },
];

export default function LandingPage() {
  return (
    <div className="page">
      {/* ── Navbar ── */}
      <nav className="navbar">
        <div className="container navbar__inner">
          <div className="navbar__logo">
            ⏱ Tíma<span>vörður</span>
          </div>
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <Link href="/byrja" className="btn btn--primary btn--sm">
              Byrja frítt
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section style={{ padding: "120px 0 80px", textAlign: "center", position: "relative", overflow: "hidden" }}>
        <div
          style={{
            position: "absolute", top: "20%", left: "50%", transform: "translateX(-50%)", width: "600px", height: "400px",
            background: "radial-gradient(ellipse, rgba(108,99,255,0.12) 0%, transparent 70%)", pointerEvents: "none",
          }}
        />
        <div className="container--narrow" style={{ position: "relative" }}>
          <div className="badge badge--brand" style={{ marginBottom: "24px", fontSize: "0.82rem" }}>
            🇮🇸 Stimpilklukka · vaktaplan · laun eftir kjarasamningi
          </div>
          <h1
            style={{
              fontSize: "clamp(2.4rem, 6vw, 4.3rem)", fontWeight: 800, lineHeight: 1.1, marginBottom: "24px",
              background: "linear-gradient(135deg, #f0f0ff 0%, #8b84ff 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            }}
          >
            Rétt laun,<br />sjálfkrafa
          </h1>
          <p style={{ fontSize: "1.2rem", color: "var(--text-secondary)", maxWidth: "560px", margin: "0 auto 40px", lineHeight: 1.7 }}>
            Starfsfólk klukkar inn, sér vaktirnar sínar og launin í beinni. Þú færð vikuyfirlitið,
            veikindin og launauppgjörið reiknað eftir kjarasamningi, tilbúið fyrir bókarann.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/byrja" className="btn btn--primary btn--lg">
              Byrja frítt →
            </Link>
            <a href="#features" className="btn btn--secondary btn--lg">
              Sjá allt sem það gerir
            </a>
          </div>
          <p style={{ marginTop: 28, fontSize: "0.85rem", color: "var(--text-muted)" }}>
            Smíðað í rekstri veitingastaða í Reykjavík fyrir kjarasamning SA og Eflingar um veitinga- og gistihús.
          </p>
        </div>
      </section>

      {/* ── Showcase ── */}
      <Showcase />

      {/* ── Features ── */}
      <section id="features" style={{ padding: "80px 0", borderTop: "1px solid var(--border)" }}>
        <div className="container">
          <div style={{ textAlign: "center", marginBottom: "48px" }}>
            <h2 style={{ fontSize: "2.2rem", marginBottom: "16px" }}>Allt sem kerfið gerir</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "1.05rem" }}>
              Fyrir þig sem borgar launin, og fyrir fólkið sem vinnur vaktirnar
            </p>
          </div>

          <h3 style={{ fontSize: "1rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-muted)", margin: "0 0 16px" }}>Fyrir launagreiðandann</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: "20px", marginBottom: 48 }}>
            {FOR_EMPLOYERS.map((f) => (
              <div key={f.title} className="card" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ fontSize: "2rem" }}>{f.icon}</div>
                <h3 style={{ fontSize: "1.1rem", fontFamily: "var(--font-body)", fontWeight: 600 }}>{f.title}</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", lineHeight: 1.6 }}>{f.desc}</p>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: "1rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-muted)", margin: "0 0 16px" }}>Fyrir starfsfólkið</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: "20px" }}>
            {FOR_STAFF.map((f) => (
              <div key={f.title} className="card" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ fontSize: "2rem" }}>{f.icon}</div>
                <h3 style={{ fontSize: "1.1rem", fontFamily: "var(--font-body)", fontWeight: 600 }}>{f.title}</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", lineHeight: 1.6 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The agreement, built in ── */}
      <section style={{ padding: "80px 0", borderTop: "1px solid var(--border)" }}>
        <div className="container--narrow">
          <div style={{ textAlign: "center", marginBottom: "48px" }}>
            <div className="badge badge--brand" style={{ marginBottom: 16, fontSize: "0.78rem" }}>Kjarasamningurinn innbyggður</div>
            <h2 style={{ fontSize: "2.2rem", marginBottom: "16px" }}>Þú þarft ekki að kunna gr. 3.2.1 utan að</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "1.05rem", lineHeight: 1.7 }}>
              Önnur kerfi telja tíma og láta launakerfið um restina. Tímavörður reiknar hverja vakt á taxta um leið
              og hún er stimpluð, eftir reglunum sem gilda á veitingahúsum og krám.
            </p>
          </div>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            {RULES.map(([title, desc], i) => (
              <div key={title} style={{ display: "flex", gap: 20, padding: "18px 24px", borderTop: i ? "1px solid var(--border)" : "none", flexWrap: "wrap" }}>
                <div style={{ flex: "0 0 190px", fontWeight: 600 }}>{title}</div>
                <div style={{ flex: "1 1 260px", color: "var(--text-secondary)", fontSize: "0.92rem", lineHeight: 1.6 }}>{desc}</div>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 18, fontSize: "0.85rem", color: "var(--text-muted)", textAlign: "center" }}>
            Starfsfólk á öðrum samningum má skrá á sérkjörum með eigin taxta og álögum. Stimplun, vaktaplan og áminningar virka fyrir alla.
          </p>
        </div>
      </section>

      {/* ── How it works ── */}
      <section style={{ padding: "80px 0", borderTop: "1px solid var(--border)" }}>
        <div className="container--narrow">
          <div style={{ textAlign: "center", marginBottom: "60px" }}>
            <h2 style={{ fontSize: "2.2rem", marginBottom: "16px" }}>Hvernig virkar þetta?</h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0" }}>
            {STEPS.map((item, i) => (
              <div key={item.step} style={{ display: "flex", gap: "24px", padding: "32px 0", borderBottom: i < STEPS.length - 1 ? "1px solid var(--border)" : "none", alignItems: "flex-start" }}>
                <div style={{ fontFamily: "var(--font-heading)", fontSize: "2.5rem", fontWeight: 800, color: "var(--brand-dark)", minWidth: "60px", opacity: 0.6 }}>{item.step}</div>
                <div>
                  <h3 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: "8px" }}>{item.title}</h3>
                  <p style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: 48 }}>
            <Link href="/byrja" className="btn btn--primary btn--lg">Byrja frítt →</Link>
            <p style={{ marginTop: 14, fontSize: "0.85rem", color: "var(--text-muted)" }}>Engin uppsetning hjá starfsfólki, ekkert kort, hætt hvenær sem er með öll gögnin þín í einni skrá.</p>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer style={{ borderTop: "1px solid var(--border)", padding: "32px 0", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
        <div className="container">
          <span>© 2026 Tímavörður · Þróað á Íslandi 🇮🇸</span>
          <div style={{ marginTop: 8, display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/skilmalar">Skilmálar</Link>
            <Link href="/vinnslusamningur">Vinnslusamningur</Link>
            <Link href="/personuvernd">Persónuvernd</Link>
            <Link href="/hafa-samband">Hafa samband</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
