window.MAISTER_DATA = {
  "generated": "2026-12-08T09:48:03Z",
  "task": {
    "title": "Organizer identity: organization when organizing or listing, person when attending",
    "type": "development",
    "status": "completed",
    "description": "Unify public organizer naming and links: organization when organizing/listing, person when attending as a guest.",
    "path": ".maister/tasks/development/2026-12-07-organizer-identity-display",
    "current_activity": null
  },
  "characteristics": {
    "has_reproducible_defect": false,
    "modifies_existing_code": true,
    "creates_new_entities": false,
    "involves_data_operations": true,
    "ui_heavy": true
  },
  "phases": [
    {
      "id": "phase-1",
      "name": "Analyze codebase & clarify requirements",
      "icon_hint": "analysis",
      "status": "completed",
      "started": "2026-12-07T18:13:49Z",
      "completed": "2026-12-07T18:24:51Z",
      "skip_reason": null,
      "summary": "Links already follow Organization-else-person; org meetings and nearest leak attended dates; party-URL redirect needs Organization data from the backend.",
      "decisions": [
        {
          "decision": "Redirect visitors of person pages to the Organization; owner keeps the editor",
          "rationale": "user answer"
        },
        {
          "decision": "Guests keep the profile name; item links go to the Organization",
          "rationale": "user answer"
        },
        {
          "decision": "Groups pages redirect in this task",
          "rationale": "user answer"
        },
        {
          "decision": "Organization name for reservations owner, term lister, item chat owner, swap proposer",
          "rationale": "user answer"
        }
      ],
      "risks": [
        "is_me profile editor exists only at /<party-id>; redirect must exempt the owner",
        "Statement-count tests pin the party endpoints; Organization lookup must not add statements per row"
      ],
      "artifacts": [
        {
          "path": "analysis/codebase-analysis.md",
          "label": "Codebase analysis",
          "html": null
        },
        {
          "path": "analysis/clarifications.md",
          "label": "Clarifications",
          "html": null
        }
      ],
      "gate": null,
      "progress": null
    },
    {
      "id": "phase-2",
      "name": "Analyze gaps & clarify scope",
      "icon_hint": "analysis",
      "status": "completed",
      "started": "2026-12-07T18:24:51Z",
      "completed": "2026-12-07T18:50:00Z",
      "skip_reason": null,
      "summary": "Org date lists include attended dates; no person redirects; person groups pages 404; five name spots use the profile name. All recommended decisions taken.",
      "decisions": [],
      "risks": [
        "A GroupsView terms link to a PRIVATE group 404s even with an Organization; the redirect does not fix it",
        "After the redirect a person's attended dates are public nowhere; only the owner sees them on their profile"
      ],
      "artifacts": [
        {
          "path": "analysis/gap-analysis.md",
          "label": "Gap analysis",
          "html": null
        },
        {
          "path": "analysis/scope-clarifications.md",
          "label": "Scope clarifications",
          "html": null
        }
      ],
      "gate": {
        "question": "Continue to Phase 4: UI mockups?",
        "answer": "Tak, faza 4: makiety"
      },
      "progress": null
    },
    {
      "id": "phase-3",
      "name": "Write failing test (TDD Red)",
      "icon_hint": "code",
      "status": "skipped",
      "started": null,
      "completed": null,
      "skip_reason": "No reproducible defect",
      "summary": null,
      "decisions": [],
      "risks": [],
      "artifacts": [],
      "gate": null,
      "progress": null
    },
    {
      "id": "phase-4",
      "name": "Generate UI mockups",
      "icon_hint": "spec",
      "status": "completed",
      "started": "2026-12-07T18:50:00Z",
      "completed": "2026-12-07T18:58:23Z",
      "skip_reason": null,
      "summary": "Four HTML mockups (person groups, person group terms, redirect states, name spots).",
      "decisions": [],
      "risks": [],
      "artifacts": [
        {
          "path": "analysis/design-context/INDEX.md",
          "label": "Design index",
          "html": null
        },
        {
          "path": "analysis/design-context/mockups/grupy-osoby-bez-organizacji-id-osoby-groups.html",
          "label": "grupy-osoby-bez-organizacji-id-osoby-groups.html",
          "html": null
        },
        {
          "path": "analysis/design-context/mockups/terminy-grupy-osoby-bez-organizacji-id-osoby-group-id-terms.html",
          "label": "terminy-grupy-osoby-bez-organizacji-id-osoby-group-id-terms.html",
          "html": null
        },
        {
          "path": "analysis/design-context/mockups/przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html",
          "label": "przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html",
          "html": null
        },
        {
          "path": "analysis/design-context/mockups/nazwy-wystawiasz-organizacja-go-osoba-przed-po.html",
          "label": "nazwy-wystawiasz-organizacja-go-osoba-przed-po.html",
          "html": null
        }
      ],
      "gate": {
        "question": "Approve mockups, continue to Phase 5?",
        "answer": "Akceptuj, faza 5"
      },
      "progress": null
    },
    {
      "id": "phase-5",
      "name": "Gather requirements & create specification",
      "icon_hint": "spec",
      "status": "completed",
      "started": "2026-12-07T18:58:23Z",
      "completed": "2026-12-07T19:13:04Z",
      "skip_reason": null,
      "summary": "Nine requirements; new person group endpoints; Organization owner on party URLs; client redirects; five name spots.",
      "decisions": [],
      "risks": [
        "A person's attended dates are no longer public anywhere once they own an Organization (accepted)",
        "Up to ~60 s shared-cache delay before a newly founded Organization's party URLs redirect anonymous visitors",
        "Client redirect shows the skeleton briefly; no server redirect or SEO handling"
      ],
      "artifacts": [
        {
          "path": "implementation/spec.md",
          "label": "Specification",
          "html": "implementation/spec.html"
        },
        {
          "path": "analysis/requirements.md",
          "label": "Requirements",
          "html": null
        }
      ],
      "gate": {
        "question": "Accept spec incl. three additions?",
        "answer": "Akceptuj, dalej"
      },
      "progress": null
    },
    {
      "id": "phase-6",
      "name": "Audit specification",
      "icon_hint": "spec",
      "status": "completed",
      "started": "2026-12-07T19:13:04Z",
      "completed": "2026-12-07T19:25:34Z",
      "skip_reason": null,
      "summary": "pass-with-concerns: 0 critical/high, 3 medium (import cycle, unmeetable statement criterion, lister-without-profile 500), 9 low.",
      "decisions": [
        {
          "decision": "Party group entry points in organization_page.py",
          "rationale": "avoid import cycle (M1)"
        },
        {
          "decision": "Browse lister without a profile is skipped, never a 500",
          "rationale": "M3"
        },
        {
          "decision": "Old /<party-id>/event and /term links not redirected",
          "rationale": "user choice; content already shows the Organization"
        }
      ],
      "risks": [],
      "artifacts": [
        {
          "path": "verification/spec-audit.md",
          "label": "Spec audit",
          "html": null
        }
      ],
      "gate": {
        "question": "Fix spec per audit before planning?",
        "answer": "Popraw wszystko, potem plan; stare linki event/term bez przekierowania"
      },
      "progress": null
    },
    {
      "id": "phase-7",
      "name": "Plan implementation",
      "icon_hint": "plan",
      "status": "completed",
      "started": "2026-12-07T19:25:34Z",
      "completed": "2026-12-07T19:30:04Z",
      "skip_reason": null,
      "summary": "8 task groups, 53 steps, ~41-51 tests; backend pages/groups/messaging, frontend redirects and person group pages, docs, final test review; all 4 design items covered.",
      "decisions": [],
      "risks": [
        "test_public_term.py already has uncommitted changes; G3 must add to it, not overwrite it",
        "G6 must keep ORGANIZATION_GROUPS_KEY / ORGANIZATION_GROUP_TERMS_KEY as the first key element",
        "Baselines (mypy 15, ruff 34, eslint 39, 49 vitest failures in 11 files) must not grow"
      ],
      "artifacts": [
        {
          "path": "implementation/implementation-plan.md",
          "label": "Implementation plan",
          "html": "implementation/implementation-plan.html"
        },
        {
          "path": "implementation/visual-coverage.md",
          "label": "Visual coverage",
          "html": null
        }
      ],
      "gate": {
        "question": "Continue to implementation?",
        "answer": "Tak, implementuj"
      },
      "progress": null
    },
    {
      "id": "phase-8",
      "name": "Execute implementation",
      "icon_hint": "code",
      "status": "completed",
      "started": "2026-12-07T19:30:04Z",
      "completed": "2026-12-07T20:10:21Z",
      "skip_reason": null,
      "summary": "8/8 groups done; backend 222 + frontend 192 feature tests pass; ruff 31, mypy 15, tsc 0, eslint 40 (extra outside task)",
      "decisions": [],
      "risks": [],
      "artifacts": [
        {
          "path": "implementation/work-log.md",
          "label": "Work log",
          "html": null
        }
      ],
      "gate": {
        "question": "Continue to verification?",
        "answer": "Tak, do weryfikacji"
      },
      "progress": {
        "groups_done": 8,
        "groups_total": 8,
        "current_wave": null,
        "skipped": [],
        "reverted": []
      }
    },
    {
      "id": "phase-9",
      "name": "Verify test passes (TDD Green)",
      "icon_hint": "verify",
      "status": "skipped",
      "started": null,
      "completed": null,
      "skip_reason": "Phase 3 not run (no reproducible defect)",
      "summary": null,
      "decisions": [],
      "risks": [],
      "artifacts": [],
      "gate": null,
      "progress": null
    },
    {
      "id": "phase-10",
      "name": "Prompt verification options",
      "icon_hint": "verify",
      "status": "completed",
      "started": "2026-12-07T20:10:21Z",
      "completed": "2026-12-07T20:13:22Z",
      "skip_reason": null,
      "summary": null,
      "decisions": [],
      "risks": [],
      "artifacts": [],
      "gate": {
        "question": "Verification options",
        "answer": "All four reviews; E2E yes; user docs yes"
      },
      "progress": null
    },
    {
      "id": "phase-11",
      "name": "Verify implementation & resolve issues",
      "icon_hint": "verify",
      "status": "completed",
      "started": "2026-12-07T20:13:22Z",
      "completed": "2026-12-08T08:04:01Z",
      "skip_reason": null,
      "summary": "Passed with issues; W1, W2, W4, W5 fixed with 2 new tests (80 pass); W3, W6, W7 left as follow-ups.",
      "decisions": [
        {
          "decision": "Fix W1, W2, W4, W5; leave W3, W6, W7",
          "rationale": "user choice"
        },
        {
          "decision": "Light report refresh instead of full re-run",
          "rationale": "user choice"
        }
      ],
      "risks": [
        "W3: swap notification texts name the person",
        "W6: Organization-name rule spelled three ways in app.groups",
        "W7: no rate limit on public party routes (platform-wide)"
      ],
      "artifacts": [
        {
          "path": "verification/implementation-verification.md",
          "label": "Implementation verification",
          "html": "verification/implementation-verification.html"
        }
      ],
      "gate": {
        "question": "Continue to Phase 12 (E2E)?",
        "answer": "Tak, uruchom E2E"
      },
      "progress": null
    },
    {
      "id": "phase-12",
      "name": "Run E2E tests",
      "icon_hint": "verify",
      "status": "completed",
      "started": "2026-12-08T08:04:01Z",
      "completed": "2026-12-08T09:43:01Z",
      "skip_reason": null,
      "summary": "GO: 6/6 scenarios pass live; redirects replace history and keep ?query, owner keeps profile, org lists own dates only, N1 shows org name. Visual fidelity 3 match, 1 minor (N2-N5 not captured).",
      "decisions": [],
      "risks": [
        "Name spots N2-N5 not exercised live (backend tests only)",
        "60 s shared-cache window not observable in dev"
      ],
      "artifacts": [
        {
          "path": "verification/e2e-verification-report.md",
          "label": "E2E report",
          "html": "verification/e2e-verification-report.html"
        },
        {
          "path": "verification/visual-fidelity.md",
          "label": "Visual fidelity",
          "html": "verification/visual-fidelity.html"
        }
      ],
      "gate": {
        "question": "Continue to Phase 13?",
        "answer": "Tak, generuj dokumentację"
      },
      "progress": null
    },
    {
      "id": "phase-13",
      "name": "Generate user documentation",
      "icon_hint": "docs",
      "status": "completed",
      "started": "2026-12-08T09:43:01Z",
      "completed": "2026-12-08T09:48:03Z",
      "skip_reason": null,
      "summary": "Polish user guide with 9 reused E2E screenshots: the rule, redirects and owner exception, own dates only, person group pages, name spots, troubleshooting.",
      "decisions": [],
      "risks": [
        "Only Moje rezerwacje has a screenshot among the name spots",
        "Screenshots show the dev-only Next badge"
      ],
      "artifacts": [
        {
          "path": "documentation/user-guide.md",
          "label": "User guide",
          "html": null
        }
      ],
      "gate": {
        "question": "Continue to Phase 14?",
        "answer": "Tak, zamknij zadanie"
      },
      "progress": null
    },
    {
      "id": "phase-14",
      "name": "Finalize workflow",
      "icon_hint": "done",
      "status": "completed",
      "started": "2026-12-08T09:48:03Z",
      "completed": "2026-12-08T09:48:03Z",
      "skip_reason": null,
      "summary": "Task completed; artifacts reconciled, nothing missing; not committed.",
      "decisions": [],
      "risks": [],
      "artifacts": [
        {
          "path": "workflow-summary.md",
          "label": "Workflow summary",
          "html": null
        }
      ],
      "gate": null,
      "progress": null
    }
  ],
  "verification": {
    "status": "passed_with_issues",
    "issues": [
      {
        "id": "W1",
        "severity": "warning",
        "description": "Private _account_profile called cross-module",
        "fixed": true
      },
      {
        "id": "W2",
        "severity": "warning",
        "description": "list_party_slugs name stale",
        "fixed": true
      },
      {
        "id": "W3",
        "severity": "warning",
        "description": "Swap bell/e-mail texts name the person",
        "fixed": false
      },
      {
        "id": "W4",
        "severity": "warning",
        "description": "Profile JSON exposes org owner's attended dates",
        "fixed": true
      },
      {
        "id": "W5",
        "severity": "warning",
        "description": "get_own_organization 500 on duplicate OWNER",
        "fixed": true
      },
      {
        "id": "W6",
        "severity": "warning",
        "description": "Org-name rule spelled 3 ways in app.groups",
        "fixed": false
      },
      {
        "id": "W7",
        "severity": "warning",
        "description": "No rate limit on new public routes (platform)",
        "fixed": false
      },
      {
        "id": "I",
        "severity": "info",
        "description": "9 info items (see report)",
        "fixed": false
      }
    ],
    "fixes": [
      "W1 account_profile public",
      "W2 list_party_labels",
      "W4 own-only dates for visitors (+test)",
      "W5 earliest OWNER membership wins (+test)"
    ],
    "reverify_count": 1
  }
};
