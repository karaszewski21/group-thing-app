# Clarifications (Phase 1)

## TL;DR
Visitors to a person's pages are redirected to the Organization when the person owns an active one; the owner keeps their own profile editor at `/<party-id>`. Guests with an Organization keep their profile name, while links to their items go to the Organization. `/<party-id>/groups` and the group terms pages also redirect in this task. Four profile-name-only listing spots switch to the Organization name.

## Key Decisions
- Person pages `/<party-id>`, `/<party-id>/items` and `/<party-id>/meetings` of a person with an active Organization redirect visitors to the Organization's pages. The owner (`is_me`) still sees the profile editor at `/<party-id>`, the only place it exists.
- A guest who owns an Organization keeps the profile name on others' meetings. "Pokaż więcej" and the item links lead to the Organization (the items belong there). No extra organization line under the name.
- `/<party-id>/groups` and `/<party-id>/group/<id>/terms` are in scope. They redirect to the Organization when one exists; a person without one gets a reachable page instead of a 404 from the "Moje grupy" link (`GroupsView.tsx:33`) and the full-term link (`TermSignUp.tsx:85`).
- Listing spots switch to the Organization name when the item owner or lister owns one:
  - the owner name in „Moje rezerwacje” („od …”)
  - the lister on a term's item list
  - the item chat: „Rozmowa z: …” when the counterpart is the owner, and „ustal szczegóły z …” after a take
  - the swap proposer (who lists their own item)

## Q&A
1. **Person pages with an active Organization?** → „Przekieruj gości”: visitors are redirected; the owner keeps the editor.
2. **A guest with an Organization on someone else's meeting?** → „Tak, link do org.”: profile name, links to the Organization, no extra line.
3. **`/<party-id>/groups` and group terms?** → „Tak, w tym zadaniu”.
4. **Which profile-name-only spots get the Organization name?** → all four: Moje rezerwacje, the lister on a term, the item chat, swap proposals.
