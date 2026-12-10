# Profil produktu: inwentarz funkcji potwierdzonych w kodzie

## TL;DR
Gooo (gooo.pl) to webowa platforma (Next.js + FastAPI, bez natywnej aplikacji), która łączy obieg rzeczy (oddam / zamienię / za punkty) z grupami i spotkaniami (Kręgi z terminami, jednorazowe wydarzenia). Rzecz można zarezerwować „na spotkanie” i odebrać przy okazji terminu albo wydarzenia. Wokół tego są punkty i reputacja, „Szukam” z dopasowaniem leksykalnym i semantycznym (polski model embeddingów), rodziny, Organizacje z subdomenami i statystykami, sceny grup oraz moderacja AI po polsku. Wszystkie funkcje poniżej potwierdzono w kodzie. Wyjątkiem jest wypożyczanie (LEND), które w kodzie już nie działa.

## Key Decisions
- Za stan faktyczny przyjęto kod (modele, routery, widoki frontendu), a `architecture.md` posłużył tylko jako wskazówka. Wcześniejszy raport (`.maister/tasks/research/2026-09-22-business-model-fit-recurring-groups/outputs/research-report.md`) sam ostrzega, że dokumenty projektu bywały nieaktualne.
- Wypożyczanie (LEND) zaliczono do funkcji wycofanych. `ReservationType` ma docstring „Only `SWAP`/`GIFT`/`POINTS` reservations are created; `LEND`/`RETURN` stay loadable for existing rows” (`src/backend/app/inventory/models.py:101-109`).

## Open Questions / Risks
- Strona `/about/points` mówi „Wkrótce wymienisz punkty na przedmioty oznaczone »za punkty«” (`src/frontend/src/features/points/AboutPointsView.tsx`). Tymczasem formularz wystawiania już oferuje tryb „Za punkty” (`src/frontend/src/features/items/ItemCreateView.tsx:37,129`), więc copy rozjeżdża się z kodem. Do rozstrzygnięcia, czy POINTS są wydane.
- Dopasowanie semantyczne (SIMILAR) czeka na bramkę jakości: ≥ 300 oznaczonych par i tryb „shadow” przed UI. Nie wiadomo, czy jest włączone produkcyjnie (`.maister/docs/INDEX.md`, sekcja Wants / runbook 0100–0101).
- Nie ustalono, czy produkt działa publicznie i ilu ma użytkowników. Pamięć projektu mówi „Demo code, no back-compat… no real data” (stan na 2026-12-08), więc najpewniej to etap przed startem.

---

## 1. Obieg rzeczy (D1, D2, D3, D12)

| Funkcja | Dowód w kodzie | Dla kogo |
|---|---|---|
| Wystawienie rzeczy w trybie **Oddam (GIFT)**, **Zamienię (SWAP)** lub **Za punkty (POINTS)** | `src/backend/app/inventory/models.py:101-109` (`ReservationType`); `src/frontend/src/features/items/ItemCreateView.tsx:37` (`MODES = ["GIFT","SWAP","POINTS"]`) | osoba |
| Rezerwacja i potwierdzenie przekazania z księgą ruchów (ledger), stany AVAILABLE/RESERVED/IN_TRANSIT | `src/backend/app/inventory/models.py:63-97` (`MovementType`, `BalanceStatus`) | osoba |
| Wiele propozycji wymiany do jednej rzeczy: właściciel wybiera jedną, reszta zostaje odrzucona automatycznie, propozycję można wycofać | `src/backend/app/groups/models.py:75-79` (`SwapProposalStatus` z WITHDRAWN); `src/backend/app/groups/application/term_item_listings.py:1-28` | osoba |
| Trzy konteksty odbioru: **osobisty** (miejsce rzeczy), **na terminie** spotkania, **na wydarzeniu** | INDEX.md (ReservationContext = Personal/Term/Event); `src/backend/app/groups/application/term_item_listings.py` (listing widoczny dla terminu, gdy właściciel w nim uczestniczy) | osoba, uczestnik spotkania |
| Stan rzeczy (NEW…POOR) i drzewo kategorii zasilone z Vinted (~2300 węzłów, wszystkie kategorie rzeczy, nie tylko odzież) | `src/backend/app/inventory/models.py:83-88` (`ItemCondition`); zadanie `.maister/tasks/development/2026-10-26-item-vinted-categories` | wszyscy |
| Rzeczy prywatne (PRIVATE) widoczne tylko we wspólnej prywatnej grupie | `src/backend/app/groups/models.py:95-101` (`ItemVisibility`) | grupy zamknięte |
| Wyróżnione rzeczy („⭐ Wyróżnij”) z limitem zależnym od planu | `src/backend/alembic/versions/*0122*` (max_featured_items 3/5); CHANGELOG | osoba, Organizacja |
| Wypożyczanie (LEND/RETURN) – **wycofane** | `src/backend/app/inventory/models.py:64-67, 90-97` | — |
| Punkty odbioru (`InventoryType.PICKUP_POINT`) – tylko w modelu | `src/backend/app/inventory/models.py:78-80` | — |

## 2. Grupy, spotkania, wydarzenia (D5, D6, D7)

| Funkcja | Dowód | Dla kogo |
|---|---|---|
| **Kręgi (Group)** publiczne i prywatne, role MEMBER/ORGANIZATOR, współorganizatorzy | `src/backend/app/groups/models.py:56-92` | organizator grupy |
| Dołączanie do prywatnej grupy 6-znakowym kodem (`join_code`) | `src/backend/app/groups/models.py:86,178` | członkowie |
| **Terminy** (spotkania cykliczne grupy) z zapisami (RSVP `TermAttendance`), także dla gości bez pełnego konta | `src/backend/app/groups/models.py:273, 420-430` | uczestnicy zajęć |
| „Kto co przyniesie”: lista potrzebnych rzeczy na termin (`NeededItem`) i deklaracje „przyniosę” (`Pledge`) | `src/backend/app/groups/models.py:370-415`; `src/frontend/src/features/terms/blocks/TermNeededItems.tsx` | organizator + uczestnicy |
| Frekwencja: organizator zaznacza obecność i zamyka listę, obecni dostają punkty | INDEX.md (points stage 1, attendance); trasa `src/frontend/src/app/(public)/(panel)/terms/[termId]/attendees/page.tsx` | organizator |
| **Płatne terminy**: cena, zewnętrzny link do płatności, status UNPAID/PAID zaznaczany ręcznie przez organizatora | `src/backend/app/groups/models.py:104-116` (`PaymentMethod.EXTERNAL_LINK`, `PLATFORM` zarezerwowane; `PaymentStatus`) | organizator płatnych zajęć |
| **Wydarzenia jednorazowe** (swap party itp.) z banerem, uczestnikami i podglądem ich rzeczy, rezerwacja rzeczy przed wydarzeniem, odbiór na miejscu | `src/backend/app/events/`; trasa `src/frontend/src/app/(public)/[slug]/event/[eventId]/page.tsx`; zadanie `2026-10-31-items-page-event-reservations` | organizator wydarzenia, uczestnicy |
| **Sceny grup**: wizualizacja terminu jako miejsca (ognisko, boisko, klasa), na którym rodziny zajmują miejsca; własna biblioteka scen użytkownika | `src/backend/app/scenes/`; `docs/feature-sceny-grupy.md` §1; trasy `/scenes`, `/scenes/new` | organizator, użytkownik |
| Wiadomości: rozmowy ITEM, GROUP, TERM i EVENT | `src/backend/app/messaging/models.py:20-24` | wszyscy |

## 3. Tożsamości i role (D8)

| Funkcja | Dowód | Dla kogo |
|---|---|---|
| **Rodziny**: opiekun, dziecko i główny kontakt; zapisy rodziny na termin; brak punktów za przekazania w obrębie rodziny | `src/backend/app/families/models.py` (docstring); `AboutPointsView.tsx` („Przekazania w obrębie jednej rodziny nie dają punktów”) | rodzice |
| **Organizacje**: osobne konto i strona z logo, okładką, galerią, motywem i układem; rzeczy i grupy wystawiane „jako Organizacja” | `src/backend/app/organizations/`, `src/backend/app/media/`; `src/frontend/src/features/owner-page/` | szkoły, kluby, NGO, firmy |
| **Subdomeny** `<slug>.gooo.pl` dla Organizacji | `.env.example:111` (komentarz „Production: https://gooo.pl”); `src/backend/app/organizations/slugs.py` | Organizacje |
| **Statystyki Organizacji**: uczestnicy, powracający, rzeczy oddane i wymienione, w ujęciu całościowym i z 30 dni | trasa `src/frontend/src/app/(public)/(panel)/organization/stats/page.tsx`; INDEX.md (`organizer_stats.py`) | Organizacje |
| Logowanie e-mailem i hasłem oraz Google | `src/backend/app/auth/` (google.py) | wszyscy |

## 4. Odkrywanie i dopasowanie (D9, D10)

| Funkcja | Dowód | Dla kogo |
|---|---|---|
| **„Szukam” (wants)**: lista życzeń z dopasowaniem MATCH (dzwonek + mail), SUGGESTION („Może Cię zainteresuje”) i SIMILAR („Powiązane rzeczy”), liczonym przez osobny serwis `matcher` | `src/backend/app/wants/`, `src/matcher/`; `docker-compose.yml` (usługa `matcher`); trasy `/wanted`, `/add/wanted` | osoba szukająca |
| Semantyczne dopasowanie po polsku (`sdadas/mmlw-roberta-base`, pgvector `halfvec(768)`, próg cos ≥ 0.86) | `src/backend/app/embeddings/`; INDEX.md (tech stack, SIMILAR) | jw. |
| Polski stemming i fleksja w SQL (`words_pl`, `stem_pl`, `fold_pl`) | INDEX.md (migracja 0099, 0086–0096) | jw. |
| Wyszukiwarka rzeczy i wydarzeń z filtrem miejscowości i promienia w km; słownik TERYT z 54 440 miejscowościami i współrzędnymi | `src/backend/app/search/`, `src/backend/app/locations/`; INDEX.md (0078–0080, 0097–0098) | wszyscy, także goście |
| Strona startowa z feedem rzeczy i spotkań z okolicy (także dla niezalogowanych) | `src/frontend/src/features/landing/LandingPage.tsx` (`HomeFeed`) | goście |

## 5. Zaufanie, moderacja, komunikacja (D4, D14)

| Funkcja | Dowód | Dla kogo |
|---|---|---|
| Punkty i **reputacja**. Reputacja rośnie tylko za oddawanie za darmo; są limity per para osób i miesięczny limit za obecność | `src/backend/app/points/` (ledger); `src/frontend/src/features/points/AboutPointsView.tsx` | osoby (Organizacje nie zbierają punktów) |
| Moderacja tekstu polskim modelem `speakleash/Bielik-Guard-0.1B` (ONNX) oraz moderacja zdjęć; blokada danych kontaktowych w opisach grup | `src/backend/app/moderation/onnx_models.py:2-5`; `text_guard.py` (`ensure_no_contact_info`); `src/backend/app/moderation/models.py:23` (PHOTO) | platforma |
| E-maile transakcyjne i powiadomienia (cisza nocna 22–07, wypis jednym kliknięciem) | `src/backend/app/email/`; CHANGELOG | wszyscy |
| Integracje: własny serwer OAuth2, uprawnienia `mcp:read`/`mcp:edit` (dostęp agentów AI), system pluginów w iframe | `src/backend/app/oauth2/`, `src/backend/app/plugin/`; `src/backend/app/core/authorization_matrix.py:61,70,85` | integratorzy |
| **Kanał: tylko web** (Next.js, responsywny). Nie ma natywnej aplikacji ani manifestu PWA, a `public/` zawiera tylko `assets`, `icons` i `favicon` | `src/frontend/public/`; brak `manifest` w `src/frontend/src/app` | — |

## 6. Wiersz „nasza aplikacja” w siatce D1–D14

| Wymiar | Gooo | Dowód |
|---|---|---|
| D1 Oddawanie (GIFT) | **tak** | `inventory/models.py:108` |
| D2 Wymiana 1:1 (SWAP) | **tak**, wiele propozycji na rzecz, wycofywanie | `groups/models.py:75-79` |
| D3 Waluta / punkty | **tak**: punkty za oddanie, wymianę, „Szukam” i obecność; rzeczy „za punkty” z blokadą (HOLD) i rozliczeniem (SALE) | `points/`, `ItemCreateView.tsx:37` |
| D4 Reputacja | **częściowo**: licznik reputacji za dary, bez ocen ani recenzji | `AboutPointsView.tsx` |
| D5 Grupy zamknięte | **tak**: Kręgi prywatne, kod dołączenia, rzeczy PRIVATE | `groups/models.py:82-101,178` |
| D6 Spotkania cykliczne | **tak**: terminy, RSVP, frekwencja, „kto co przyniesie”, sceny | `groups/models.py:273-430` |
| D7 Wydarzenia jednorazowe z rezerwacją rzeczy | **tak** | `app/events/`, kontekst EVENT |
| D8 Organizacje jako konto | **tak**: strona, subdomena, statystyki, plan | `organizations/`, `plans/` |
| D9 „Szukam” / dopasowanie | **tak**: leksykalne po polsku i semantyczne (embeddingi) | `wants/`, `src/matcher/`, `embeddings/` |
| D10 Lokalność | **tak**: TERYT, promień w km, miejsce rzeczy | `locations/`, `search/` |
| D11 Monetyzacja | **częściowo**: plany bez płatności (Organizacja darmowa), płatne terminy przez zewnętrzny link bez prowizji | zob. `product-positioning-business-model.md` |
| D12 Kategorie | **wszystkie rzeczy** (drzewo Vinted), bez żywności | `category/` |
| D13 Rynek i skala | **Polska** (TERYT, polskie copy i modele), etap przed startem lub demo | `.env.example:111`, pamięć „demo code” |
| D14 Kanał | **web** (responsywny), bez aplikacji mobilnej | `src/frontend/public/` |
