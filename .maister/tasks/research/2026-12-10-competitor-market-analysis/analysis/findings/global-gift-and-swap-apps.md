# Konkurencja globalna: aplikacje do oddawania, wymiany i dzielenia się rzeczami

## TL;DR
- Rynek „gift economy” jest zdominowany przez sieci grupowe o dużej skali i prostym modelu: Buy Nothing (14 mln+ członków, 2026), Freecycle (~11–12 mln, ~5,3 tys. grup), Olio (5–10 mln), Trash Nothing (agregator Freecycle/Freegle). Żadna nie łączy oddawania z cyklicznymi spotkaniami, rezerwacją rzeczy na termin i punktami.
- Najbliżej naszego modelu „krąg + rzeczy” są: **Buy Nothing** (prywatne społeczności w płatnej subskrypcji, Ask/Give), **Freecycle Friends Circles** (prywatne kręgi znajomych z pożyczaniem) i **Swapping Chain** (grupy + swap meety, ale niszowe).
- Wymiana 1:1 istnieje głównie w aplikacjach odzieżowych (Vinted „swap”, Nuw, Communitique) — wąska kategoria, często z wysyłką, bez lokalnych spotkań.
- Monetyzacja w tej kategorii jest słaba: freemium (Buy Nothing, Olio, Geev), dobrowolne wpłaty + reklamy (Trash Nothing), darowizny (Freecycle/Freegle). Olio po kolejnej restrukturyzacji (12.2025) ma 41 osób i celuje w break-even w 2027.

## Key Decisions
- Vinted, Depop, FB Marketplace opisane tylko pod kątem modelu produktu i skali globalnej (reguła podziału PL/global z planu); obecność w PL opisuje gatherer `pl`.
- Freegle i Geev dodane spoza listy z briefu — to bezpośrednie analogi (Freegle: UK odłam Freecycle; Geev: Francja, oddawanie + waluta „bananów”).
- Liczby z serwisów agregujących (statystyki FB Marketplace) oznaczone jako niepewne.

## Open Questions / Risks
- Brak oficjalnych, aktualnych liczb dla Trash Nothing, Peerby, Nuw, Geev (użytkownicy) — tylko wskaźniki zastępcze.
- Status Nuw i Peerby w 2026 nie potwierdzony (strony bez dat).
- Liczby Buy Nothing różnią się między źródłami (13 mln vs 14 mln+; 128 tys. vs 245 tys. społeczności).

---

### Buy Nothing (Buy Nothing Project / BuyNothing app)
- URL / kraj / rynek: https://buynothingproject.org — USA, 50+ krajów.
- Status i skala: aktywna; „14 mln+ członków w 50+ krajach” (komunikat prasowy przy premierze Buy Nothing 3.0, 22.01.2026: https://www.prweb.com/releases/the-rise-of-the-gift-economy-buy-nothing-project-launches-new-platform-to-meet-surging-demand-302666108.html); strona docs podaje „13 M Neighbors, 245 K Communities” (https://docs.buynothingproject.org/, bez daty). Premiera 3.0 z problemami technicznymi, poprawki 29.01.2026 (https://buynothingproject.org/announcements/update-on-fixes-for-searching-sharing-and-tracking).
- Co robi: hiperlokalne oddawanie (Give), prośby (Ask) i posty wdzięczności (Gratitude) w społecznościach sąsiedzkich; aplikacja + nadal grupy na Facebooku.
- D1 tak | D2 nie | D3 nie | D4 częściowo (odznaka subskrybenta) | D5 tak (prywatne społeczności dla sąsiadów/pracy/szkoły/rodziny — tylko w subskrypcji) | D6 nie | D7 nie | D8 nie | D9 częściowo (posty Ask, zakładki) | D10 tak (promień 10/50 mil w subskrypcji, do 5 lokalizacji) | D11 freemium: subskrypcja „Sustaining Member” (App Store: 6,99 USD i 49,99 USD; ogłoszenie Pro 69,99 USD/rok, promocja 49,99 USD lub 4,99 USD/mies.) | D12 wszystkie | D13 USA + 50 krajów, 13–14 mln | D14 iOS/Android/web + FB.
- Funkcje płatne (https://help.buynothingproject.org/article/41-what-are-the-benefits-of-a-buy-nothing-subscription, dostęp 2026-12-10): podbijanie postów, 5 zapisanych lokalizacji, **prywatne społeczności**, czat grupowy, zakładki, tryb „Simmer/Flash” (czekanie 24 h vs pierwszy chętny), szerszy promień, odznaka.
- Model biznesowy: przez 10 lat darowizny, potem subskrypcja (https://help.buynothingproject.org/article/99-why-do-i-have-to-pay-shouldn-t-buy-nothing-be-free).
- Podobieństwo do nas: **średnie-wysokie** — prywatne kręgi + oddawanie + lokalność; brak spotkań, wymian, punktów, organizacji.
- Czego się nauczyć: monetyzacja „prywatnych społeczności” jako funkcji płatnej (analog naszych planów); tryb Simmer/Flash rozwiązuje problem „kto pierwszy”; hybryda aplikacja + FB łagodzi zimny start; ryzyko dużej migracji platformy (3.0).
- Źródła: powyższe URL, dostęp 2026-12-10.

### Freecycle (The Freecycle Network)
- URL / kraj / rynek: https://www.freecycle.org — USA (non-profit), 100+ krajów.
- Status i skala: aktywna; 11 022 137 członków w 5 355 grupach (12.2023, Wikipedia: https://en.wikipedia.org/wiki/The_Freecycle_Network); newswire „prawie 12 mln członków, 5 332 grupy” (bez daty, https://newswire.freecycle.org/category/about-us/).
- Co robi: grupy miejskie („Town groups”) prowadzone przez wolontariuszy-moderatorów; ogłoszenia Offer/Wanted. **Friends Circles**: prywatne, niezależne od geografii kręgi znajomych/rodziny z opcją „Lend/Borrow” (https://freecycle.helpscoutdocs.com/article/124-friends-circle; opisane w 2020: https://www.salon.com/2020/02/28/more-than-9-million-people-are-freecycling-instead-of-buying-new_partner/).
- D1 tak | D2 nie | D3 nie | D4 nie | D5 tak (Town groups + Friends Circles) | D6 nie | D7 nie | D8 nie (moderatorzy, nie konta organizacji) | D9 częściowo (posty Wanted) | D10 tak (grupy miejskie) | D11 darowizny/reklamy | D12 wszystkie | D13 ~11–12 mln, globalnie | D14 web + aplikacja.
- Podobieństwo: **średnie** — kręgi + oddawanie + pożyczanie, bez spotkań/punktów.
- Czego się nauczyć: model wolontariuszy-moderatorów skaluje się tanio; Friends Circles to precedens dla naszych prywatnych Kręgów.
- Źródła: powyższe, dostęp 2026-12-10.

### Freegle (UK)
- URL: https://www.ilovefreegle.org — Wielka Brytania; society/exempt charity (HMRC XT32865).
- Status i skala: aktywna; odłączyła się od Freecycle w 2009; 3 267 715 członków i 453 grupy (01.2021, Wikipedia: https://en.wikipedia.org/wiki/Freegle); samodeklaracja „4,5 mln+” (Eventbrite, bez daty). Raport zarządu 2024/25: 14 nowych grup, ostrzeżenie, że **liczba użytkowników i finansowanie spadną, jeśli nic się nie zmieni** (https://wiki.ilovefreegle.org/AGM_Board_Annual_Report_2025).
- D1 tak | D5 tak (grupy lokalne) | D9 częściowo (Wanted) | D11 darowizny, partnerstwa z samorządami (https://www.ilovefreegle.org/partnerships) | reszta nie.
- Podobieństwo: niskie-średnie. Lekcja: model B2G (rady hrabstw promują/finansują Freegle — np. Thurrock) jako kanał przychodu.

### Trash Nothing
- URL: https://trashnothing.com — globalny agregator/klient grup Freecycle, Freegle, ReUseIt i własnych grup (także „Poland”).
- Status i skala: aktywna (strona z 2026-11-20 wg snapshotu); „tysiące lokalnych grup” bez liczby członków (https://trashnothing.com/about).
- Co robi: Offers/Requests, wybór odbiorcy przez dającego, odbiór „z ganku/krawężnika”; filtr odległości, ukrywanie oddanych. **Wydarzenia**: organizacje mogą zgłaszać do supportu wydarzenia typu repair café, „free markets”, clothing swaps — ręcznie weryfikowane (https://trashnothing.com/help/topic/about). Publiczne REST API.
- D1 tak | D2 nie | D3 nie | D4 częściowo (gwiazdki „Supporter”) | D5 tak (grupy) | D6 nie | D7 częściowo (lista wydarzeń, bez zapisów/rezerwacji) | D8 nie | D9 częściowo (Requests) | D10 tak | D11 reklamy + dobrowolne wpłaty (bez reklam dla wpłacających), Open Collective | D12 wszystkie | D13 globalnie | D14 web + Android + iOS.
- Podobieństwo: średnie. Lekcja: agregacja istniejących grup (zamiast budowy od zera) rozwiązuje zimny start.

### Olio
- URL: https://olioapp.com — Londyn (2015), globalnie.
- Status i skala: aktywna, ale w trudnej sytuacji. „5 mln użytkowników” (BusinessGreen, raport z rundą 43 mln USD: https://www.businessgreen.com/news/4036960/olio-usd43m-boost-food-waste-busting-vision); ~7 mln zarejestrowanych (05.2023, Wikipedia); sama firma: „10 mln Olio-ers” i **restrukturyzacja w 12.2025 → zespół 41 osób, break-even celowany na 2027** (https://olioapp.com/en/olio-updates/february-2026-community-update/, 02.2026). Food Waste Heroes ~150 tys. wolontariuszy (07.2025: https://olioapp.com/business/2025/07/16/looking-back-at-10-years-of-olio-and-120-million-meals-rescued/). Finansowanie łącznie ~51,2 mln USD w 4 rundach (Tracxn).
- Co robi: dzielenie się jedzeniem i rzeczami (non-food), sekcja Wanted (tylko konkretne prośby non-food: https://help.olioapp.com/en/articles/12240702-wanted), program B2B odbioru nadwyżek ze sklepów (Tesco, Iceland, Lidl GB).
- D1 tak | D2 nie | D3 nie | D4 częściowo | D5 nie | D6 nie | D7 nie | D8 częściowo (partnerzy B2B) | D9 tak (Wanted) | D10 tak | D11 subskrypcja (App Store 6,99/13,99 USD rocznie) + opłaty od firm za program FWH | D12 głównie żywność + rzeczy | D13 globalnie | D14 aplikacja mobilna.
- Podobieństwo: niskie-średnie (rdzeń to żywność). Lekcja: nawet duża baza użytkowników nie gwarantuje rentowności C2C — przychód pochodzi z B2B.

### Geev (Francja)
- URL: https://www.geev.com — Bordeaux, Francja.
- Status i skala: aktywna; „15 mln darów w 5 lat” (deklaracja: https://www.lejournaldesentreprises.com/breve/geev-revendique-15-millions-de-dons-geres-en-cinq-ans-1964676).
- Co robi: oddawanie rzeczy i jedzenia; **waluta „bananów”** odnawiana co 9 h, limit rośnie z liczbą oddanych rzeczy (https://www.clubic.com/telecharger-fiche434730-geev.html); Geev Plus 9,99 EUR/mies. lub 39,99 EUR/rok, pakiet 3 bananów 1,99 EUR; w Plus: umawianie spotkań z czatu, wyróżnianie ogłoszeń, liczba wyświetleń (App Store FR: https://apps.apple.com/FR/app/id1165633060).
- D1 tak | D3 tak (banany jako limit popytu) | D4 częściowo | D9 częściowo | D10 tak | D11 subskrypcja + mikropłatności | reszta nie.
- Podobieństwo: średnie w D3 — punkty jako mechanizm sprawiedliwego rozdziału darów. Krytyka: część ogłoszeń tylko dla płacących (opinie Dealabs/Trustpilot) — ryzyko wizerunkowe „płacenia za darmowe”.

### Nextdoor
- URL: https://about.nextdoor.com — USA, notowana (NXDR).
- Status i skala: Q4 2025 platform WAU 21,0 mln (−5% r/r); przychód 2025 258 mln USD (+4%), strata netto 54 mln USD (https://www.businesswire.com/news/home/20260218233855/en/nextdoor-reports-fourth-quarter-and-full-year-2025-results/, 18.02.2026).
- Co robi: sąsiedzka sieć społecznościowa z działem „For Sale & Free”, grupami i wydarzeniami; przychód z reklam lokalnych.
- D1 tak | D5 tak (grupy sąsiedzkie) | D7 częściowo (wydarzenia) | D10 tak (weryfikacja adresu) | D11 reklamy | D13 USA i kilka krajów.
- Podobieństwo: niskie. Lekcja: spadek WAU pokazuje, że ogólna „sąsiedzka” sieć słabnie — wąski, użyteczny przypadek użycia może utrzymać zaangażowanie lepiej.

### Facebook Marketplace / Facebook Groups
- Skala: Marketplace ~1,1–1,2 mld użytkowników mies. (szacunki wtórne 2025: https://www.sci-tech-today.com/stats/facebook-marketplace-statistics/, https://sqmagazine.co.uk/facebook-marketplace-statistics/); ostatnia oficjalna liczba Meta: >1 mld (2021). Liczby niepewne.
- Co robi: ogłoszenia (w tym „za darmo”), grupy (w tym Buy Nothing, „swap” i lokalne), wydarzenia FB. To de facto główny substytut: grupa FB + wydarzenie FB + posty = nasza funkcjonalność „ręcznie”.
- D1 tak | D2 nieformalnie | D5 tak | D7 tak (wydarzenia, bez rezerwacji rzeczy) | D9 nie | D10 tak | D11 reklamy, opłaty przy wysyłce | D14 FB.
- Podobieństwo: **funkcjonalny substytut**. Słabości: brak struktury (rezerwacje, kto co przynosi, statusy), chaos postów, brak powiązania rzeczy z wydarzeniem.

### Gumtree Freebies (UK)
- Dział „Freebies” podzielony lokalizacjami; np. Anglia ~3 489 ogłoszeń, Londyn 675 (snapshot, https://www.gumtree.com/for-sale/freebies/uk/england, dostęp 2026-12-10). Tylko odbiór osobisty. Podobieństwo: niskie (kategoria w portalu ogłoszeniowym, analog OLX „Oddam za darmo”).

### Vinted (model produktu)
- Wyniki 2025: GMV 10,8 mld EUR, przychód 1,1 mld EUR (+38%), skorygowana EBITDA 151 mln EUR, 25 krajów, wejście do USA w 01.2026 (https://fashionunited.com/news/business/vinted-reaches-1-1-billion-euros-in-revenue-for-2025-accepting-a-strategic-drop-in-profits/2026040971654, 09.04.2026).
- Model: C2C sprzedaż z wysyłką; opłata „ochrona kupującego” po stronie kupującego; funkcja wymiany (oba przedmioty oznaczone „do wymiany”) opisana w nieoficjalnym przewodniku bez daty (https://www.zipsale.co.uk/blog/how-to-swap-on-vinted) — **aktualny status wymiany nie zweryfikowany**. Kleiderkreisel/Mamikreisel (DE) zmigrowane do Vinted (OMR, 2020: https://omr.com/en/vinted-bold-move/).
- D1 nie | D2 częściowo | D11 prowizja kupującego, wyróżnienia | D12 głównie odzież (rozszerzanie kategorii) | D14 aplikacja + web.
- Podobieństwo: niskie (sprzedaż wysyłkowa), ale wyznacza oczekiwania UX i zaufania.

### Depop (model produktu)
- Na 31.12.2025: ~7 mln aktywnych kupujących (~90% poniżej 34 lat), 3 mln+ sprzedawców, ~1 mld USD GMS w 2025; eBay kupuje od Etsy za 1,2 mld USD (Etsy zapłaciło 1,62 mld USD w 2021) (https://techcrunch.com/2026/02/18/etsy-sells-secondhand-clothing-marketplace-depop-to-ebay-for-1-2b/).
- Podobieństwo: niskie. Lekcja: konsolidacja — duzi gracze resale skupują się nawzajem; segment młodych (Gen Z) kluczowy dla odzieży.

### Library of Things (UK)
- URL: https://www.libraryofthings.co.uk — Londyn; „steward-owned”, mission-locked.
- Status i skala: 17–20+ lokalizacji w Londynie (strony gmin 2025: https://news.camden.gov.uk/swiss-cottage-welcomes-the-library-of-things/ — 11.2025, 30+ przedmiotów od 1 GBP/dzień); H&F: mieszkańcy zaoszczędzili 170 tys. GBP (08.2025: https://www.lbhf.gov.uk/news/2025/08/borrow-dont-buy-library-things-helps-residents-save-ps170000).
- Co robi: samoobsługowe kioski/szafki z narzędziami do wypożyczenia za opłatą; licencjonowanie technologii; partnerstwa z gminami i markami (Bosch, Kärcher).
- D1 nie | D3 nie | D5 nie | D8 tak (partnerzy-społeczności, gminy) | D10 tak | D11 opłata za wypożyczenie + B2G + licencje | D12 narzędzia/AGD.
- Podobieństwo: niskie. Lekcja: **B2G (gminy) finansuje infrastrukturę współdzielenia** — kanał dla naszych Organizacji.

### Peerby (NL)
- URL: https://www.peerby.com — Amsterdam (ok. 2011).
- Historia: P2P pożyczanie, potem Peerby Go (wynajem), crowdfunding 2 mln EUR; trudności finansowe i restrukturyzacja 2017/2018, pivot 2019; później 2,3 mln EUR jako „circular sharing scale-up”, eksperymenty z dostawą za opłatą (https://fi.co/insight/peerby-future-of-the-sharing-economy; https://www.sharetribe.com/academy/rinse-and-repeat-an-interview-with-daan-weddepohl). Strona obecnie: „rent goods from neighbors” — **status działalności 2026 nie zweryfikowany**.
- Podobieństwo: niskie. Lekcja: darmowe pożyczanie nie generuje przychodu; przejście na wynajem/dostawę zmienia produkt.

### Nuw (IE/UK) — wymiana odzieży
- Aplikacja tylko mobilna (https://www.nlwa.gov.uk/article/downloading-nuw-clothes-swapping-app); ekspansja UK/IE 2020 (https://fashionunited.uk/news/retail/nuw-launches-app-across-the-uk-and-ireland/2020091550898); 50 tys. wrzuconych rzeczy, 36 tys. wymienionych (Fast Company, historyczne); mechanika monet — patrz `global-points-and-currency-models.md`. **Status 2026 nie zweryfikowany** (najnowsze źródło 2023: https://limerickpost.ie/2023/04/10/aisling-finds-a-nuw-way-to-shop).

### Communitique (USA) — lokalna wymiana odzieży
- App Store, Communitique LLC, v1.0 z 04.09.2025; wymiana lokalna z odbiorem osobistym, znajomi/sąsiedzi, tracker CO2, „sustainability score”, lokalny ranking; brak ocen (za mało recenzji) (https://apps.apple.com/lt/app/communitique/id6741780261, dostęp 2026-12-10).
- D2 tak | D4 tak (wynik, ranking) | D5 częściowo (znajomi) | D10 tak | reszta nie. Podobieństwo: niskie-średnie; mała skala.

### Swapping Chain (AU) — „Swapchain” z briefu
- Nazwa „Swapchain” nie znaleziona; najbliższe: **Swapping Chain** (SWAPU PTY LTD), Product Hunt 28.11.2023 (https://www.producthunt.com/products/swapping-chain). App Store: tworzenie stacjonarnych „live Swap Meet Events” lub online swap meetów, grupy (kluby kolekcjonerów, samochodowe), opłata dla organizatora grupy za każdą znalezioną wymianę, dostawa przez partnera (opis z wyników wyszukiwania; strona App Store zwróciła 404 przy pobraniu 2026-12-10 — **możliwe wycofanie aplikacji**).
- D2 tak | D5 tak | D7 tak | D11 opłata od wymiany dla organizatora | Podobieństwo: **średnie-wysokie koncepcyjnie** (grupy + wydarzenia wymiany + monetyzacja organizatora), ale brak śladów skali.

### Nazwy z briefu niezweryfikowane / odrzucone
- **Swapsity** — nie znaleziono (wyniki zwracają Swapila, Swopster, Fraded, Swap Society). Status: nie zweryfikowano.
- **Hapi** — nie znaleziono aplikacji wymiany o tej nazwie. Status: nie zweryfikowano.
- **Nifty Thrifty / NiftyThrifty** — istniał: brooklyński sklep vintage z flash sales i członkostwem, 2 mln USD w 2012 (https://techcrunch.com/2012/08/24/niftythrifty-raises-2-million-from-tribeca-venture-partners-others); Dealroom: zamknięty. To nie aplikacja wymiany — nieistotny konkurent.
- **Swopped** — brytyjska aplikacja wymiany ubrań, wg bloga zamknięta w 2022 (https://robertastylelee.co.uk/3-of-the-best-clothes-swapping-apps-websites-in-the-uk); pojedyncze źródło.
