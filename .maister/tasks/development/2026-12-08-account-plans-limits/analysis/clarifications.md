# Clarifications (Phase 1)

## TL;DR
Plan limits are editable by an admin (stored in the database, not code constants). No grandfathering: this is demo code, so existing data needs no compatibility handling. "Items given/swapped" counts items handed over at the Organization's own terms and events. Stats show all-time plus the last 30 days.

## Key Decisions
- Limits editable in the admin panel — the user wants to change them without a deploy (replaces the two global `app_settings` fields with per-plan values).
- No backward compatibility for over-limit accounts — the user: "to jest kod demo - dawaj od poczatku"; no grandfathering logic, no data-preservation migrations needed for existing rows.
- Items stat = items handed over (FULFILLED GIFT/SWAP) at the Organization owner's terms and events — shows the Organization's impact.
- Stats period = all-time + last 30 days (two values per stat).

## Q&A
1. Czy admin ma móc zmieniać limity planów bez wdrożenia? → **Edytowalne w panelu admina**.
2. Co z kontami ponad limitem? → **"to jest kod demo - dawaj od poczatku"** (no legacy concerns; build from scratch).
3. Co liczy „rzeczy oddane/wymienione”? → **Przekazane na jej spotkaniach** (terms/events of the Organization).
4. Okres statystyk? → **Od początku + ostatnie 30 dni**.
