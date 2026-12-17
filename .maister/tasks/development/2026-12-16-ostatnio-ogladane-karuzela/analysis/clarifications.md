# Clarifications (Phase 1)

## TL;DR
Lista czyszczona przy wylogowaniu; karuzela na samej górze strony głównej (przed „Ostatnio dodane”), dla gościa i zalogowanego; tylko cudze rzeczy; strona /privacy bez zmian w tym zadaniu.

## Key Decisions
- Wylogowanie: lista „Ostatnio oglądane” jest czyszczona przy wylogowaniu (w AuthContext logout/resetAuth, nie w clearSession — ta działa też przy starcie gościa) — prywatność na wspólnym urządzeniu.
- Miejsce: na samej górze feedu, przed sekcją „Ostatnio dodane” (wybór użytkownika zamiast rekomendacji „pod Ostatnio dodane”).
- Własne rzeczy: oglądanie własnej rzeczy (is_owner) nie trafia na listę.
- /privacy: bez zmian w tym zadaniu.

## Open Questions / Risks
- Karuzela nad sekcją rzeczy: w widoku zalogowanego sekcja rzeczy ma nagłówek h1 („Ostatnio dodane”) — karuzela nad nią musi mieć h2 albo trzeba przemyśleć hierarchię nagłówków; na landing gościa nad karuzelą jest hero/karta lokalizacji.

## Q&A
1. Co z listą po wylogowaniu? → Czyścić przy wylogowaniu.
2. Gdzie umieścić karuzelę? → Na samej górze.
3. Czy własne rzeczy trafiają na listę? → Nie, tylko cudze.
4. Czy dopisać sekcję w /privacy? → Nie teraz.
