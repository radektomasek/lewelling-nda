-- Run at every start, before listmonk: puts back our settings and the newsletter list,
-- as infra/local/stack.mjs does on a developer's machine.
\set ours `cat /app/settings.json`
\set live `cat /app/live.json`

INSERT INTO settings (key, value)
SELECT key, value FROM jsonb_each(:'ours'::jsonb || :'live'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();

-- listmonk's two sample lists go from a new install only. Deleting a list deletes who
-- was on it, so no other list is ever touched.
DELETE FROM lists
WHERE NOT EXISTS (
    SELECT FROM lists
    WHERE (id, name) NOT IN ((1, 'Default list'), (2, 'Opt-in list'))
  )
  AND NOT EXISTS (
    SELECT FROM subscribers
    WHERE email NOT IN ('john@example.com', 'anon@example.com')
  );

UPDATE lists SET type = 'public', optin = 'double', status = 'active', updated_at = now()
WHERE name = 'Lewelling NDA newsletter';
INSERT INTO lists (uuid, name, type, optin, status, tags)
SELECT gen_random_uuid(), 'Lewelling NDA newsletter', 'public', 'double', 'active', '{}'
WHERE NOT EXISTS (SELECT FROM lists WHERE name = 'Lewelling NDA newsletter');

-- Not secret: listmonk gives it to anyone who may use the signup API.
SELECT 'LISTMONK_LIST=' || uuid FROM lists
WHERE name = 'Lewelling NDA newsletter' ORDER BY id LIMIT 1;
