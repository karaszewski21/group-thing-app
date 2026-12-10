# Trendy: modele monetyzacji platform oddawania i wymiany

## TL;DR
- **Pieniądze w kategorii zarabia sprzedaż, nie oddawanie**: Vinted (prowizja kupującego „Buyer Protection”, 813,4 mln euro przychodu i 76,7 mln euro zysku w 2024 r.) i Nextdoor (reklamy, 247,3 mln USD przychodu, wciąż strata 98,1 mln USD w 2024 r.).
- Platformy czysto darowe (Olio, Freegle, Freecycle, Trash Nothing) **nie utrzymują się z użytkowników**: Olio — główny przychód to B2B (Food Waste Heroes), który pokrywał tylko ok. 30% kosztów, resztę inwestorzy; Freegle — wolontariat i integracje bezpłatne dla rad/zarządców.
- Najbliższy analog naszych planów Organizacji: **Meetup — subskrypcja organizatora** (standard do 3 grup, Pro bez limitu, cena zależna od kraju, billing per grupa).
- Nowe europejskie odpowiedniki (Loopami IT, Givore ES — darmowe, lokalne, z punktami/poziomami) są **bez modelu przychodowego** i mają małą skalę (setki–kilkanaście tysięcy użytkowników).

## Key Decisions
- Dla naszej aplikacji realistyczne modele to: (1) **subskrypcja Organizacji** (już w kodzie: plany USER/ORGANIZATION_BASIC), (2) **licencja/usługa B2G dla gmin** (re-butik, giełdy wymiany — finansowalne z programów publicznych), (3) granty; prowizje transakcyjne nie pasują do bezgotówkowego rdzenia.
- Reklamy lokalne (model Nextdoor) wymagają skali kilkudziesięciu mln WAU przy ARPU ~5 USD/rok — nieosiągalne w niszy PL; odrzucone jako główny model.

## Open Questions / Risks
- Brak publicznych cenników licencji B2G platform ponownego użycia (Freegle, Warp-It) — nie wiadomo, ile gminy realnie płacą.
- Olio: odsetki pokrycia kosztów z help center bez daty — mogą być nieaktualne.
- Trash Nothing / Freecycle — nie udało się potwierdzić źródeł finansowania (strony niepobrane); gatherer `global` może to uzupełnić.
- Płatne terminy z linkiem zewnętrznym (bez płatności w platformie) nie dają prowizji — to funkcja, nie model przychodu.

---

## 1. Prowizje transakcyjne (resale)

### Finding 1.1: Vinted — opłata kupującego, sprzedawca nie płaci
**Źródła**: Vinted newsroom (wyniki 2024, IV 2025) — https://company.vinted.com/newsroom/Vinted-delivers-strong-profitable-growth-while-investing ; FashionUnited 29.04.2025 — https://fashionunited.com/news/business/vinteds-parent-company-sees-profit-soar-by-330-percent/2025042965713 ; cennik — https://www.vinted.com/pricelist ; https://www.vinted.co.uk/pricelist ; pomoc — https://www.vinted.com/help/342 ; https://www.vinted.com/help/1653
**Dowód**: przychód grupy 2024: 813,4 mln euro (+36%, 2023: 596,3 mln); zysk netto 76,7 mln euro (2023: 17,8 mln); przychód głównie z opłat transakcyjnych i reklam; „Buyer Protection fee” (przemianowywana na „Vinted fee”): USA 0,70 USD + 5% ceny; UK zwykle 3–8% + 0,30–0,80 GBP; „no selling fees on Vinted”; londyński Trading Standards uznał elementy polityki za nieuczciwe.
**Kontekst**: model działa tylko przy przepływie pieniędzy. W naszym modelu POINTS (waluta wewnętrzna) nie ma pieniędzy → brak bazy prowizji.
**Pewność**: Wysoka (90%).

## 2. Reklama lokalna

### Finding 2.1: Nextdoor — reklamy, ARPU 5,48 USD/rok, nadal strata
**Źródła**: Nextdoor, „Fourth Quarter and Full Year 2024 Results” — https://about.nextdoor.com/press-releases/nextdoor-reports-fourth-quarter-and-full-year-2024-results ; 10-K FY2024 — https://www.sec.gov/Archives/edgar/data/1846069/000184606925000017/kind-20241231.htm
**Dowód**: przychód 2024: 247,3 mln USD (+13%); strata netto 98,1 mln USD; „generates revenue primarily from advertising”; ARPU roczne 5,48 USD; WAU 45,9 mln (IV kw. 2024).
**Kontekst**: nawet przy ~46 mln aktywnych tygodniowo reklama lokalna nie daje rentowności — dla polskiej niszy nierealne jako główny model.
**Pewność**: Wysoka (95%) — sprawozdania SEC.

## 3. Freemium + B2B (platformy darowe)

### Finding 3.1: Olio — przychód z B2B redystrybucji nadwyżek, subskrypcja użytkownika marginalna
**Źródła**: Olio Help Center, „How does Olio make money?” — https://help.olioapp.com:443/article/82-how-are-you-making-money ; „Olio Partnerships” — https://help.olioapp.com/article/469-olio-partnerships ; Olio blog 16.07.2025 — https://olioapp.com/business/2025/07/16/looking-back-at-10-years-of-olio-and-120-million-meals-rescued/ ; TechCrunch 11.07.2018 (historyczne) — https://techcrunch.com/2018/07/11/olio/
**Dowód**: program Food Waste Heroes (opłaty od firm za odbiór nadwyżek) — „covers around 30% of our monthly costs”, lukę pokrywają rundy inwestorskie; dodatkowe funkcje za „small subscription fee”; merch i granty — minimalne. W 2025 r. Olio opisuje się jako „B2B surplus food redistribution and discounting service”.
**Kontekst**: nawet lider gift economy pivotuje do B2B — darowy rdzeń konsumencki nie finansuje się sam. Dla nas analog B2B: płatne konto Organizacji / gminy.
**Pewność**: Średnia (70%) — daty stron help center niepewne.

### Finding 3.2: Freegle (UK) — wolontariat, współpraca z radami i zarządcami mieszkań bez opłat
**Źródło**: Freegle, „Freegle Focus: Social Housing” — https://councils.ilovefreegle.org/freegle-focus-social-housing/ ; materiał dla rad — https://www.ilovefreegle.org/councils/SocialHousing.pdf
**Dowód**: ponad 3,6 mln członków w >460 lokalnych społecznościach; integracja z systemem zarządcy Rubixx (2021) „could be easily replicated at no cost”; toolkit dla rad; przykład: grupy Wandsworth i Richmond — 149 t odpadów wielkogabarytowych przekierowanych w 12 mies., oszczędność 17 880–23 840 GBP kosztów utylizacji.
**Kontekst**: **argument kosztowy dla gminy** (tony × stawka utylizacji) to sprawdzony język rozmowy z samorządem. Brak jawnych opłat licencyjnych.
**Pewność**: Średnia (70%).

### Finding 3.3: Rady/gminy zwykle **odsyłają** do istniejących aplikacji zamiast je kupować
**Źródła**: Hackney — https://hackney.gov.uk/reduce-reuse-and-repair/ ; Newcastle-under-Lyme — https://www.newcastle-staffs.gov.uk/waste/reducing-waste-home/11 ; Toronto — https://www.toronto.ca/services-payments/recycling-organics-garbage/waste-management/working-toward-a-circular-economy/material-exchange-directory/ ; Parramatta (Warp-It, model subskrypcyjny) — https://www.cityofparramatta.nsw.gov.au/environment/educational-programs/warp-it-online-platform
**Dowód**: Hackney linkuje do Ferris i OLIO; Newcastle — do Freegle i Olio; Toronto — katalog z Trash Nothing, Freecycle, Bunz; Warp-It — platforma subskrypcyjna dla instytucji (redystrybucja mebli/sprzętu).
**Kontekst**: B2G „licencja” jest trudna — darmowe alternatywy istnieją. Wartość dla gminy musi wykraczać poza „tablicę ogłoszeń”: organizacja cyklicznych giełd, re-butik z ewidencją, raporty ton, subdomena/marka gminy (mamy subdomeny Organizacji).
**Pewność**: Średnia (70%).

## 4. Subskrypcja organizatora (najbliższy analog planów Organizacji)

### Finding 4.1: Meetup — płaci organizator, nie uczestnik
**Źródła**: Meetup Help Center — https://help.meetup.com/hc/en-us/articles/360001620472 ; blog „New Organizer pricing” — https://www.meetup.com/blog/new-organizer-pricing-key-improvements/ ; The Events Calendar (17.10.2025) — https://theeventscalendar.com/blog/tips/meetups-changes-and-what-you-can-do-about-them/
**Dowód**: standardowa subskrypcja organizatora — do 3 grup; Pro — nieograniczona liczba grup, billing za każdą grupę, 7-dniowy trial do 20 grup; ceny zależne od lokalizacji; zmiana cennika od 6.06.2024; doniesienie (niepotwierdzone) o obniżce do 2 USD/mies. w 2025 r.
**Kontekst**: nasz plan ORGANIZATION_BASIC (10 grup / 5 wyróżnień / 10 scen) odpowiada logice „limit grup per plan”. Presja cenowa w kategorii (Meetup obniża ceny) sugeruje niskie progi cenowe.
**Pewność**: Średnia (70%) — konkretne ceny niepotwierdzone.

## 5. Nowe europejskie platformy lokalne (bez monetyzacji)

### Finding 5.1: Loopami (Mediolan) i Givore (Walencja) — darmowe, lokalne, wczesna skala
**Źródła**: EU Circular Economy Platform — Loopami: https://circulareconomy.europa.eu/platform/en/good-practices/loopami-local-communities-giving-lending-and-exchanging-objects ; Givore: https://circulareconomy.europa.eu/platform/fr/node/10577 (dostęp 2026-12-10)
**Dowód**: Loopami — „pętle” lokalne z administratorami (dzielnice, bloki, szkoły, stowarzyszenia), oddaj/pożycz/wymień/prośby, „not a sales marketplace”, finansowanie prywatne, pilotaż Dergano (Mediolan) VII 2026–X 2027, >50 rodzin, 227 aktywnych użytkowników (31.08–27.09.2026). Givore — mapa, alerty, czat, **punkty, poziomy i nagrody**, finansowanie prywatne, >17 000 użytkowników (XI 2026), 12 004 w Hiszpanii, >3 600 rzeczy do ponownego użycia (X 2026).
**Kontekst**: Loopami jest koncepcyjnie bardzo bliski naszym Kręgom (zamknięte grupy z administratorem), Givore — naszym punktom/reputacji. Żadne nie ma spotkań cyklicznych ani modelu dla Organizacji. Do przekazania gathererowi `global` jako potencjalni bezpośredni konkurenci.
**Pewność**: Średnia (70%) — strony KE z niespójną datą publikacji.

## 6. Mapa modeli i ocena dopasowania

| Model | Przykład | Dowód skali | Pasuje do nas? |
|---|---|---|---|
| Prowizja od transakcji | Vinted | 813 mln euro (2024) | Nie — rdzeń bezgotówkowy; ew. tylko przy przyszłych płatnościach za terminy w platformie |
| Reklama lokalna | Nextdoor | 247 mln USD, strata | Nie jako główny — wymaga ogromnej skali |
| Freemium użytkownika | Olio (subskrypcja) | marginalne | Słabo — użytkownicy darowi nie płacą |
| B2B (firmy płacą za obieg) | Olio Food Waste Heroes | ~30% kosztów | Częściowo — CSR/nadwyżki marek (ESPR) dla NGO |
| Subskrypcja organizatora | Meetup | standard/Pro, per grupa | **Tak** — plany Organizacji już w kodzie |
| Licencja/usługa dla gminy | Warp-It, Freegle (bezpłatnie) | brak cen | **Tak, z ryzykiem** — finansowanie z NFOŚiGW/FEnIKS/WFOŚiGW, ale darmowe alternatywy |
| Granty/darowizny | Freegle, Loopami, Givore | małe, nieregularne | Uzupełniająco — start i pilotaże |
