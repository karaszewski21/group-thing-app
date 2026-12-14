# Problem Statement: Analityka zachowań użytkowników

## TL;DR
The owner of gooo.pl has no view of how the service is used today. Organizers only see a basic attendee count. Goal: a daily-refreshed, **aggregate-only**, **cookieless** analytics view of growth, funnels, the exchange market and page usage, for the admin (whole service) and for organizers (their own groups, meetings, events and page only). It must stay light on the shared VPS and never slow down or break user actions.

## Key Decisions
- Audience: admin (whole service, `/admin`) and organizers (own scope only); not regular users, not external investors — user's answer in Phase 2.
- Privacy: no analytics cookies, no consent banner; anonymous visitors recognized only within one visit, logged-in users by account — user's choice.
- Granularity: aggregates only; nobody (including admin) browses a specific person's history; no session recordings — user's choice.
- Search: store queries aggregated (top phrases, zero-result phrases), unlinked from people, phrases from fewer than 3 people hidden — user's choice.
- Freshness: data up to yesterday, one nightly rollup — user's choice.
- Retention: daily aggregates kept forever, raw events short (30–90 days) — user's choice.
- Scale: up to 1,000 people/day in year one — plain Postgres is enough.

## Open Questions / Risks
- The privacy policy page does not exist yet and must be written. The legal wording (what is collected, legal basis, retention) needs the owner's sign-off.
- Cookieless measurement cannot link an anonymous first visit to a registration days later. Acquisition funnels are only accurate within one visit or once a person is logged in.
- "Active user" requires starting to record logged-in visits (logins/page views are not stored today).
- Organizer-scoped views must never leak data from other organizers' groups (authorization risk).

## Problem
The owner of gooo.pl has no insight into how the service is used. They don't know whether the user base is growing, where people drop off, whether exchanges actually happen, or which pages and features are used. Organizers see only a simple attendee count and don't know how many people view their meetings and page. Product decisions are made by gut feeling.

## Goal
Give the admin, and in a scoped form the organizers, an aggregate picture of:
1. **Growth:** visits, signups, active users, returning users.
2. **Funnels:** where people drop off on the way to the first item, first reservation and first hand-over.
3. **Exchange market:** items listed, reserved and handed over, time to hand-over.
4. **Page usage:** most viewed pages, where people come from, what they search for (including zero-result searches).

## Audience
- **Admin:** the whole service, in the `/admin` panel.
- **Organizers:** only their own groups, meetings, events and Organization page.

## Constraints
- **Privacy:** no analytics cookies and no consent banner. Anonymous visitors recognized only within one visit; logged-in users by account. A privacy policy must be added.
- **Aggregates only:** no per-person history views, no session recordings.
- **Search:** top phrases and zero-result phrases, unlinked from people, minimum 3 distinct people per phrase.
- **Freshness:** data up to yesterday, recomputed once a day.
- **Retention:** daily aggregates forever; raw events 30–90 days.
- **Scale and hosting:** up to 1,000 people/day; shared VPS with little spare memory; no heavy tools (ClickHouse-based stacks).
- **Reliability:** recording events must not slow pages or break any user action when analytics fails (fail-open).
- **Project standards:** module boundaries with ACLs, authorization matrix, Alembic migrations, scheduled jobs in the lifespan, `*_ENABLED` feature flag, Warsaw domain clock.

## Success Criteria
1. The admin sees within a minute whether things are better or worse than a week ago: key numbers with week-over-week comparison.
2. The admin sees which funnel step loses the most people and can compare before and after a change.
3. Organizers open their stats, including views of their meetings and page.
4. No noticeable impact on page speed; an analytics failure breaks no user action.

## Key Assumptions
- Growth, funnels and the market are computed mostly from existing tables (reservations, ledger, swap proposals, attendances, wants, signups). New tracking is needed for page views, referrers/landing pages, searches, logged-in activity and client-only steps.
- "Active user" = a logged-in person who viewed or did something that day, which requires recording logged-in visits.
- Up to 1,000 people/day means at most tens of thousands of events per day, well within one Postgres table with daily rollups.
