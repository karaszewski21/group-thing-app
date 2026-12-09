"""`app.plans`: account plans and their per-plan limits (migration 0122).

A leaf module: code outside `infrastructure/` imports only `app.core`,
`app.db` and `app.plans`; only `infrastructure/` may reach `app.organizations`.
It never imports the modules that consume it (`groups`, `scenes`, `pages`),
which reach it through their own `plans_acl.py`.

A person's plan is derived, never stored: owning an active Organization means
`ORGANIZATION_BASIC`, otherwise `USER`."""
