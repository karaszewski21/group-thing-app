# Narzędzia organizatorów w Polsce: zapisy, wydarzenia, społeczności

## TL;DR
- Organizatorzy wymianek i spotkań w PL używają głównie **wydarzeń i grup na Facebooku** (SWAP Wrocław: zapisy przez wydarzenie FB od 2013) oraz kalendarzy miejskich (PIK Warszawa, wroclaw.pl, krakow.pl ekokalendarz).
- Do cyklicznych zajęć z zapisami istnieją polskie systemy rezerwacji (np. **Fitssey** — grafik, lista zapisów, obecność, karnety, płatności), a do wydarzeń społecznościowych **Meetup** i **Luma** — żadne nie obsługuje rzeczy.
- Żadne znalezione narzędzie nie łączy „zapis na termin” z „co kto przyniesie / rezerwacja rzeczy na spotkanie” — to jest nasz unikalny styk (D6+D7 × D1/D2).

## Key Decisions
- Narzędzia zapisów opisane skrótowo (tylko D6/D7/D8/D11), bo są substytutem jednej warstwy naszego produktu, a nie całości.
- Evenea, Biletyna, Calendesk — **nie zweryfikowano** (brak wyników o tych platformach w wyszukiwaniu 2026-12-10); eBilet znaleziony jako kanał ogłaszania wydarzeń „wstęp wolny”.

## Open Questions / Risks
- Brak danych o udziale poszczególnych narzędzi wśród organizatorów wymianek (brak badań; wnioski z pojedynczych przykładów).
- Google Forms / Messenger / WhatsApp jako narzędzia zapisów — powszechnie używane, ale bez źródła liczbowego.

---

### Facebook — wydarzenia i grupy
- Rola: domyślny kanał zapowiedzi i zapisów wymianek; pierwszy SWAP Wrocław — ok. 200 zapisów na wydarzeniu FB, ok. 50 uczestników (https://www.wroclaw.pl/dla-mieszkanca/swap-wroclaw-we-wrzesniu, 2014). Artykuły o swap clothing wskazują, że lokalne wydarzenia ogłasza się w grupach FB (fashionbiznes.pl).
- D5 tak | D6 częściowo (wydarzenia cykliczne ręcznie) | D7 tak | D8 tak (strony) | D1/D2 tylko postami | D11 brak (dla organizatorów darmowe) | D14 FB.
- Podobieństwo: wysokie jako substytut; słabości — brak rezerwacji rzeczy, brak listy rzeczy wydarzenia, brak frekwencji.

### Fitssey (system zapisów na zajęcia, polski)
- URL: https://fitssey.com/features/group-classes — grafik na żywo, lista zapisów, sprawdzanie obecności, lista rezerwowa, automatyczne odwołanie przy zbyt małej liczbie osób, karnety/wejściówki, płatności (karta, BLIK/przelew, Google/Apple Pay), aplikacja klienta PL/EN (dostęp 2026-12-10).
- D6 tak (pełne: frekwencja, karnety) | D8 tak (konto studia) | D11 tak (subskrypcja SaaS dla studia — cennik nie zweryfikowano) | D1–D4, D9 nie | D14 web + aplikacja.
- Podobieństwo: średnie w warstwie „Kręgi + terminy + płatne terminy + obecność”; brak rzeczy. Nasze płatne terminy (link zewnętrzny) są uboższe niż ich płatności w platformie.

### Meetup i Luma (społeczności i wydarzenia)
- Meetup w Warszawie — duże grupy głównie technologiczne (Allegro Tech ~7,1 tys., Stacja IT ~6,7 tys. członków — zrzuty stron meetup.com bez daty); https://www.meetup.com/find/pl--warsaw/ . Luma — kalendarz wydarzeń Warszawy: https://luma.com/warsaw?locale=pl.
- D5 tak | D6 tak | D7 tak | D8 częściowo | D11 subskrypcja organizatora (Meetup) | rzeczy: nie.
- Podobieństwo: średnie w warstwie grup/spotkań; w PL niszowe poza IT.

### Kalendarze miejskie i bileterie
- PIK Warszawa (pik.warszawa.pl), wroclaw.pl/go/wydarzenia, krakow.pl ekokalendarz — ogłaszają wymianki; eBilet — sekcja „wstęp wolny” (https://www.ebilet.pl/now/tag/wstep-wolny/).
- Rola: zasięg/odkrywanie, nie zarządzanie; potencjalny kanał dystrybucji dla wydarzeń z gooo.pl (link do strony wydarzenia z listą rzeczy).

### Wniosek dla porównania
- W PL organizator wymianki składa dziś: wydarzenie FB (zapisy) + grupę FB (posty z rzeczami) + ewentualnie formularz. Nasz produkt łączy to w jedno (Krąg → termin/wydarzenie → lista rzeczy uczestników → rezerwacja przed spotkaniem → potwierdzenie przekazania → punkty za obecność). Nie znaleziono polskiego ani zagranicznego narzędzia działającego w PL, które to robi (pewność: średnio-wysoka dla PL; globalnie weryfikuje gatherer `global`).
