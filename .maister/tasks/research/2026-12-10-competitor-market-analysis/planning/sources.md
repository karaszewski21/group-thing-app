# Źródła badania: konkurencja i przewaga rynkowa

## TL;DR
Źródła wewnętrzne (zweryfikowane w repozytorium) do profilu produktu oraz lista źródeł zewnętrznych (strony produktów, sklepy z aplikacjami, prasa, raporty, akty prawne) dla konkurencji PL/global i trendów. Ścieżki wewnętrzne względne do katalogu repozytorium `C:\Users\karas\Desktop\swaptime\group-thing-app`.

## Open Questions / Risks
- URL-e zewnętrzne to punkty startowe — gatherery mają je zweryfikować i podać datę dostępu; część nazw z briefu (Swapchain, Hapi, Swopped, Nifty Thrifty) może nie istnieć.
- `.env` nie jest źródłem — zawiera sekrety, nie czytać.

## Codebase Sources (gatherer `product`)

### Katalogi (zweryfikowane)
- `src/backend/app/groups/` — Kręgi, terminy, frekwencja, płatne terminy, propozycje wymian
- `src/backend/app/events/` — wydarzenia jednorazowe z rezerwacją rzeczy
- `src/backend/app/inventory/` — rzeczy, rezerwacje, ledger przekazań
- `src/backend/app/wants/` + `src/matcher/` — „Szukam”, dopasowanie MATCH/SUGGESTION/SIMILAR
- `src/backend/app/embeddings/` — semantyczne dopasowanie (polski model embeddingów)
- `src/backend/app/points/` — punkty, reputacja, oferty za punkty
- `src/backend/app/plans/` — plany USER / ORGANIZATION_BASIC
- `src/backend/app/organizations/` — Organizacje, subdomeny
- `src/backend/app/scenes/` — sceny grup
- `src/backend/app/search/`, `src/backend/app/pages/` — wyszukiwarka, strony publiczne właścicieli
- `src/backend/app/families/`, `messaging/`, `moderation/`, `locations/`, `category/`, `media/`, `email/`, `notifications/`, `auth/`, `oauth2/`, `plugin/`
- `src/frontend/src/features/` — m.in. `landing`, `home`, `points`, `wanted`, `meetings`, `events`, `groups`, `owner-page`, `scenes`, `search`, `product`, `family`, `messages`

### Kluczowe pliki
- `src/backend/app/*/router.py` — powierzchnia API = lista funkcji
- `src/backend/app/core/authorization_matrix.py` — wszystkie trasy i role
- `src/backend/app/plans/service.py`, `src/backend/app/plans/models.py` — limity planów
- `src/backend/app/points/infrastructure/ledger.py` — reguły punktów
- `src/frontend/src/features/landing/LandingPage.tsx` — pozycjonowanie („Rzeczy i spotkania w jednym miejscu”, „Oddawaj i zamieniaj rzeczy z okolicy. Zapisuj się na zajęcia i umawiaj, kto co przyniesie.”)
- `src/frontend/src/features/points/AboutPointsView.tsx` — publiczne wyjaśnienie punktów
- `src/frontend/src/app/` — trasy (`(public)`, `(panel)`, `admin`)

## Documentation Sources (gatherer `product`)
- `.maister/docs/INDEX.md` — skrót wszystkich funkcji
- `.maister/docs/project/architecture.md` (1241 linii; skimować pod funkcje)
- `.maister/docs/project/tech-stack.md`
- `README.md`, `CHANGELOG.md`
- `docs/feature-sceny-grupy.md`, `docs/system-wypozyczalni-inventory-accounting.md`, `docs/mockups/sceny-grupy.html`
- `.maister/tasks/research/2026-09-22-business-model-fit-recurring-groups/outputs/research-report.md` — scenariusze docelowe (zajęcia, rodzina, drużyna)
- `.maister/tasks/development/` (nazwy folderów) — oś czasu rozwoju funkcji
- `.maister/tasks/product-design/2026-09-20-wizualizacja-grupy/`

## Configuration Sources (gatherer `product`)
- `docker-compose.yml` — usługi (backend, web, matcher, nginx, mailpit) — wskazuje zakres wdrożenia
- `.env.example` — nazwy zmiennych (Google login, e-mail, subdomeny `gooo.pl`) — tylko nazwy
- `src/frontend/package.json`, `src/backend/pyproject.toml` — kanał web (brak natywnej aplikacji mobilnej do weryfikacji)
- `src/frontend/next.config.ts`, `src/frontend/nginx.conf`

## External Sources

### Konkurencja PL (gatherer `pl`)
- OLX „Oddam za darmo”: https://www.olx.pl/oddam-za-darmo/
- Allegro Lokalnie: https://allegrolokalnie.pl/
- Vinted PL: https://www.vinted.pl/
- Grupy FB „Oddam za darmo [miasto]”, „Uwaga śmieciarka jedzie” — skala z artykułów prasowych
- Olio: https://olioapp.com/ ; Trash Nothing: https://trashnothing.com/
- Too Good To Go: https://www.toogoodtogo.com/pl ; Foodsi: https://www.foodsi.pl/ ; Foodsharing Polska / jadłodzielnie: https://foodsharing.pl/
- Biblioteki rzeczy (Warszawa, Kraków, Gdańsk, Wrocław) — strony miejskie/NGO
- Swap party / szafiarskie wymianki — wydarzenia FB, strony miast, fundacje
- Prasa startupowa: https://mamstartup.pl/ , https://www.spidersweb.pl/ , https://businessinsider.com.pl/
- Sklepy z aplikacjami: Google Play, App Store (frazy „oddam”, „wymiana”)

### Konkurencja globalna (gatherer `global`)
- Freecycle: https://www.freecycle.org/ ; Buy Nothing: https://buynothingproject.org/
- Nextdoor: https://about.nextdoor.com/ (raporty inwestorskie)
- Facebook Marketplace / Groups
- Depop, Vinted (raporty roczne)
- Swapsity, Nuw (https://www.thenuwardrobe.com/), Vinokilo, Bunz, Peerby, Library of Things (https://www.libraryofthings.co.uk/), Yerdle, Swap.com (historia), Gumtree Freebies, Meetup, Eventbrite, Global Fashion Exchange
- Crunchbase / Dealroom (dane publiczne), TechCrunch, Sifted, The Guardian

### Trendy i regulacje (gatherer `trends`)
- ESPR — Rozporządzenie (UE) 2024/1781: https://eur-lex.europa.eu/
- Rewizja dyrektywy ramowej o odpadach (EPR tekstyliów, 2025)
- Strategia UE na rzecz zrównoważonych tekstyliów (Komisja Europejska)
- Selektywna zbiórka tekstyliów w PL od 1.01.2025 — https://www.gov.pl/ (Ministerstwo Klimatu i Środowiska), ustawa o odpadach
- EEA — raporty o tekstyliach i gospodarce o obiegu zamkniętym: https://www.eea.europa.eu/
- ThredUp Resale Report, raporty Vinted (impact), Deloitte/ARC/CBOS o second-hand w Polsce
- NFOŚiGW i programy UE — finansowanie edukacji ekologicznej (kanał B2G/NGO)
