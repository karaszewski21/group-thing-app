# Visual Coverage Matrix

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:item-owner-chat | Group 11 (Entry-Point Buttons) | ✅ |
| screen:term-ask-organizer | Group 11 (Entry-Point Buttons) | ✅ |
| screen:term-attendees-chat | Group 11 (Entry-Point Buttons) | ✅ |
| screen:thread-menu | Group 9 (Thread Page) | ✅ |
| screen:thread-read-only | Group 9 (Thread Page) | ✅ |
| screen:report-sheet | Group 9 (Thread Page) | ✅ |
| component:block-confirm | Group 9 (Thread Page) | ✅ |
| screen:inbox-archive | Group 10 (Inbox, Archive, Account, Blocked People) | ✅ |
| screen:account-messages | Group 10 (Inbox, Archive, Account, Blocked People) | ✅ |
| screen:admin-reports | Group 12 (Admin UI) | ✅ |
| screen:admin-banned | Group 12 (Admin UI) | ✅ |
| screen:admin-settings-archive | Group 12 (Admin UI) | ✅ |

## Uncovered Items

All screens covered (12 of 12). Group 8 (Frontend API and Hooks Layer) adds only placeholder exhaustive map entries to keep `tsc` green and carries no visual contract; the final copy is owned by Groups 9 and 10.
