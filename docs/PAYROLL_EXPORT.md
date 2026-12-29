# Launaútflutningur

Bókarinn fær þrennt af launavinnslusíðunni: **Excel-vinnubók** (Samantekt + Vaktir, sjá neðar), **dk-skrá** fyrir dk Laun og almenna **CSV-skrá** með öllum launalínum. Hér fyrst CSV-skráin.

## Launalínur (CSV)

Almennt, skjalfest snið, ekki sniðið að tilteknu launakerfi.

- Slóð: `GET /api/{slug}/payroll/export?period=YYYY-MM` (aðeins admin/owner). Án `&draft=1` fæst aðeins **læst** tímabil og gögnin koma úr snapshot.
- Kóðun: UTF-8 með BOM, dálkaskil `;`, línuskil CRLF, tugabrot með kommu, íslenskir stafir óbreyttir.
- Formula injection: textareitur sem byrjar á `= + - @`, tab eða CR fær `'` fremst. Tölur sem kerfið reiknar eru aldrei með forskeyti.
- Ein lína á hvern launalið, og síðan ein `SAMTALS`-lína á hvern starfsmann. Summa lína = SAMTALS = heildarlaun í læstu uppgjöri. Þetta er prófað í `csv.test.ts` og `api.int.test.ts`.

| Dálkur | Merking |
| --- | --- |
| timabil | Tímabilslykill `YYYY-MM`: mánuðurinn sem tímabilið 25.–24. **hefst** í |
| stada_uppgjors | `locked` eða `draft` |
| starfsmadur_id, nafn, kennitala | Eins og skráð var við lokun |
| dagsetning, upphaf, lok | Vinnudagur og ISO-tími (UTC = íslenskur tími) |
| vinnulidur, tegund | T.d. „Vaktaálag 45% (helgi)“ / `weekend`, `salary`, `adjustment`. Vikuyfirvinna (aðeins ef kveikt er á `weeklyOvertimeHours` hjá fyrirtækinu; slökkt sjálfgefið) heldur nafni álagstímans: „Vaktaálag 45% (helgi) · yfirvinna“; dagvinnufólk utan 08–17: „Yfirvinna“ / `day_overtime`. Veikindi (greidd eins og unnin vakt) halda tegund og prósentu álagstímans með forskeytinu „Veikindi · “ (t.d. „Veikindi · Vaktaálag 33% (kvöld)“); `uppruni` er þá `absence:<id>` og klukkustundirnar eru ekki í unnum tímum SAMTALS-línunnar |
| alag_pct, yfirvinna | Álagsprósenta sem greidd er (0 á yfirvinnulínum, sem greiðast á yfirvinnutaxta); 1 ef yfirvinna |
| klst, taxti_kr, fjarhaed_kr | Magn, taxti og fjárhæð (2 aukastafir; tómt ef útreikning vantar) |
| taxtautgafa, taxtastada | T.d. `2026-04` / `verified` |
| kjaraskra_id, launaflokkur, threp, grunnur | Ráðningarkjör sem giltu: `minimum` eða `personal` |
| aaetlun | 1 ef áætlun (vakt í gangi eða drög) |
| uppruni | Uppruni og auðkenni stimplana, aðgreind með `|` |
| reiknivel | Útgáfa launavélar |

## Excel fyrir bókarann (.xlsx)

Vinnubókin sem bókarinn fær í hverjum mánuði, sú sama og eigandinn setti áður saman í höndunum. Hnappurinn „Sækja Excel“ á launavinnslusíðunni, við hliðina á CSV.

- Slóð: `GET /api/{slug}/payroll/export/xlsx?period=YYYY-MM[&draft=1]` (aðeins admin/owner). Án `draft=1` fæst aðeins **læst** tímabil, úr snapshotinu; drög eru merkt „DRÖG“ í blaðinu og skráarnafninu.
- Skráarnafn: `Timar_<Staður>_25.11.-24.12.2026.xlsx` (`_DROG` ef ekki læst). Nafn staðarins án íslenskra stafa og bila.
- Blaðið **Samantekt**: titill og staða í efstu línum, fyrirsögn í línu 4 (`Starfsmaður; Kennitala; Tegund; DV; 33%; 45%; 55%; 90%; Yfirvinna; Samtals klst; Brúttó kr alls skv. Tímaverði`), ein lína „Unnið“ á hvern starfsmann með unnum tímum eftir álagi og brúttólaunum kerfisins, og lína „Veikindi“ þar fyrir neðan ef veikindi voru skráð. `Samtals klst` og `SAMTALS`-línan eru Excel-formúlur (SUM) með útreiknuðu gildi, svo bókarinn getur breytt tölu og séð samtöluna breytast. Klukkustundir í tugabrotum með tveimur aukastöfum.
- Blaðið **Vaktir**: ein lína á hvern vaktdag og tegund (`Starfsmaður; Kennitala; Dagsetning; Vikudagur; Inn; Út; Klst; DV; 33%; 45%; 55%; 90%; Yfirvinna; Tegund; Athugasemd`). Vakt telst á þeim degi sem hún hefst, eins og í tímasamantektinni (`summarizeByDay`); inn/út eru fyrsta inn- og síðasta útstimplun dagsins og tvær vaktir sama dag fá athugasemd. Dagsetning er dagsetningarreitur (`dd.mm.yyyy`), síur á fyrirsögninni.
- Tölurnar koma úr sömu launalínum og uppgjörið (`summarizeLines`), svo samtalan í Excel er alltaf sú sama og í kerfinu. Nöfn eru skrifuð sem texti, aldrei túlkuð sem formúla. Prófað í `xlsx-export.test.ts`.
- Aðgerðaskrá: `payroll.export` með `format: "xlsx"`.

## Samantekt tíma eftir álagi (CSV)

Sömu dálkar og í tímaskýrslunni og hjá bókaranum: DV, 33%, 45%, 55%, 90% og yfirvinna.

- Slóð: `GET /api/{slug}/timesheets/export?period=YYYY-MM&uid=all|<uid>&view=summary`. Sami aðgangur og tímaskýrslan.
- Ein lína á hvern vaktdag (vakt telst á þeim degi sem hún hefst) og síðan `SAMTALS`-lína á hvern starfsmann: `timabil; nafn; kennitala; dagsetning; dv; alag_33; alag_45; alag_55; alag_90; yfirvinna; veikindi; samtals_klst; laun_kr`. Veikindi eru greidd eins og unnin vakt en talin í eigin dálki; álagsdálkarnir, yfirvinna og veikindi leggjast saman í `samtals_klst`.
- 45% nær yfir næturálag, helgarálag og helgidagaálag, sem eru sami taxtinn. Vikuyfirvinna og yfirvinna dagvinnufólks fara í `yfirvinna`, ekki í álagsdálkinn. `laun_kr` er autt ef einhver lína er óverðlögð.

## Skriftir (CSV)

Það sem starfsfólk skrifar á sig á barnum, til uppgjörs í launum. Bókarinn fær samtöluna; þetta er ekki dregið frá í launaútflutningnum.

- Slóð: `GET /api/{slug}/skriftir/export?period=YYYY-MM` (aðeins admin/owner). Sama kóðun og hér að ofan.
- Ein lína á hverja gildandi færslu, `timabil; nafn; kennitala; dagsetning; vara; verd_kr; skrad_af`, og síðan `SAMTALS`-lína á hvern starfsmann. Lagfærðar og fjarlægðar færslur eru ekki í skránni en sjást í kerfinu.

## Tímaskýrsla í Excel (CSV)

Hnappurinn „Sækja í Excel“ á tímaskýrslusíðunni. Þetta er ekki launaskjal, heldur yfirlit yfir unnar vaktir.

- Slóð: `GET /api/{slug}/timesheets/export?period=YYYY-MM&uid=all|<uid>`. Starfsmaður fær aðeins sínar eigin vaktir; aðra eða alla (`all`) þarf admin/owner.
- Sama kóðun og hér að ofan. Skráarnafn endar á `_DROG` ef tímabilið er ekki læst.
- Ein lína á hverja vakt: `Nafn; Kennitala; Dagsetning; Vikudagur; Inn; Út; Klst; Athugasemd`, og síðan `SAMTALS`-lína á hvern starfsmann.
- Vaktir eru settar saman úr launalínunum (`src/lib/payroll/timesheet-csv.ts`), svo klukkustundirnar eru alltaf þær sömu og í launaútreikningnum. Vakt sem nær yfir tímabilsmörk er klippt við mörkin, og vakt í gangi er merkt „Vakt í gangi (áætlun)“.

## dk Laun (launakerfi bókarans)

Skrá sem dk Laun les beint inn í launakeyrslu: **Laun → Launakeyrsla → Skráning tíma/launa → F5 Valmynd → Lesa úr CSV-skrá inn í launakeyrslu** (launakeyrslan þarf að vera til fyrst). Sniðið er það sem dk skjalfestir (desk.dk.is, „Lesa úr CSV-skrá inn í launakeyrslu“): ein lína á hvern starfsmann, dálkarnir `Kennitala; Deild; Nafn` og síðan einn dálkur á hvern launalið með **launaliðanúmerinu sem fyrirsögn** og einingunum (klukkustundum) í reitunum. Ekkert annað má vera í skránni.

- Slóð: `GET /api/{slug}/payroll/export/dk?period=YYYY-MM[&draft=1][&force=1][&enc=utf8|ansi]` (aðeins admin/owner). Án `draft=1` fæst aðeins læst tímabil. Hnappurinn „Sækja dk-skrá“ á launavinnslusíðunni.
- Vörpun: eigandinn skráir launaliðanúmer bókarans í Stillingum („Launakerfi bókarans: dk“) fyrir hvern lið: dagvinna, 33%, 45%, 55%, 90%, yfirvinna, veikindi í hverjum álagsflokki og skriftir, auk „Deild“. Sama númer á fleiri liðum leggur tímana saman í einn dálk. Liður án númers fer **ekki** í skrána; sé tími þar svarar endapunkturinn `409 dk_export_incomplete` með listanum (`unmapped`, `missingKennitala`) þar til kallað er með `force=1`. Engin vörpun → `409 dk_items_not_configured`.
- Innihald: klukkustundir úr sömu launalínum og uppgjörið (`summarizeLines`), tveir aukastafir með kommu; skriftir sem heil krónutala á frádráttarlið sem stilltur er með 1 kr á einingu. Mánaðarlaun, fastar viðbætur, leiðréttingar og orlof fara ekki í skrána — dk reiknar þau sjálft út frá launþegaskráningu.
- Kennitala er skrifuð sem 10 tölustafir án bandstriks; starfsmaður án gildrar kennitölu er skilinn eftir og nefndur. Nafn og deild fá `'` fremst byrji þau á formúlutákni.
- Kóðun: UTF-8 með BOM, `;` og tugabrot með kommu, CRLF (íslenskt Excel-CSV). dk-greinin tilgreinir hvorki skiltákn né kóðun; sýni dk skrítna stafi í nöfnum er `&enc=ansi` (Latin-1/Windows) til vara. Fyrsta innlestur hjá bókaranum staðfestir þetta.
- Aðgerðaskrá: `payroll.export.dk` með fjölda lína, dálkum, kóðun og hvort `force` var notað.
