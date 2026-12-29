# Tímavörður

Fjöltenant **vaktaplönunar- og stimpilklukkukerfi** fyrir veitinga-/skemmtistaði.
Byggt á Next.js 16 (App Router) + React 19 + Firebase (Auth + Firestore).
Reiknar laun eftir þjónustusamningi SA og Eflingar (hótel og veitingahús):
útgáfustýrðir, staðfestir taxtar, dagsett ráðningarkjör, álag, helgi- og
stórhátíðardagar, læst uppgjör og útflutningur fyrir bókarann (Excel, CSV, dk Laun). Vikuleg yfirvinna (40 klst.) er
valkvæð stilling á fyrirtæki (`weeklyOvertimeHours`) og slökkt sjálfgefið. Reglur og
heimildir: `docs/RATE_SOURCES.md`. Útgáfuáætlun: `docs/RELEASE_PLAN.md`.

Hvert fyrirtæki (t.d. `dillon`, `pablo`) hefur sína slóð `/[slug]` og einangruð
gögn undir `tv_companies/{id}` í Firestore. Stjórnendur skrá sig inn með Google,
starfsfólk með notendanafni og 4 stafa PIN.

Fyrirtæki með ólíkar kennitölur geta verið í sama **rekstrarhópi** (`groupId`).
Þá gildir eftirfarandi um starfsfólk sem vinnur á fleiri en einum stað:

- Það hefur eina innskráningu (`tv_groups/{groupId}`).
- Það velur starfsstaði við nýskráningu.
- Það er spurt hvar það er þegar það stimplar sig inn.

Kjör, yfirvinna, uppgjör og útflutningur haldast aðskilin eftir fyrirtæki.
Superadmin tengir fyrirtæki í hóp á `/superadmin`, en aðeins meðan nýja
fyrirtækið hefur ekkert starfsfólk.

## Nýir staðir skrá sig sjálfir

Heimili vörunnar er `timavordur.bling.is`. Þar er forsíða með „Byrja frítt“, og hvert fyrirtæki er á `/{slug}`.

1. **`/byrja`:** eigandi skráir sig inn með Google (staðfest netfang) og fyllir út eitt form:
   - nafn og slóð (stungið upp á úr nafninu og athugað hvort hún sé laus);
   - kennitala, með vartölu-athugun;
   - tegund reksturs og sími;
   - samþykki á skilmálum og vinnslusamningi.
2. Fyrirtækið verður til **strax** (`status: active`, `plan: free`, `source: self`), og eigandinn verður owner.
3. Þá berast tveir póstar:
   - til `SUPERADMIN_NOTIFY_EMAIL`, með upplýsingum um nýja staðinn;
   - til eiganda, velkominn póstur með fyrstu skrefum.
4. Á forsíðu staðarins sér eigandi gátlistann **Fyrstu skrefin**. Hvert skref hakast sjálfkrafa þegar gögnin eru til:
   - tegund reksturs;
   - Wi-Fi-takmörkun, með einum smelli: „Nota netið sem ég er á núna og vista“;
   - QR-kóði og hlekkur fyrir starfsfólk, með prentanlegu veggspjaldi;
   - samþykkja starfsfólk (PIN fer í pósti);
   - skrá kjör — eða stofna lágmarkskjör fyrir alla sem vantar þau í einu lagi á kjarasíðunni (launaflokkur valinn fyrir hópinn, aldur úr kennitölu, starfsaldur frá fyrstu stimplun);
   - fyrsta vaktaplanið.

Slóð og kennitala eru einstök (vísar `tv_slugs`, `tv_kennitolur` í sömu færslu). Hver notandi getur stofnað 3 fyrirtæki á sólarhring og hver IP-tala 10. Superadmin getur **lokað** fyrirtæki (`status: suspended`); þá er öllum innskráningum hafnað en gögnin haldast. Opnun er jafn einföld.

Skilmálar, vinnslusamningur og persónuverndarupplýsingar (`/skilmalar`, `/vinnslusamningur`, `/personuvernd`) eru **drög** með útgáfunúmeri (`src/lib/legal.ts`). Lögfræðingur þarf að yfirfara þau áður en opnað er fyrir ókunnuga.

## Skriftir

Flipinn „Skriftir“ í gáttinni: starfsfólk skráir sjálft það sem það tekur á barnum,
vöru og verð, á daginn sem það gerist. Vaktstjóri getur skráð á hvern sem er.
Færslu má lagfæra eða fjarlægja samdægurs af þeim sem hún er um, og hvenær sem er
af vaktstjóra, en ekkert er skrifað yfir: lagfæring býr til nýja færslu sem kemur í
stað þeirrar gömlu og fjarlæging merkir hana ógilda, svo eigandi sér allar
breytingar. Samtalan á launatímabil birtist í tímaskýrslunni og fer til bókarans í
sérstökum CSV-útflutningi (`docs/PAYROLL_EXPORT.md`). Læst tímabil er varið.

## Vaktaplan og vikuyfirlit

Vaktaplanið (`/[slug]/schedule`) hefur tvær sýnir. **Dagar** er planið sjálft: spjald á hverja vakt,
stakar og fastar (sniðmát), sem vaktstjóri bætir við, breytir og eyðir. **Vikuyfirlit** sýnir vikuna
eins og skipulagsyfirlit MyTimePlan: röð á hvern starfsmann, dálkur á hvern dag, og í hverjum reit
stika yfir daginn (00:00 til 06:00 næsta morgun) með vaktinni í plani (ljós), því sem var stimplað
(dökk) og veikindum (gul), auk talna fyrir plan/raun/veikindi. Rauð brún þýðir að vakt í plani var
ekki stimpluð og engin veikindi skráð. Vaktstjóri+ smellir á dag og fær **Viðveru**-glugga: þar skráir
hann veikindi fyrir vaktina í plani með einum hnappi, staðfestir vaktina eins og hún var plönuð (þegar
stimpilklukka var ekki notuð), lagar eða bætir við stimpluðum tímum (leiðréttingaleiðin, beint fyrir
þá sem eru undir honum, annars beiðni) og fellir niður veikindi. Rauntímarnir koma úr
`GET /api/[slug]/attendance?from&to` (mest 62 dagar): tímar eingöngu, engin laun; starfsfólk sér
sína eigin, vaktstjóri+ allra. Hreina líkanið er `src/lib/week-overview.ts`.

## Lausar vaktir

Vaktstjóri setur vakt í planið án starfsmanns — velur „Laus vakt (enginn skráður)“ í stað nafns,
eða losar vakt sem einhver átti („Laus vakt“ í breytiglugganum, `PATCH /schedule { open: true }`,
`releasedFrom` geymir hver átti hana). Allir samþykktir starfsmenn með kveikt á ýtiskilaboðum fá
„Laus vakt 6.12. 20:00–04:00 · Bar. Fyrstur kemur, fyrstur fær.“ Vaktin birtist með brotalínu í
vaktaplaninu og í spjaldinu „Lausar vaktir“ á klukkuflipanum með hnappnum „Grípa“.

Sá fyrsti sem grípur fær vaktina: `POST /api/[slug]/schedule/claim { shiftId }` úthlutar henni í
færslu (transaction), svo sá næsti fær `409 shift_taken`. Reglan er hrein í
`src/lib/open-shifts.ts` (`canClaim`): vaktin þarf að vera laus og ekki byrjuð, má ekki skarast á
við aðra vakt viðkomandi, og bilið að næstu vakt hans þarf að vera annaðhvort hlé (≤ 4 klst) eða
full hvíld (≥ 11 klst), annars `409 short_rest` / `overlaps_own_shift`. Vaktstjórar, stjórnendur og
eigandi fá ýtiskilaboð um hver greip. Aðgerðaskrá: `schedule.create` (með `open`), `schedule.update`,
`schedule.claim`. Lausar vaktir eru ekki verðlagðar í launakostnaði úr planinu (engin kjör til að
verðleggja með) og koma ekki fram í vikuyfirlitinu, aðeins í dagasýninni. Fastar vaktir geta ekki
verið lausar.

## Veikindi

Veikindi eru skráð í tímaskýrslunni („+ Skrá veikindi“ á starfsmanni) eða í vikuyfirlitinu á
vaktinni sjálfri. Veikindavaktin er **vaktin sem átti að vinna**: í vikuyfirlitinu sendir
viðmótið `shiftId` vaktarinnar í plani og þjónninn les dag og tíma úr planinu (`resolveShift`), og
í tímaskýrslunni fyllist skráningin sjálfkrafa úr plani dagsins ef vakt er þar (merkt „úr plani“,
`shiftId` fer með). Vanti vakt í plan eru tímarnir slegnir inn. Launavélin verðleggur vaktina eins
og unna vakt með sama álagi eftir tíma dags, merkir línurnar „Veikindi · …“ og heldur
klukkustundunum aðskildum frá unnum tímum (engin vikuyfirvinna, engin hvíldarathugun). Samantektin
og Excel-samantektin halda álagsskiptingu veikindanna í eigin dálkum (Veik. DV / 33% / 45% / 55%,
`veikindi_dv` … `veikindi_90`), svo bókarinn sér hvaða álag veikindavaktin bar, ekki bara
tímafjölda. Vaktstjóri skráir fyrir þá sem eru undir honum, eigandi fyrir hvern sem er; ekki má
skrá ofan á unna vakt eða önnur veikindi, og læst uppgjör breytist ekki. Niðurfelling merkir
færsluna ógilda en eyðir henni ekki. Allt fer í aðgerðaskrá (`absence.create`, `absence.void`).

**Veikindaréttur** (gr. 8.1 kjarasamnings SA og Eflingar) er talinn í dögum í
`src/lib/payroll/sick-entitlement.ts`: fyrsta starfsár 2 dagar fyrir hvern unninn mánuð, eftir 1 ár
1 mánuður á staðgengilslaunum, eftir 2 ár + 1 mánuður á dagvinnulaunum, eftir 3 ár + 2 mánuðir,
eftir 5 ár 2 + 2 mánuðir. Rétturinn er heildarréttur á hverjum 12 mánuðum: greiddir veikindadagar
síðustu 12 mánuði dragast frá. Mánuður = 21,67 dagar, skalað með vinnudögum á viku ÷ 5 skv.
leiðbeiningum SA („Útreikningur veikindaréttar“); vinnumynstrið er lesið úr unnum vöktum í
glugganum. Upphafsdagur ráðningar kemur úr ráðningarkjörum — vanti hann er rétturinn óþekktur en
nýttir dagar samt taldir. `GET /api/[slug]/absences/entitlement?uid&date` sýnir stöðuna (eigin:
allir, annarra: vaktstjóri+); tímaskýrslan birtir hana á starfsmanni og í veikindaskráningunni.
Skráning umfram réttinn svarar `409 entitlement_exhausted` þar til stjórnandi staðfestir
(`overEntitlement: true`); færslan fær þá `beyondEntitlement`. Launavélin greiðir öll veikindi
eins og unna vakt (staðgengilslaun) — dagvinnulaunahlutinn eftir 2 ár er sýndur en ekki
verðlagður sérstaklega. Ekki tekið á: launalausum tímabilum í glugganum, rétti sem flyst frá fyrri
atvinnurekanda eftir 5 ár (gr. 8.1.6), veikindum barna.

## Hlutverk

| Hlutverk     | Aðgangur |
|--------------|----------|
| `superadmin` | Stofnar/sýslar með öll fyrirtæki (`/superadmin`). |
| `owner`      | Fullur aðgangur að einu fyrirtæki: stillingar, starfsfólk, vaktir. |
| `admin`      | Starfsmannaumsýsla (ekki owner/admin), ráðningarkjör, launavinnsla. |
| `manager`    | Sér stöðu liðs, stýrir vaktaplani, sér viðveru allra í vikuyfirlitinu (tímar, ekki laun), skráir veikindi, samþykkir leiðréttingar/vaktaskipti og leiðréttir vaktir annarra beint (eigin vaktir fara í samþykkt). Sér ekki laun annarra. |
| `staff`      | Eigin stimpilklukka, vaktir, eigin tímaskýrsla og kjör. |

Aðgangur ræðst **eingöngu** af `staff.role` og `status === "approved"` innan
fyrirtækisins. `adminEmails` er boðslisti: staðfest Google-netfang á listanum
verður owner við fyrstu innskráningu; superadmin sem fjarlægir netfang lækkar
hlutverkið. PIN-aðgangar (4 tölustafir) geta mest verið `manager`, eru bundnir
fyrirtæki og ógildast við PIN-endurstillingu.

### Leiðréttingar á stimplunum

Leiðrétting fyrir dag sem á þegar skráða vakt kemur í stað hennar: gömlu
stimplanirnar eru merktar `supersededBy` (aldrei eytt) og launavinnslan sleppir
þeim. Reglurnar eru í `src/lib/payroll/corrections.ts`:

- Vakt dagsins er það sem hófst þann dag; stök útstimplun fyrir hádegi telst til
  nóttarinnar á undan. Vakt sem er í gangi núna er aldrei skipt út nema hún sé valin.
- Báðir tímar: vaktinni er skipt út. Aðeins annar tíminn: sú hlið ein er leiðrétt
  (út-tími lokar gleymdri útstimplun, líka eftir miðnætti; inn-tími færir byrjun).
- Leiðrétting má ekki skilja eftir stimplun án pars (skörun er hafnað, `correction_overlaps`).
- Sá sem samþykkir sér hvað verður skipt út og getur haldið vakt (t.d. tvær vaktir sama dag).
- Vaktstjóri breytir eða fjarlægir vakt þeirra sem eru neðar í röðinni beint; það
  gildir strax og fer í `auditLog` sem `punch.correction.direct`. Eigin vakt, vakt
  jafningja eða yfirmanns verður að beiðni sem hvorki starfsmaðurinn né sá sem
  sendi hana getur samþykkt (eigandi má). Læst tímabil eru varin í öllum tilvikum.
- Tímaskýrslan byrjar á yfirliti eftir álagi (DV, 33%, 45%, 55%): allir samtals, hver
  starfsmaður, hver vaktdagur og vaktirnar sjálfar. Admin og eigandi breyta, fjarlægja og
  bæta við vöktum þar; það fer sömu leið og „Breyta vakt starfsmanns“. Sama samantekt
  fæst í Excel (`view=summary`, sjá `docs/PAYROLL_EXPORT.md`).
- Beiðni ber fingrafar stimplananna í kringum daginn sinn. Við samþykkt er það borið
  saman við stimplanirnar eins og þær voru þegar beiðnin var send, að frádregnu því sem
  leiðréttingar **annarra daga** hafa síðan bætt við eða skipt út, svo samþykkt eins dags
  gerir ekki beiðni næsta dags úrelta. Breyting á degi beiðnarinnar sjálfrar kallar áfram
  á endurskoðun (`punches_changed_since_request`).

**Setja inn hlé** (`POST /api/[slug]/corrections/split`): ólaunað hlé inni í skráðri vakt skiptir
henni í tvennt, inn → upphaf hlés og lok hlés → út, sem tvær samþykktar beinar leiðréttingar í
einni færslu (`applyCorrectionSteps`); hver hluti er verðlagður eftir sínum tímagluggum og hléð er
ekki greitt. Hnappurinn „Hlé“ er á skráðri vakt í tímaskýrslunni og í Viðveru-glugga
vikuyfirlitsins. Aðeins bein breyting má skipta vakt (vaktstjóri fyrir þá sem eru undir honum,
eigandi fyrir hvern sem er), beiðni getur ekki lýst tveimur vöktum. Reglan er hrein í
`planBreak` (`src/lib/payroll/corrections.ts`): hlé á næturvakt sem skrifað er „00:30“ er eftir
miðnætti. Bil sem er að hámarki 4 klst á milli tveggja hluta telst hlé innan sama vinnudags og
kveikir ekki á viðvöruninni „Hvíld undir 11 klst“ (`BREAK_MAX_HOURS`). Aðgerðaskrá:
`punch.correction.split`.

## Áminningar

Þrjár áminningar, sendar sem ýtiskilaboð (web push) í síma eða tölvu og að vali líka í
tölvupóst. Reglan er hrein í `src/lib/reminders.ts`, bakvinnslan í
`src/lib/server/reminder-service.ts`:

- **Fyrir vakt** — 10 mínútum áður en vakt í plani byrjar og viðkomandi hefur ekki stimplað inn
  (nein stimplun innan 3 klst fyrir vaktbyrjun telst innstimplun). Fer til starfsmannsins.
- **Ekki mætt** — korteri eftir áætlaða vaktbyrjun án innstimplunar. Fer til vaktstjóra, stjórnenda
  og eiganda staðarins (ekki til viðkomandi sjálfs). Eldri en 90 mínútur er aldrei send.
- **Gleymd útstimplun** — hálftíma eftir áætluð vaktlok ef vaktin er enn opin, eða eftir 12 klst
  opna vakt sé engin vakt í plani. Fer til starfsmannsins.

Veikindaskráð vakt fær enga áminningu. Innstimplun á systurstað í samstæðunni (Dillon/Pablo)
telst innstimplun. Hver áminning er send einu sinni: bakvinnslan „helgar sér“ auðkenni hennar
(`reminders/{id}` undir fyrirtækinu, t.d. `start_<vaktId>`) áður en hún sendir, svo tvær keyrslur
í einu eða sein keyrsla tvísenda aldrei. Skjölin bera `expiresAt` (30 dagar) — setjið TTL-stefnu
á það svið í Firebase Console.

**Uppsetning.** Umhverfisbreytur `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
(lyklapar: `node -e "console.log(require('web-push').generateVAPIDKeys())"`) og `CRON_SECRET`.
Bakvinnslan er `GET /api/cron/reminders` með `Authorization: Bearer <CRON_SECRET>`; `vercel.json`
lætur Vercel Cron kalla á hana á 5 mínútna fresti (krefst Pro-áskriftar — Hobby leyfir aðeins
dagleg cron-störf; hvaða annar tímastillir sem er getur kallað með sama haus). Án lyklanna sýnir
spjaldið „ekki sett upp“ og ekkert er sent.

**Notandinn.** Spjaldið „Áminningar“ á klukkuflipanum: „Kveikja á áminningum í þessu tæki“ biður
um leyfi og skráir áskrift þessa vafra (`POST /api/[slug]/push`, geymd í `tv_pushSubscriptions`
á uid, óháð fyrirtæki). Hver og einn stjórnar aðeins sínum áskriftum og sínum stillingum
(`reminders: { push, email }` á starfsmannaskjalinu, sjálfgefið push á og póstur af). Á iPhone
virka ýtiskilaboð aðeins þegar appið er á heimaskjánum (Deila → Bæta við heimaskjá, iOS 16.4+);
hver staður hefur eigið manifest (`/api/[slug]/manifest`) svo „Dillon“ fer á heimaskjáinn og
opnast beint á gáttinni. Þjónustuvirkinn er `public/sw.js` (aðeins tilkynningar, engin
skyndiminnun enn); táknmyndirnar í `public/icons` eru búnar til með `node scripts/make-icons.mjs`.

## Launin mín (laun í beinni)

Hver starfsmaður sér sín eigin laun um leið og þau verða til. Spjaldið „Launin mín“ á
klukkuflipanum sýnir brúttólaun tímabilsins til þessa (fyrir skatt), reiknuð með sömu vél og
launauppgjörið úr stimplunum, veikindum og kjörum viðkomandi; hvað vaktirnar sem eftir eru í
planinu bæta við („Með 4 vöktunum sem eftir eru í planinu: um 412.000 kr“); og sundurliðun í
launaseðilslínur — dagvinna, 33/45/55/90% álag, yfirvinna, veikindi, mánaðarlaun, leiðréttingar —
með tímum og krónum, orlofið sér fyrir neðan („greitt sér“). Vandamál úr vélinni birtast á
mannamáli (`ISSUE_TEXT` í `src/lib/payroll/pay-summary.ts`), t.d. „Kjörin þín hafa ekki verið
skráð — talaðu við vaktstjóra“, og þá er talan „—“. Hver vakt í „Mínar vaktir“ sýnir áætlaða
tíma og krónur (áætlunin kemur með vaktaplaninu, `estimate` á eigin vöktum).

Endapunkturinn `GET /api/[slug]/pay/me?period=YYYY-MM` skilar **aðeins launum þess sem spyr**
(engin `uid`-breyta) og aldrei kostnaðartölum vinnuveitanda (lífeyrismótframlag, tryggingagjald).
Læst tímabil kemur úr læsta uppgjörinu. Hrein samantekt í `src/lib/payroll/pay-summary.ts`
(`payRows`, `projectPay`, `orlofBpOf`, `issueText`).

## Launakostnaður úr planinu

Efst á vaktaplanssíðunni sjá stjórnendur og eigendur spjaldið „Launakostnaður vikunnar": hvað
planið kostar (hver vakt verðlögð á sínum degi með kjörum viðkomandi) og hvað klukkan segir að
vikan hafi kostað til þessa (unnar vaktir og veikindi verðlögð af vélinni), bæði sem
**launakostnaður** — brúttólaun + orlof + mótframlag í lífeyrissjóð + sjóðsgjöld + tryggingagjald
(`src/lib/payroll/cost.ts`) — og brúttó. Sundurliðun á dag (plan klst / plan kostnaður / raun klst
/ raun kostnaður) og á starfsmann. Vakt yfir miðnætti telst með deginum sem hún byrjar. Fólk sem
vantar kjör hjá er nefnt á nafn og talan verður „—" í stað þess að giska.

Slái eigandinn inn áætlaða veltu vikunnar birtist **launahlutfall** (kostnaður ÷ velta) fyrir plan
og raun; veltan er aðeins geymd í vafranum (`localStorage`), ekki á þjóninum. Tenging við sölukerfi
er ekki til.

Endapunktur `GET /api/[slug]/plan-cost?from&to` (admin+, að hámarki 35 dagar; vaktstjóri sér
viðveru en ekki laun). Þjónusta `src/lib/server/plan-cost-service.ts`, hrein samantekt
`src/lib/payroll/plan-cost.ts` (`summarizeCost`, `labourShareBp`, `dateRange`). `estimateShift`
skilar nú líka `costCents`.

## Uppsetning (þróun)

1. **Umhverfisbreytur** — afritaðu `.env.example` í `.env.local` og fylltu út
   Firebase-gildin (sjá Firebase Console → Project settings).
2. **Þjónustureikningslykill** — sæktu service-account JSON úr Firebase Console
   (Project settings → Service accounts → Generate new private key) og vistaðu
   sem `service-account-key.json` í verkefnisrótinni. *Hvorug skráin fer í git.*
3. **Setja upp og keyra:**
   ```bash
   npm install
   npm run dev
   ```
   Opnaðu http://localhost:3000.

## Fyrsti superadmin (bootstrap)

Superadmin-hlutverkið er chicken-and-egg: notandi þarf fyrst að vera til í
Firebase Auth.

1. Skráðu þig inn með Google á `/superadmin/login` (býr til Auth-notanda).
2. Keyrðu seed-scriptið (les `service-account-key.json`):
   ```bash
   node seed-superadmin.js
   ```
   Það setur `tv_users/{uid}.role = "superadmin"`. (Netfangið er stillt efst í
   scriptinu.)
3. Eða: kallaðu `POST /api/superadmin/seed` með `{ secret, email }` þar sem
   `secret` jafngildir `SETUP_SECRET` úr `.env.local`.

## Onboarda nýtt fyrirtæki

1. Skráðu þig inn sem superadmin á `/superadmin`.
2. „+ Bæta við fyrirtæki" → nafn, slug (t.d. `dillon`), kennitala, admin-netfang.
3. Admin fer á `/[slug]`, skráir sig inn með Google — fær sjálfkrafa `owner`
   (netfangið er í `adminEmails`).
4. Starfsfólk skráir sig á `/[slug]`; owner/admin samþykkir í starfsmannaflipanum.

## Öryggi

- Öll gagnaöflun fer um API-leiðir með Firebase Admin SDK (server-side).
- `firestore.rules` hafnar **öllum** beinum client-aðgangi (admin SDK fer framhjá
  reglunum). Birtu reglur með `firebase deploy --only firestore:rules`.
- `service-account-key.json`, `.env*` og `*service-account*.json` eru git-hunsuð.

## Prófanir

| Skipun | Hvað |
|--------|------|
| `npm test` | Einingapróf: taxtareitir gegn birtum töflum, launavél, frídagar 2026/2027, öryggi, CSV og Excel, migration |
| `npm run test:integration` | API-próf á Firebase-emulator (`demo-timavordur`, engin lykilorð): tenant-einangrun, hlutverk, PIN-takmörkun, samhliða stimplanir, læsing, útflutningur, migration. Krefst Java 21 |
| `npm run check:rates` | Leitar að nýjum opinberum töflum hjá Eflingu (flaggar, breytir engu) |
| `npm run audit:deps` | `npm audit` á framleiðsluháðum pökkum (bilar á high/critical) |

Handvirk prófun í vafra með gervigögnum: ræstu emulator, keyrðu
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-timavordur node scripts/emulator-seed.mjs`
og síðan `next dev` með `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`,
`GCLOUD_PROJECT=demo-timavordur`, `NEXT_PUBLIC_AUTH_EMULATOR=127.0.0.1:9099` og
`NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-timavordur`. Í emulator-ham les
`firebase-admin` aldrei lykla og neitar öðru en `demo-`-projecti.

## Villuvöktun

Óvæntar villur í API-leiðum fara gegnum `reportApiError()`
(`src/lib/report-error.ts`): þær eru skrifaðar í console (Vercel-logga, sem
eyðast fljótt) **og** vistaðar í `tv_errors`-safnið í Firestore með leið,
skilaboðum, stack og tímastimpli. Skoða: Firebase Console → Firestore →
`tv_errors`, raðað eftir `createdAt`.

Hvert skjal ber `expiresAt` (30 dagar) svo hægt sé að setja TTL-reglu á
safnið (Google Cloud Console → Firestore → TTL, svæði `expiresAt`) — án
hennar safnast skjölin bara upp, sem er meinlaust í þessu umfangi.

## Afrit (backups)

> **Athugið:** þessi lýsing er ekki staðfesting á nýlegu, endurheimtanlegu
> afriti. Fyrir útgáfu þarf að endurheimta nýlegt afrit í einangraðan gagnagrunn
> og skrá dagsetninguna (sjá `docs/RELEASE_PLAN.md`).

Sjálfvirk Firestore-afrit eru virk á verkefninu (sett upp 3. júlí 2026 með
firebase CLI, innskráður eigandi — service-account lykillinn hefur *ekki*
réttindi í þetta):

- **Daglegt** afrit, geymt í 7 daga
- **Vikulegt** afrit (aðfaranótt mánudags), geymt í 8 vikur

```bash
firebase firestore:backups:schedules:list --project timavordur   # áætlanir
firebase firestore:backups:list --project timavordur             # tekin afrit
```

**Endurheimt** fer í *nýjan* gagnagrunn (skrifar ekki yfir þann sem er í notkun):

```bash
firebase firestore:databases:restore --project timavordur \
  --backup <backup-nafn úr listanum> --database endurheimt-YYYYMMDD
```

Skoða má afritin líka í Google Cloud Console → Firestore → Disaster Recovery.

## Skipanir

| Skipun           | Lýsing |
|------------------|--------|
| `npm run dev`    | Þróunarþjónn (Turbopack). |
| `npm run build`  | Framleiðslubygging. |
| `npm run start`  | Keyra byggingu. |
| `npm run lint`   | ESLint. |
| `npm run test`   | Vitest einingapróf. |
| `npm run test:integration` | API-próf á Firebase-emulator. |
| `npm run typecheck` | TypeScript. |
