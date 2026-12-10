# Research Brief: Konkurencja i przewaga rynkowa aplikacji (gooo.pl / swaptime)

## TL;DR
Badanie rynku (literature/mixed): czy istnieją aplikacje podobne do naszej platformy wymiany i oddawania rzeczy w grupach/społecznościach, i w czym możemy mieć przewagę. Najpierw z kodu i dokumentacji ustalamy, co aplikacja faktycznie robi; potem porównujemy z konkurencją w Polsce i na świecie.

## Key Decisions
- Typ badania: mixed (codebase → profil produktu; external → konkurencja) — bez rzetelnego profilu własnego produktu porównanie byłoby zgadywaniem.
- Rynek główny: Polska (aplikacja po polsku, TERYT, gooo.pl), rynek globalny jako tło i źródło wzorców.

## Open Questions / Risks
- Brak dokumentu wizji produktu w `.maister/docs/project/` — profil produktu odtwarzany z kodu i architektury.
- Dane o konkurencji (liczby użytkowników, finansowanie) mogą być nieaktualne lub niepewne.

## Pytanie badawcze
Czy na rynku istnieje aplikacja podobna do naszej? W czym możemy mieć przewagę (unikatowość)?

## Typ badania
mixed (literature + technical codebase profiling)

## Zakres
**W zakresie:**
- Profil produktu z kodu: grupy/kręgi (Circle) i Organizacje, spotkania (terminy) i wydarzenia z rezerwacją rzeczy, oddawanie (GIFT), wymiana (SWAP), punkty (POINTS, reputacja, frekwencja), „Szukam” (wants) z dopasowaniem semantycznym, sceny grup, subdomeny organizacji, plany kont, płatne terminy.
- Konkurencja PL: OLX (dział „Oddam za darmo”), Vinted, Allegro Lokalnie, grupy FB „Oddam za darmo”/„Wymiana”, Olio/Freecycle PL odpowiedniki, Trashnothing, jadłodzielnie, swap party / szafiarskie wymianki, aplikacje sąsiedzkie (np. Nextdoor-like), biblioteki rzeczy.
- Konkurencja globalna: Freecycle, Trash Nothing, Buy Nothing (Project), Olio, Nextdoor, Facebook Marketplace/Groups, Vinted, Depop, Swapsity/punktowe giełdy (np. Swapsity, Swap.com, Nifty Thrifty), Library of Things, Meetup/Eventbrite (komponent wydarzeń), Swish/Kleiderkreisel-type, aplikacje swap party (np. „Swapchain”, „Nuw”, „Vinokilo”), aplikacje punktowe (Trashnothing, Swap-shops, „Hapi”), Yerdle.
- Model biznesowy i monetyzacja (plany organizacji, płatne terminy).
- Trendy: gospodarka obiegu zamkniętego, regulacje UE (ESPR, zakaz niszczenia odzieży, EPR tekstyliów), ROP odzieży w PL.

**Poza zakresem:** szczegółowa analiza finansowa, badania z użytkownikami, ocena techniczna kodu konkurencji.

## Kryteria sukcesu
1. Lista co najmniej 10 realnych konkurentów z opisem, rynkiem i podobieństwem do naszej aplikacji (z cytowanymi źródłami).
2. Macierz funkcji: nasza aplikacja vs konkurencja.
3. Jasna odpowiedź: czy jest aplikacja bardzo podobna (tak/nie, która).
4. Lista potencjalnych przewag (z oceną siły i ryzyka) + luki, w których konkurencja jest lepsza.
5. Rekomendacje pozycjonowania.
