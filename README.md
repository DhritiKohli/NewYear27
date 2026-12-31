# A Letter for the New Year

A small, private collection of New Year's letters, with an envelope-opening experience and optional voice recordings. The public app never lists names or reads database tables directly: it submits one exact name lookup to a server route, which uses restricted Supabase functions and returns only the matching letter ID. Letter content is fetched only when the recipient opens the envelope.

## Run locally

Requirements: Node.js 20.9 or later and a Supabase project.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Fill in `.env.local` before looking up letters:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
```

The URL and publishable/anonymous key are safe to expose to the browser; the service-role key bypasses Row Level Security and must stay server-side. Do not prefix it with `NEXT_PUBLIC_`, commit it, or add it to client code. In Vercel, set all three variables in the project’s server environment settings. If these values are missing, the public lookup responds that the letter service is not ready and `/admin` explains which Supabase settings are required.

## Database and storage

1. Create a Supabase project and apply [`supabase/migrations/20261231000000_initial_schema.sql`](supabase/migrations/20261231000000_initial_schema.sql) in the Supabase SQL Editor (or with the Supabase CLI).
2. The migration creates the letters, general-letter, administrator, settings, and rate-limit tables; enables RLS without public table policies; and creates a private `letter-audio` bucket. It also seeds the editable general letter and the configurable display year (2027).
3. The lookup and recipient-letter functions are executable only by `service_role`. The app uses them from server routes, checks names exactly after case/whitespace normalization, and never sends the full collection to visitors. Audio is private and delivered as a short-lived signed URL after the letter is opened.

## Create the administrator

1. In Supabase **Authentication → Users**, create an administrator user with the email/password used at `/admin`. Keep administrator credentials out of source code and do not enable public sign-up for this project.
2. Copy that user's UUID and add it to the restricted administrator table in the SQL Editor:

   ```sql
   insert into public.admin_users (user_id)
   values ('REPLACE_WITH_AUTH_USER_UUID');
   ```

3. Sign in at `/admin`. Each administrative API request verifies the Supabase access token and the corresponding row in `admin_users` on the server. Removing the row revokes dashboard access.

## Manage letters

Use `/admin` to add, search, edit, preview, publish/unpublish, and delete personalized letters; manage the general fallback letter and display year; and upload, replace, or remove a recording. Names are unique without regard to capitalization and repeated whitespace. Letter content can contain multiple paragraphs separated by blank lines. The general letter and any personalized letter can include `{{year}}` to insert the configured year.

Audio uploads accept MP3, WAV, and M4A files up to 20 MB. Recordings are kept separate from letter text in the private storage bucket; replacing one does not alter the message.

## Deploy

Push the repository to GitHub, import it into Vercel, configure the three environment variables above, and deploy. Apply the SQL migration to the production Supabase project and create its administrator separately. The name-lookup limit is enforced in the database at 10 requests per client IP per minute; the app uses the proxy's `x-real-ip`/`x-forwarded-for` headers, so preserve trusted client-IP forwarding when deploying behind another proxy.

## Validate

```sh
npm test
npm run lint
npm run build
```

With Supabase configured, manually verify case-insensitive exact matches, unknown-name fallback, blank names, envelope opening, audio/no-audio playback, audio upload and replacement, administrator sign-in/denial, and the layout at mobile widths. RLS, the exact-match database functions, and admin membership checks are enforced by the SQL migration and API routes.
