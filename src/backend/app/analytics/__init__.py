"""`app.analytics`: user-behaviour analytics (migrations 0126–0127).

Raw page views, logins, signups and searches in `analytics_events`, rolled up
into immutable daily facts in `analytics_daily` by a scheduled job and read by
the admin analytics page, the group stats and the Organization stats."""
