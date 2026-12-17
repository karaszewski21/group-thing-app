# Scope Clarifications (Phase 2)

## TL;DR
Lista id trzymana w ciasteczku na całą domenę (gooo.pl + subdomeny organizacji) zamiast localStorage; ukryty h1 „Start” na /home; na stronie gościa karuzela pod powitaniem i kartą lokalizacji, przed „Ostatnio dodane rzeczy”; czyszczenie tylko przy „Wyloguj”; bez przycinania zniknięte id; „Wyczyść” od razu; szkielet podczas ładowania.

## Key Decisions
- C1: Lista w ciasteczku z `Domain=<apex>` (jak `auth_token`), czytana i pisana na każdym hoście; wylogowanie czyści je wszędzie — jedyna opcja, w której rzeczy organizacji (otwierane na `<slug>.gooo.pl`) trafiają do karuzeli. Koszt ~0,8 KB w każdym zapytaniu.
- I1: Ukryty (sr-only) h1 „Start” na /home; „Ostatnio oglądane” i „Ostatnio dodane” jako h2; aktualizacja 3 asercji w AppPage.test.tsx.
- I2: Strona gościa: karuzela pod hero i kartą lokalizacji, przed „Ostatnio dodane rzeczy”; zalogowany: na samej górze feedu.
- I3: Czyszczenie tylko przy jawnym „Wyloguj” (nie przy wygaśnięciu sesji ani 401).
- I4: Id rzeczy, których serwer nie zwraca, zostają; limit 20 je wypycha.
- I5: „Wyczyść” czyści od razu, bez potwierdzenia, bez ✕ na kartach.
- I6: Szkielet kart podczas ładowania, gdy są zapisane id; przy pustej liście nic.

## Open Questions / Risks
- Ciasteczko jest wysyłane z każdym zapytaniem do serwera (także backend/nginx) — rozmiar ~0,8 KB; /privacy zostaje bez zmian (decyzja z fazy 1).
- Na kompie współdzielonym bez wylogowania lista zostaje (zaakceptowane).
