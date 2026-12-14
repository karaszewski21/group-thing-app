# Personas: Analityka zachowań użytkowników

## TL;DR
Two audiences. (1) The **service owner (admin)** wants a daily one-minute health check (growth, funnel, market, search and traffic sources) and before/after comparisons. (2) The **neighbourhood group organizer** is a private person, not an analyst. They want a few simple numbers per group and meeting: views vs sign-ups, where guests came from, attendance and returns, and items that found a new home.

## Key Decisions
- The organizer persona is a private person running a group (not only an Organization owner) — user's answer; organizer stats must work for any group leader.
- NGOs and businesses are not a persona now (few organizers today); the design should not block them later.

## Open Questions / Risks
- Organizer stats today live only under `/organization/stats` (Organization owners). A private group leader without an Organization needs an entry point, for example per group.
- "Where guests came from" for organizers needs referrer and UTM capture on public term, group and page views. Cookieless visits limit linking a view to a later RSVP to the same visit.

## Persona 1: Service owner (admin)
- **Role:** builds gooo.pl and decides what to develop next; solo or a small team.
- **Goals:**
  - Know within a minute each morning whether the service grows: visits, signups, active users, week-over-week.
  - See the funnel step where people drop off: visit → signup → first item → first reservation → hand-over.
  - Know whether the market is alive: items listed, reserved, handed over, time to hand-over.
  - Know what people search for and don't find, where they come from, which pages they view.
- **Pain points:** guessing today; cannot tell whether a change helped or whether a Facebook post brought anyone.
- **Key journey:** opens `/admin/analytics` daily or a few times a week. Scans KPI tiles with up/down arrows, then the funnel. When a number drops, checks zero-result searches and top landing pages and sources. After shipping a change, compares two periods.

## Persona 2: Neighbourhood group organizer
- **Role:** a private person running a group for neighbours or friends, with a meeting every few weeks; not an analyst.
- **Goals:**
  - Know whether the meeting announcement works: views of the meeting and group pages vs sign-ups.
  - Know where to announce: sources of guests (Facebook, a friend's link, gooo search, direct).
  - See how many sign-ups came and how many return.
  - See the meeting's effect: items listed and items that found a new home.
- **Pain points:** announces in several places without knowing which works. Cannot tell whether low attendance means few people saw the announcement or many saw it and did not sign up.
- **Key journey:** after a meeting or before the next one, opens the stats of their group (today `/organization/stats` for Organizations). Sees a few simple numbers for the last meeting and all-time, plus traffic sources. No charts to study.
- **Discovery path:** a link from their group and term management screens ("Statystyki").
