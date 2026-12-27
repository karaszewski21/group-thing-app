-- Run by reset-data.sh, not by hand. psql variables:
--   apply  true = delete, false = only print what would happen
--   files  true = also queue the deletion of the photos in object storage
--   keep   comma-separated usernames of the admins to keep, empty = every admin
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
SET client_min_messages = warning;
BEGIN;
SET LOCAL lock_timeout = '5s';

-- KEEP: untouched. PARTIAL: only the admins' (or the system's) rows stay.
-- CLEAR: emptied.
CREATE TEMP TABLE reset_plan (tbl text PRIMARY KEY, action text NOT NULL) ON COMMIT DROP;
INSERT INTO reset_plan
SELECT unnest(string_to_array(
    'alembic_version app_settings categories email_suppressions localities '
    'locality_postal_codes oauth2_registered_client plans plugins points_config '
    'want_scan_markers', ' ')), 'KEEP'
UNION ALL
SELECT unnest(string_to_array(
    'accounts email_preferences families family_memberships family_roles inventories '
    'outbox_entries parties point_accounts scene_templates user_identities '
    'user_permissions user_profiles user_roles users', ' ')), 'PARTIAL'
UNION ALL
SELECT unnest(string_to_array(
    'account_tokens analytics_daily analytics_events analytics_rollup_days chat_bans '
    'chat_reports conversation_reads conversations email_messages event_attendances '
    'event_banners events giveaway_term_end_markers group_roles groups '
    'inventory_balances inventory_entries inventory_items inventory_transactions '
    'item_listing_preferences leaderships locations media memberships messages '
    'moderation_decisions needed_items notifications organization_memberships '
    'organization_roles organizations party_blocks pledges plugin_objects '
    'point_entries point_transactions product_embeddings product_photos products '
    'reservations swap_proposals term_attendances terms want_embeddings want_matches '
    'wants', ' ')), 'CLEAR';

CREATE TEMP TABLE keep_users ON COMMIT DROP AS
SELECT DISTINCT p.user_id AS id FROM user_permissions p JOIN users u ON u.id = p.user_id
WHERE p.permission = 'ADMIN'
  AND (:'keep' = '' OR u.username = ANY (string_to_array(:'keep', ',')));
CREATE TEMP TABLE keep_missing ON COMMIT DROP AS
SELECT name FROM unnest(string_to_array(:'keep', ',')) AS name
WHERE name NOT IN (SELECT username FROM users WHERE id IN (SELECT id FROM keep_users));
CREATE TEMP TABLE keep_people ON COMMIT DROP AS
SELECT party_id AS id FROM user_profiles WHERE account_user_id IN (SELECT id FROM keep_users);
CREATE TEMP TABLE keep_families ON COMMIT DROP AS
SELECT DISTINCT f.id, f.party_id
FROM families f
JOIN family_memberships m ON m.to_family_id = f.id
JOIN family_roles r ON r.id = m.from_role_id
WHERE r.party_id IN (SELECT id FROM keep_people);

DO $$
DECLARE diff text;
BEGIN
    SELECT string_agg(coalesce(t.tablename, p.tbl), ', ') INTO diff
    FROM (SELECT tablename::text FROM pg_tables WHERE schemaname = 'public') t
    FULL JOIN reset_plan p ON p.tbl = t.tablename
    WHERE t.tablename IS NULL OR p.tbl IS NULL;
    IF diff IS NOT NULL THEN
        RAISE EXCEPTION 'reset-data.sql does not match this schema, update its table lists: %', diff;
    END IF;
    SELECT string_agg(quote_literal(name), ', ') INTO diff FROM keep_missing;
    IF diff IS NOT NULL THEN
        RAISE EXCEPTION 'Not an account with the ADMIN permission: %. Nothing deleted.', diff;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM keep_users) THEN
        RAISE EXCEPTION 'No account has the ADMIN permission, so nobody would be left. Nothing deleted.';
    END IF;
    -- Login goes by the profile's email, so a seeded account without one is locked out.
    IF NOT EXISTS (
        SELECT 1 FROM keep_users k
        JOIN users u ON u.id = k.id
        JOIN user_profiles p ON p.account_user_id = u.id
        WHERE (u.password_hash IS NOT NULL AND p.email IS NOT NULL)
           OR EXISTS (SELECT 1 FROM user_identities i WHERE i.user_id = u.id)
    ) THEN
        RAISE EXCEPTION 'None of the admins to keep can log in (no profile email or Google sign-in). Nothing deleted.';
    END IF;
END $$;

\echo
\echo 'Accounts that stay (ADMIN permission):'
SELECT u.username, p.email, u.password_hash IS NOT NULL AS has_password,
       EXISTS (SELECT 1 FROM user_identities i WHERE i.user_id = u.id) AS has_google
FROM users u LEFT JOIN user_profiles p ON p.account_user_id = u.id
WHERE u.id IN (SELECT id FROM keep_users) ORDER BY 1;

CREATE TEMP VIEW row_counts AS
SELECT tbl, action, (xpath('/row/c/text()', query_to_xml(
    format('SELECT count(*) AS c FROM public.%I', tbl), false, true, '')))[1]::text::bigint AS n
FROM reset_plan;
CREATE TEMP TABLE counts_before ON COMMIT DROP AS SELECT * FROM row_counts;

\if :apply
    \if :files
        CREATE TEMP TABLE old_files ON COMMIT DROP AS
        SELECT prefix || suffix AS key, row_number() OVER (ORDER BY prefix, suffix) AS n
        FROM (
            SELECT storage_key AS prefix FROM media
            UNION SELECT storage_key FROM product_photos
            UNION SELECT storage_key FROM event_banners
            UNION SELECT background_media_key FROM scene_templates WHERE owner_party_id IS NOT NULL
            UNION SELECT avatar_media_key FROM scene_templates WHERE owner_party_id IS NOT NULL
        ) k CROSS JOIN (VALUES ('/w1600.webp'), ('/w400.webp')) s(suffix)
        WHERE prefix IS NOT NULL;
    \endif

    -- No CASCADE: a foreign key from a table outside the list must fail here.
    SELECT format('TRUNCATE %s', string_agg(format('public.%I', tbl), ', '))
    FROM reset_plan WHERE action = 'CLEAR' \gexec

    -- File deletions already queued still have to happen.
    DELETE FROM outbox_entries
    WHERE NOT (event_type = 'storage.objects_delete' AND status = 'PENDING');
    \if :files
        INSERT INTO outbox_entries
            (id, event_type, payload, status, attempts, created_at, updated_at)
        SELECT gen_random_uuid(), 'storage.objects_delete',
               jsonb_build_object('keys', jsonb_agg(key)), 'PENDING', 0,
               timezone('utc', now()), timezone('utc', now())
        FROM old_files GROUP BY (n - 1) / 1000;
    \endif

    DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL;
    DELETE FROM point_accounts WHERE party_id IS NOT NULL;
    DELETE FROM accounts WHERE inventory_id IN
        (SELECT id FROM inventories WHERE owner_user_id NOT IN (SELECT id FROM keep_users));
    DELETE FROM inventories WHERE owner_user_id NOT IN (SELECT id FROM keep_users);
    DELETE FROM family_memberships WHERE from_role_id IN
        (SELECT id FROM family_roles WHERE party_id NOT IN (SELECT id FROM keep_people));
    DELETE FROM family_roles WHERE party_id NOT IN (SELECT id FROM keep_people);
    DELETE FROM families WHERE id NOT IN (SELECT id FROM keep_families);
    DELETE FROM email_preferences WHERE party_id NOT IN (SELECT id FROM keep_people);
    DELETE FROM user_roles WHERE party_id NOT IN (SELECT id FROM keep_people);
    DELETE FROM user_profiles WHERE party_id NOT IN (SELECT id FROM keep_people);
    DELETE FROM user_identities WHERE user_id NOT IN (SELECT id FROM keep_users);
    DELETE FROM user_permissions WHERE user_id NOT IN (SELECT id FROM keep_users);
    DELETE FROM users WHERE id NOT IN (SELECT id FROM keep_users);
    DELETE FROM parties WHERE id NOT IN
        (SELECT id FROM keep_people UNION SELECT party_id FROM keep_families);

    \echo 'Rows before and after:'
    SELECT b.tbl AS "table", b.n AS before, a.n AS after
    FROM counts_before b JOIN row_counts a USING (tbl)
    WHERE b.n <> a.n ORDER BY 1;
    DROP VIEW row_counts;
    COMMIT;
\else
    \echo 'Rows now (CLEAR = all deleted, PARTIAL = only rows of admins and the system stay):'
    SELECT action, tbl AS "table", n AS rows FROM counts_before
    WHERE action <> 'KEEP' AND n > 0 ORDER BY 1, 2;
    ROLLBACK;
\endif
