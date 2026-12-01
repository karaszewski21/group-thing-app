# Clarifications (Phase 1)

## TL;DR
Own scene background/avatar are approved at upload (no pre-moderation); an admin can reject them afterwards in /admin/photos. Status wording "W weryfikacji"/"Odrzucone" as elsewhere in the app. Changing the template clears only the custom layout. In PRIVATE groups custom images are member-only in every API response.

## Key Decisions
- Scene media are post-moderated: uploaded as APPROVED with public files, no PENDING wait; admin rejection (takedown) in /admin/photos hides them and the template image shows again — user: "od razu jest akcept, nie ma moderacji, admin może odrzucić". Overrides spec §10.2/§10.3 PENDING behaviour and acceptance criterion 17 ("Do akceptacji moderacji wszyscy widzą tło szablonu").
- Crop and dim apply immediately (follows from the decision above).
- Status wording: "W weryfikacji" (consistent with profile/organization photos), "Odrzucone" for rejected — replaces the spec's "Czeka na akceptację". With post-moderation the organizer will practically only see "Odrzucone".
- Changing the template on a customized scene (after the ConfirmDeleteDialog) clears only `custom_layout`; own background and avatar stay and keep winning over the template. Only "Przywróć szablon" removes them (files via outbox).
- PRIVATE groups: own background/avatar visible only to members and organizers in every response (GET group, GET group terms, GET term, public views, search); non-members and anonymous see template images.

## Open Questions / Risks
- Must the VPS B cron also scan scene media after the fact? Rows inserted as APPROVED are never claimed by the cron (it claims PENDING only) — to confirm in gap analysis.
- Should the "moderation_image_enabled" setting still force PENDING for scene kinds? Assumed no (scene kinds always APPROVED).

## Q&A
1. Status wording → „W weryfikacji” (Recommended).
2. Crop/dim on a pending background → user: no moderation at all, accepted immediately, admin may reject.
3. Template change on a customized scene → own background and avatar stay (Recommended).
4. PRIVATE privacy in GET group/term → members only (Recommended).
