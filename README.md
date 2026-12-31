# A Letter for the New Year

A small, private collection of New Year's letters, with an envelope-opening experience and optional voice recordings. The public app submits an exact name lookup to a server route and receives only the matching letter ID. Letter content is fetched only when the recipient opens the envelope.

## Run locally

Requirements: Node.js 20.19 or later and a MongoDB deployment (local MongoDB or MongoDB Atlas).

```sh
npm install
cp .env.example .env.local
npm run dev
```

Set these values in `.env.local`:

```dotenv
MONGODB_URI=mongodb+srv://USER:PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=newyear27
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-long-unique-password
APP_SECRET=replace-with-at-least-32-random-bytes
```

Generate `APP_SECRET` with `openssl rand -base64 32`. Keep all five values server-side, do not commit them, and do not prefix them with `NEXT_PUBLIC_`. The MongoDB database user should have access only to this app's database. In Vercel, set the variables in the project's server environment settings.

## Database and audio

The app connects to MongoDB using the official Node.js driver. On its first database request it creates the letter-name and lookup-rate indexes and seeds the general letter and display year (2027) if they do not already exist. The collections are:

- `letters` — personalized letters, normalized names, publish state, and GridFS audio IDs.
- `general_letters` — the universal fallback letter.
- `site_settings` — the display year.
- `lookup_rate_limits` — hashed client IPs with short-lived per-minute counters.
- `letter_audio.files` and `letter_audio.chunks` — private audio stored in MongoDB GridFS.

Existing Supabase data is not migrated automatically. Export/import any existing letters and recordings into these MongoDB collections and GridFS before switching deployments.

## Administrator

The admin page uses the single administrator configured by `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Successful sign-in creates a signed, HTTP-only, same-site cookie that expires after eight hours; `APP_SECRET` signs the session and short-lived private audio links. Changing either administrator credential or `APP_SECRET` invalidates existing sessions.

Use `/admin` to add, search, edit, preview, publish/unpublish, and delete letters; manage the general letter and display year; and upload, replace, or remove a recording. Audio uploads accept MP3, WAV, and M4A files up to 20 MB. The general letter and personalized letters can include `{{year}}` to insert the configured year.

Personal letters can require an individual security question before the recipient can open the letter or its recording. Answers are normalized and scrypt-hashed, verification attempts are rate-limited, and successful verification grants short-lived access to that letter only. The general letter remains available without a question.

## Deploy

Push the repository to GitHub, import it into Vercel, configure the five environment variables, and deploy. Make sure the MongoDB deployment's network access rules permit connections from the deployed app. For IP-based lookup limiting, preserve trusted client-IP forwarding (`x-real-ip` or `x-forwarded-for`) when deploying behind another proxy.

## Validate

```sh
npm test
npm run lint
npm run build
```

With MongoDB configured, manually verify exact case-insensitive name matches, unknown-name fallback, blank names, envelope opening, audio/no-audio playback and seeking, audio upload and replacement, administrator sign-in/denial, and the layout at mobile widths.
