# Operations guide

Two Supabase projects exist: **staging** (`qijhysgdhheqgomxzsjj`) for testing, and **production** (`rhxipzjlsuasjzleaejw`) for the real event. Run every command below from the project folder in a terminal.

Secrets (passwords, keys) live only in files starting with `.env` — these are never committed to git. Never paste them into chat, email or the code.

## 1. Set up the host account on production

The host logs in with email `host@iron-drop-bingo.local` and a password only you know.

1. Pick a password of **24 or more characters** (a password manager's generator is ideal).
2. Create a file called `.env.prod` in the project folder containing these three lines (use your own values; the database URL is in Supabase Dashboard -> Project Settings -> Database -> Connection string, with your database password filled in):

   ```
   PROD_DB_URL=postgresql://...
   PROD_HOST_PASSWORD=your-24+-character-password
   VITE_HOST_EMAIL=host@iron-drop-bingo.local
   ```
3. Run:

   ```
   node scripts/create-host.mjs rhxipzjlsuasjzleaejw .env.prod PROD_HOST_PASSWORD PROD_DB_URL
   ```

   It creates the host user and links it as the host in the database. You should see `Host host@iron-drop-bingo.local ready on rhxipzjlsuasjzleaejw`. Running it again is safe (it just resets the password to the one in the file).
4. Test by signing in on the live site's host page. Keep `.env.prod` somewhere safe or delete it once you have the password stored elsewhere.

If you leave `PROD_HOST_PASSWORD` out of the file, the script makes a random 32-character password and saves it into the file for you.

## 2. Push database changes to production

```
npx supabase link --project-ref rhxipzjlsuasjzleaejw
npx supabase db push --remote
npx supabase link --project-ref qijhysgdhheqgomxzsjj
```

The first line points the tool at production, the second applies any new migrations (it lists them and asks you to confirm), and the last line points the tool back at staging so day-to-day work cannot touch production by accident. Always re-link to staging afterwards.

## 3. Load the final bingo tasks

The real task list is loaded with `scripts/load-tasks.mjs` (added in a later task; it will have its own usage notes). Tasks are never kept in the git repository. Load them into production only after you have created the host account and pushed migrations.

## 4. Unpause a paused project

Free Supabase projects pause after about a week without activity. If the site shows errors or no data:

1. Open the Supabase Dashboard and select the project.
2. Click **Restore project** (or **Unpause**) and wait a few minutes until it says healthy.
3. Reload the site.

Visit the site once a few days before the event starts so the project is awake.
