# Konkurencja globalna: wydarzenia, swap party i platformy społeczności

## TL;DR
- Swap party / wymianki odzieży to żywy trend offline (GFX: setki wydarzeń; Vinokilo: ~500 wydarzeń od 2016; The Swap Club: kilka wydarzeń miesięcznie w Amsterdamie), ale organizatorzy używają **ogólnych narzędzi biletowych** (Luma, Eventbrite) + ręcznej obsługi punktów. Nie znaleziono platformy, która łączy zapisy na wydarzenie z **rezerwacją konkretnych rzeczy przed wydarzeniem**.
- Platformy grup i wydarzeń (Meetup, Heylo, Spond) dobrze obsługują kręgi, cykliczne spotkania, frekwencję i płatności — ale nie mają warstwy rzeczy.
- Wniosek: nasza kombinacja „krąg + terminy + rzeczy rezerwowane na termin/wydarzenie” leży w luce między tymi dwiema kategoriami. Ryzyko: obie strony mogą tę lukę domknąć (np. Heylo „Stores”, Trash Nothing lista wydarzeń).

## Key Decisions
- Meetup/Eventbrite/Heylo/Spond opisane jako konkurenci komponentu spotkań (D5–D8, D11), nie całego produktu.
- Poshmark Posh Parties dodane jako ciekawy wzorzec „wydarzenia wokół rzeczy” (wirtualne).

## Open Questions / Risks
- Ceny Meetup 2026 pochodzą z serwisów trzecich (oficjalnie zależne od kraju).
- Brak potwierdzonej obecności Vinokilo w Polsce w znalezionych źródłach (strona zwróciła 402).
- Swapping Chain — możliwe wycofanie z App Store (404 przy pobraniu 2026-12-10).

---

### Meetup
- URL: https://www.meetup.com — globalnie.
- Skala/ceny: Meetup+ 14,99 USD/mies. lub 129,99 USD/rok, standard organizatora 44,99 USD/mies. (tracker cen, sprawdzone 19.10.2026: https://recurdash.com/subscription-pricing/meetup); oficjalnie cena zależy od kraju (https://help.meetup.com/hc/en-us/articles/28677808413197); Meetup ogłosił zmianę cen po raz pierwszy od 2019 (https://www.meetup.com/blog/new-organizer-pricing-key-improvements/). Darmowy Starter: 1 grupa, 2 wydarzenia/mies. do 10 osób (źródło wtórne).
- D5 tak | D6 tak (cykliczne wydarzenia, RSVP) | D7 tak | D8 częściowo (Meetup Pro dla organizacji) | D11 **subskrypcja organizatora** | rzeczy: brak.
- Podobieństwo: średnie dla komponentu grup/terminów. Lekcja: płaci organizator, nie uczestnik — zgodne z naszym planem ORGANIZATION_BASIC.

### Eventbrite
- Darmowe wydarzenia bez opłat; płatne bilety 3,7% + 1,79 USD + 2,9% przetwarzania; Premium 69 USD/mies. (https://www.eventbrite.co.uk/organizer/pricing/; https://www.eventbrite.ca/help/en-ca/articles/193833/eventbrites-new-pricing-plans/).
- D7 tak (bilety) | D11 prowizja od biletów | brak grup i rzeczy. Używany przez The Swap Club i Freegle.

### Luma (lu.ma / luma.com)
- Platforma wydarzeń używana przez organizatorów swap party (The Swap Club, „Clothing Swap: Party Edition (20 spots)”: https://luma.com/theswap-1z16). Bilety z limitem miejsc; mechanika punktów poza platformą (QR, osobna aplikacja).
- Lekcja: swap party potrzebują limitu miejsc, limitu rzeczy na osobę, przechodzenia punktów — to obecnie robione ręcznie.

### Heylo
- URL: https://www.heylo.com — USA; platforma dla grup spotykających się na żywo.
- Funkcje: płatne wydarzenia, darowizny, składki członkowskie (miesięczne/roczne), „Stores”, lista uczestników; udział przez e-mail/web/aplikację bez instalacji; darmowa dla grup, prowizja od płatności, płatne plany (e-mail blasty, raporty) (https://www.heylo.com/help/payments; https://heylo.com/). App Store 4,9 z 192 ocen (dostęp 2026-12-10).
- D5 tak | D6 tak | D7 tak | D8 częściowo | D11 prowizja + plany | rzeczy: brak.
- Podobieństwo: średnie dla warstwy Kręgów/Organizacji. Lekcja: „brak obowiązkowej instalacji” jako argument — nasza aplikacja webowa ma tu przewagę naturalną.

### Spond (Norwegia)
- Darmowa aplikacja do drużyn/klubów: wydarzenia, frekwencja, płatności, zbiórki; przychód z opłat za płatności, zbiórek i (od 2025) partnerstw z markami; „1,4 mln użytkowników miesięcznie w UK” (https://help.spond.com/app/en/articles/270820-about-spond-brand-partnerships; https://help.spond.com/en/articles/25998-spond-is-free-to-download-and-use); Stripe: oczekiwane 200 mln EUR płatności w 2025, 270 mln EUR w 2026, 19 krajów (https://stripe.com/customers/spond — dane marketingowe).
- D5 tak | D6 tak (terminy, obecność) | D11 prowizja od płatności + reklamy marek | rzeczy: brak.
- Podobieństwo: średnie dla scenariuszy „zajęcia/drużyna” (patrz wcześniejsze badanie `2026-09-22-business-model-fit-recurring-groups`). Lekcja: model „darmowe dla organizatora, prowizja od płatności” zamiast subskrypcji.

### Global Fashion Exchange (GFX)
- Organizacja swap shopów (Nowy Jork/ONZ, Londyn, Lizbona, Dubaj, Praga, Kopenhaga i in.), kredyt za rzecz, zestaw DIY i ambasadorzy; współpraca z Big Swap Events przy The Good Clothes Show, Birmingham (09.2024: https://www.newsfilecorp.com/release/223480/...). Skala: „300+ wydarzeń na 5 kontynentach” (strona GFX, bez daty).
- D7 tak | D3 tak (kredyty na wydarzeniu) | D8 tak (organizacja + ambasadorzy) | narzędzie cyfrowe: brak własnej platformy.
- Podobieństwo: średnie (model wydarzenia). Szansa: GFX-like organizatorzy jako klienci Organizacji.

### Vinokilo (DE) — eventy vintage na wagę
- Start-up z Niemiec (2016), pop-upy z odzieżą vintage sprzedawaną na kilogramy, wstęp ~5 EUR, „prawie 500 wydarzeń w Europie od 2016”, głównie DE i IT; format mini-festiwalu (https://www.sumup.com/en-gb/business-guide/vinokilo-a-sustainable-business-thats-changing-the-way-we-shop/; https://creativesunite.eu/article/vinokilo-the-vintage-brand-that-became-a-sustainability-sensation-across-eu; https://www.iamexpat.de/lifestyle/expat-events-festivals/vinokilo-vintage-kilo-pop-store).
- D7 tak (sprzedażowe, nie wymiana) | D11 bilety + sprzedaż | Podobieństwo: niskie (handel B2C). Lekcja: wydarzenie jako doświadczenie (muzyka, lokalne firmy) przyciąga ludzi bardziej niż sam katalog.

### The Swap Club (Amsterdam)
- Opisany w `global-points-and-currency-models.md`. Cykliczne wydarzenia wymiany z portfelem punktów, limitami miejsc, edycjami tematycznymi; bilety przez Luma/Eventbrite. **Najbliższy offline'owy odpowiednik naszego modelu „termin + rzeczy + punkty”**.

### Poshmark Posh Parties (USA)
- Wirtualne, tematyczne „imprezy zakupowe” 4 razy dziennie; sprzedawcy udostępniają rzeczy pasujące do tematu, po imprezie „showroomy”; od 06.2024 Posh Party LIVE z 10 hostami i livestreamem (https://blog.poshmark.com/posh-party-101; https://prnewswire.com/news-releases/poshmark-launches-posh-party-live-...-302171321.html). Wcześniej lokalne małe wydarzenia dla retencji (Modern Retail, 11.2019: https://www.modernretail.co/platforms/how-poshmark-uses-small-local-events-to-drive-engagement-and-retention/).
- Lekcja: **wydarzenie jako rytm, który aktywizuje ofertę rzeczy** — sprzedawcy wystawiają „pod wydarzenie”. Nasze rezerwacje „pod termin/wydarzenie” to ten sam mechanizm w wersji lokalnej i darmowej.

### Swapping Chain (AU)
- Patrz `global-gift-and-swap-apps.md`. Jedyna znaleziona aplikacja, która deklaruje **grupy + stacjonarne swap meety + opłatę dla organizatora** — koncepcyjnie najbliższa nam w D5/D7/D11, ale bez śladów skali; możliwe wycofanie.

### Trash Nothing — wydarzenia
- Organizacje zgłaszają repair café, free markets, clothing swaps do ręcznej akceptacji (https://trashnothing.com/help/topic/about) — ogłoszenia, bez zapisów i rezerwacji rzeczy.

### Narzędzia ogólne (dla kontekstu)
- Przewodniki organizacji swap party (Vancouver toolkit: https://vancouver.ca/files/cov/free-swap-event-toolkit.pdf; Tower Hamlets) zalecają: zaproszenia 2 tygodnie wcześniej, limit 5–10 rzeczy na osobę, wcześniejsze oddanie rzeczy, bilety/tokeny wg liczby przyniesionych rzeczy, przekazanie resztek na cele charytatywne. Te reguły realizowane są dziś na papierze lub w arkuszach — potencjalne funkcje dla nas.
