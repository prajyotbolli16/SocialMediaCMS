# Social Media CMS

AI-powered social media content management system for Android and iOS, built with Expo, Express, Supabase PostgreSQL/Auth and Cloudinary.

## Overview

Social Media CMS gives content creators one mobile workspace for drafting posts, generating captions and hashtags, uploading media, selecting social accounts, publishing YouTube videos, and reviewing results.

The core flow is:

1. Register or sign in.
2. Select connected social accounts (development demo accounts are available).
3. Create a post and optionally upload media.
4. Generate AI-assisted captions and hashtags and edit the approved result.
5. Save a draft or persist a scheduled UTC publication time.
6. Publish YouTube videos now or schedule them through YouTube's native publication feature.

## MVP scope

### MVP 1

- User registration and login
- Profile management
- Create, edit, delete and retrieve drafts
- AI caption and hashtag suggestions

### Create module

- Multi-select image/video upload to Cloudinary with signed upload authorization.
- Caption and hashtag editing, server-side AI suggestions, account selection and live preview.
- Manual draft saving, a Posts view for drafts and scheduled posts, and server-side scheduled-time persistence.
- A user profile view for the signed-in email and account details.
- Development-only mock accounts for Instagram, LinkedIn and TikTok.
- Google OAuth connection for YouTube, encrypted refresh-token storage, real YouTube Data API video uploads and native scheduled publication.

Other social platforms still require their own approved OAuth and publishing integrations.

## Current development status

**Estimated completion: about 55% of the full scope in the project guide.** This is a qualitative estimate of implemented feature scope, not a release-readiness score. The Expo app, authenticated API and core post-creation flow are implemented, but publishing, background delivery, notifications, complete history/analytics, live-service verification and release deployment remain.

| Guide phase / feature | Current status |
| --- | --- |
| Foundation | Expo Router app, Express API, environment configuration and health endpoint are implemented and run locally. Supabase project setup and live Auth/database verification still depend on project configuration. |
| Core build | Registration/login, Supabase session handling, profile details, post composer, manual draft CRUD, AI endpoints, Cloudinary signed-upload flow, demo accounts, and a Posts view for drafts and scheduled posts are implemented. External AI/Cloudinary/Supabase flows still need end-to-end validation with configured services. |
| Supabase data model | PostgreSQL migration, foreign keys, indexes, RLS policies and post/media operations are authored. The migration must still be applied to the target Supabase project, and cross-user RLS behavior must be tested there. |
| Publishing flow | YouTube OAuth, Cloudinary-to-YouTube streaming uploads, video status, result links and failure handling are implemented. Other platforms remain unavailable and explicitly report that publishing connectors are missing. |
| Scheduling and notifications | YouTube uploads are scheduled through YouTube's native `videos.update` `publishAt` setting. Other platforms only persist scheduled times; no separate delivery worker or push notifications are included. |
| History and analytics | Posts lists drafts, scheduled, published and failed items. YouTube video links and scheduled times are shown. Dashboard analytics remain preview content. |
| QA and release | Mobile typecheck and web export, server typecheck/build, and five server tests have passed. Live RLS/ownership, provider, Cloudinary, device/network recovery and full end-to-end tests remain. Production deployment, monitoring/backups and installable EAS builds are not complete. |
| Real social integrations | YouTube is implemented; Instagram, LinkedIn and TikTok remain demo-only. Real-provider end-to-end testing requires configured Google credentials and a real channel. |

The guide specifies automatic draft saving. The current Create module intentionally uses **manual Save draft** instead, per the product requirement; unsaved edits are not persisted until Save draft or Schedule is used.

**Next milestone:** apply the migration to the configured Supabase project and complete authenticated end-to-end tests for registration, draft create/edit/delete, Cloudinary upload and AI generation. Then implement the mock publishing/status flow and a durable scheduler before claiming end-to-end publishing support.

## Technology stack

| Area | Technology |
| --- | --- |
| Mobile app | React Native, Expo SDK 58, TypeScript |
| Navigation | Expo Router |
| Mobile API state | Fetch |
| Backend | Node.js, Express.js, TypeScript |
| Database | Supabase PostgreSQL with Row Level Security |
| Authentication | Supabase Auth access tokens |
| AI | OpenAI or Gemini through the Express API |
| Media | Cloudinary |
| Publishing | YouTube Data API v3 through `googleapis`, with resumable uploads and YouTube-native scheduling |
| Scheduling | YouTube `publishAt` plus PostgreSQL status (no second YouTube scheduler) |
| Testing | Jest/Vitest, Supertest, Postman/Thunder Client and Expo device testing |

## Architecture

The mobile app uses Supabase Auth for identity and sends its access token to the Express API. Express verifies the token and uses that same user-scoped token for user data operations, so Row Level Security remains active. Upload bytes go directly from the app to Cloudinary using short-lived signed parameters; the API verifies the signed response and uses its server-only service-role client to register metadata with the authenticated user's ID. For YouTube, the server streams the owned Cloudinary asset to the YouTube resumable-upload endpoint using an encrypted refresh token. YouTube handles scheduled publication natively.

```text
Android / iOS app
        |
        | HTTPS JSON API + Supabase access token
        v
Node.js + Express API
        |
        +--> Supabase Auth (token verification)
        +--> Supabase PostgreSQL (RLS-protected posts, media, accounts and targets)
        +--> AI provider (caption and hashtag generation)
        +--> Cloudinary (signed image/video upload)
        +--> Google OAuth + YouTube Data API v3 (video upload and native scheduling)
```

## Repository structure

```text
social-media-cms/
  mobile/
    app/                  # Expo Router screens/routes
    src/
      components/
      features/create/      # Composer, media, preview and API services
      features/dashboard/
      features/posts/       # Draft and scheduled-post lists
      features/profile/     # Signed-in user details
      hooks/
      services/api.ts
      store/
      types/
      utils/
    assets/
    app.json
  server/
    src/
      config/             # environment
      middleware/         # Supabase token authentication, rate limiting and errors
      routes/
      services/           # AI, Cloudinary signing and post persistence
      utils/
      app.ts
      server.ts
    tests/
    .env.example
  supabase/
    migrations/           # PostgreSQL schema, indexes, RLS and save_post RPC
  README.md
  .gitignore
```

Mobile and server code share one monorepository for coordinated team development.

## Supabase data model

Supabase PostgreSQL is the application's relational database. Apply `supabase/migrations/20261220120000_create_module.sql`, then `supabase/migrations/20261222120000_add_youtube_publishing.sql`. The YouTube migration adds channel metadata and encrypted refresh tokens to `social_accounts`, one-time OAuth state storage, and video IDs/URLs, upload status/progress, scheduled publication time and error data to `post_targets`. Authenticated roles receive column-level access to safe account fields only; OAuth state is server-only and refresh tokens are never included in API projections. Post and media rows reference Supabase Auth's `auth.users`; relation rows carry `user_id` and use composite foreign keys to prevent cross-user associations. The `save_post` function atomically persists draft fields, ordered media associations and selected account targets. `media.deleting` is an internal reservation flag that prevents a media item from being attached while Cloudinary cleanup is in progress.

`posts.status` supports `draft`, `scheduled`, `publishing`, `published`, `partial`, `failed` and `cancelled`. `post_targets.upload_status` tracks YouTube work independently. Native YouTube scheduled videos remain private until the requested future UTC publication time.

## API contract

All write endpoints require server-side validation and authenticated ownership checks unless listed otherwise.

| Method | Route | Purpose | Auth |
| --- | --- | --- | --- |
| POST | `/api/media/upload-signature` | Authorize a signed Cloudinary upload | Yes |
| POST | `/api/media/complete` | Verify upload and register media metadata | Yes |
| GET | `/api/media` | List owned media | Yes |
| DELETE | `/api/media/:id` | Remove unassociated owned media | Yes |
| GET | `/api/accounts` | List connected or demo accounts | Yes |
| POST | `/api/accounts/mock-connect` | Add development demo accounts | Yes, non-production only |
| GET | `/api/youtube/connect` | Create secure OAuth state and return the Google authorization URL | Yes |
| GET | `/api/youtube/callback` | Validate one-time OAuth state, exchange the code and connect the channel | Google redirect; state-validated |
| GET | `/api/youtube/accounts` | List the signed-in user's connected YouTube channels (no credentials) | Yes |
| DELETE | `/api/youtube/accounts/:id` | Revoke and disconnect an owned YouTube channel | Yes |
| POST | `/api/youtube/upload` | Start a resumable upload from an owned Cloudinary video | Yes |
| POST | `/api/youtube/schedule` | Upload privately, then set the YouTube-native future `publishAt` | Yes |
| GET | `/api/youtube/videos/:id` | Read the signed-in user's upload/publishing status and result | Yes |
| GET | `/api/posts` | List posts, optionally filtered by status | Yes |
| POST | `/api/posts` | Create a draft | Yes |
| GET | `/api/posts/:id` | Read an owned post | Yes |
| PATCH | `/api/posts/:id` | Update a draft | Yes |
| DELETE | `/api/posts/:id` | Delete an owned draft or scheduled post | Yes |
| POST | `/api/ai/caption` | Generate a caption through the configured AI provider | Yes |
| POST | `/api/ai/hashtags` | Generate hashtag suggestions through the configured AI provider | Yes |
| POST | `/api/posts/:id/publish` | Explicitly reports that non-YouTube publishing connectors are unavailable | Yes |
| POST | `/api/posts/:id/schedule` | Persist a future UTC time (does not deliver the post) | Yes |
| GET | `/health` | Check server health | No |

Responses should use consistent JSON shapes and meaningful HTTP status codes. Never derive ownership from a user ID supplied by the client; derive it from the verified authenticated session.

`POST /api/media/upload-signature` accepts `mime_type`, `bytes`, `file_name`, and an optional `upload_id`. The first response supplies a server-generated upload ID. Retry requests send that same ID to reuse the same user-scoped Cloudinary public ID; the server rejects an ID already registered as media.

YouTube upload/schedule requests use this JSON shape:

```json
{
  "post_id": "11111111-1111-4111-8111-111111111111",
  "account_id": "22222222-2222-4222-8222-222222222222",
  "media_id": "33333333-3333-4333-8333-333333333333",
  "title": "Video title",
  "description": "Video description",
  "tags": ["tag-one", "tag-two"],
  "category_id": "22",
  "visibility": "unlisted",
  "made_for_kids": false
}
```

`/api/youtube/schedule` additionally requires `scheduled_at_utc` as an ISO-8601 timestamp with an offset. Upload and schedule return `202 Accepted`; poll `/api/youtube/videos/{post_id}?account_id={account_id}` until `upload_status` is `published`, `scheduled` or `failed`. A completed response includes `video_url`, `upload_progress`, `scheduled_publication_at` and any safe error information. The callback is the only unauthenticated YouTube route; a one-use OAuth state binds it to the initiating signed-in user.

## Development setup

Install dependencies and configure local environment files:

```powershell
cd mobile
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Fill EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
# For a physical device, replace YOUR_LAPTOP_LAN_IPV4 with your current laptop IPv4 from `ipconfig` (for example, `http://<that-address>:4000`). Do not use localhost: on a phone, localhost refers to the phone.
# For the Android Studio emulator, use `http://10.0.2.2:4000`; for the iOS simulator, `http://localhost:4000` usually works.
# Put the URL in mobile/.env and restart Expo after changing it.
npm start
```

The API listens on `0.0.0.0` so a device on the same Wi-Fi can reach it. Check `http://<YOUR_LAPTOP_LAN_IPV4>:4000/health` in the phone browser. If it does not open, put both devices on the same non-guest Wi-Fi, disable client/AP isolation or VPNs that block local traffic, and allow inbound Node.js/TCP port 4000 through Windows Firewall on the Private network. Recheck the address after changing networks. Native Expo Go requests are not subject to browser CORS; if using Expo web, add its exact LAN origin (including port) to the comma-separated `CORS_ORIGIN` in `server/.env`. Do not use `*` in production.

In another terminal:

```powershell
cd server
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Fill Supabase, Cloudinary, Google OAuth and (optionally) AI provider values.
npm run dev
```

Apply both SQL migrations in `supabase/migrations/` to your Supabase project using its SQL editor or migration tooling before using post/media/YouTube endpoints. Configure Supabase Auth email sign-up and the app's redirect/auth policies in the Supabase dashboard. Set the project URL and anon key in `mobile/.env`; set the project URL, anon key and service-role key in `server/.env`. The service-role key must remain server-side.

In Cloudinary, create two **signed** upload presets and configure their names as `CLOUDINARY_IMAGE_UPLOAD_PRESET` and `CLOUDINARY_VIDEO_UPLOAD_PRESET`. Restrict image preset formats to JPEG/PNG/WebP with a 20 MB maximum; restrict video preset formats to MP4/MOV/WebM with a 200 MB maximum. Do not enable unsigned uploads. The signed preset is part of the server-generated upload signature.

`SUPABASE_SERVICE_ROLE_KEY` is used only by the API to register server-verified media metadata. Never place it in `mobile/.env`, a public Expo variable, or client code. The app only needs the Supabase anon key.

For AI, set `AI_PROVIDER` to `openai` or `gemini`, then supply `AI_API_KEY` and optionally `AI_MODEL`. Provider credentials remain on the server. `server/.env.example` documents the required environment variables; never commit either `.env` file.

### YouTube setup

1. In Google Cloud, enable **YouTube Data API v3** and configure an OAuth consent screen. The app requests `https://www.googleapis.com/auth/youtube.upload` for publishing, `https://www.googleapis.com/auth/youtube.readonly` to retrieve the authenticated channel ID and title, and `https://www.googleapis.com/auth/youtube` because YouTube requires it for the `videos.update` call used by native scheduling.
2. Make the backend callback reachable over HTTPS using a public deployment or an HTTPS tunnel you configure yourself; do not use a phone/LAN address or guess a tunnel hostname.
3. Set `PUBLIC_BACKEND_URL` to that exact HTTPS backend origin. The exact Google Cloud authorized redirect URI is `${PUBLIC_BACKEND_URL}/api/youtube/callback`; register that literal URI using the public URL you configured. Set `GOOGLE_REDIRECT_URI` to exactly the same URI; the server rejects mismatches. If `GOOGLE_REDIRECT_URI` is omitted, the server derives it from `PUBLIC_BACKEND_URL`. `YOUTUBE_REDIRECT_URI` remains supported as a legacy alias.
4. Configure `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `PUBLIC_BACKEND_URL`, and `GOOGLE_REDIRECT_URI` in `server/.env`. Expo Go explicitly generates an `exp://.../--/create` return URI from the current development host; installed builds use the registered `socialmediacms://create` scheme. The same URI is sent to the backend and passed to Expo's auth-session browser, and one-time database-backed OAuth state binds it to the user.
5. Generate `YOUTUBE_TOKEN_ENCRYPTION_KEY` using a cryptographically secure source, for example `openssl rand -hex 32`. Keep this 32-byte key private and stable; rotating it requires reconnecting every YouTube account.
6. Add the exact public HTTPS callback URI to the Google OAuth client's **Authorized redirect URIs**. Start connection from the composer account selector; the app handles both success and failure callbacks and refreshes connected accounts when it resumes from the browser. Google client credentials and refresh tokens remain server-side.

On Android, `socialmediacms://` must be registered in the installed app's native manifest. The `scheme` in `mobile/app.json` supplies this during native prebuild, but changing app configuration does not update an already-installed binary. Rebuild and reinstall the app after changing the scheme (for example, `cd mobile; npx expo run:android`). You can check whether Android resolves the callback with `adb shell am start -W -a android.intent.action.VIEW -d "socialmediacms://create?connected=1"`; it should open SocialMediaCMS. Expo's Android `openAuthSessionAsync` uses Chrome Custom Tabs and cannot programmatically dismiss the tab, so Chrome may remain in the task/history after the app resumes.

The callback uses a random, one-use, ten-minute state record tied to the authenticated Supabase user; the Expo Go return URI is included in the hash-protected state and restricted to a private Expo development host. Callback responses use HTTP 303 only after account persistence finishes, and the callback logs the exact destination without OAuth codes or tokens. Replayed states cannot exchange the code again and retain the original app redirect for the failure result. Only the server exchanges authorization codes and stores AES-256-GCM encrypted refresh tokens. Video uploads stream from the Cloudinary URL; no full video is buffered in server memory. Upload status is persisted and polled by the mobile app. The YouTube API project must be authorized for the channel and have sufficient quota. Google may restrict unverified OAuth apps or API projects.

### Upload troubleshooting

The app requests an authenticated short-lived signature from Express, uploads the file directly to Cloudinary, then sends Cloudinary's signed response to Express for validation and media registration. The registration maps Cloudinary's `public_id` to the database's `media.cloudinary_public_id` column and derives ownership from the verified Supabase user. The API uses a minimal-return service-role insert, then reads the new row through the authenticated user's RLS-protected client. Startup diagnostics report only the Supabase URL host, credential presence, and safe key claims/format; registration logs include the Cloudinary public ID, response status and safe database error code/message, but never credentials. Web uses Expo Image Picker's browser `File`/`Blob` with browser `FormData` and XHR progress. Native platforms use Expo FileSystem's multipart file upload from the picker URI, with native progress and error details. The video/image bytes do **not** pass through Express, so there is no backend media multipart parser. The upload signature includes a stable upload ID, filename override and overwrite permission; retries reuse the same Cloudinary public ID, preventing duplicate assets if a transfer completed but its response was lost. Images time out after two minutes and videos after fifteen minutes. Failed selections remain in the composer; if Cloudinary returned a result but registration failed, retry reuses that result instead of uploading again.

The YouTube Schedule action accepts public as the eventual visibility, uploads privately, then sets `status.publishAt` through `videos.update`; YouTube makes the video public at the future UTC timestamp. It does not enqueue a second scheduler. Private/unlisted visibility is available for immediate publishing. A real Google project and real YouTube channel are required to complete the live, unlisted-video end-to-end test.

Do not commit `.env`, API keys, OAuth secrets, private certificates or real user data.

## Team ownership

- **Member 1 — Team lead and backend/auth:** requirements, architecture, Express setup, authentication, profile APIs and integration coordination.
- **Member 2 — Backend/data/integrations:** Supabase schema and post/account APIs, AI, Cloudinary, scheduling, workers and connectors.
- **Member 3 — Mobile app/UI:** Expo setup, navigation, screens, API integration, device notifications and loading/error/empty states.

Ownership is shared: members review one another's work and understand the end-to-end publishing flow.

## Git workflow

- Keep `main` stable.
- Use feature branches such as `feature/auth-api`, `feature/create-post-screen` and `feature/scheduler-worker`.
- Open a pull request for every feature and obtain at least one review before merging.
- Commit small logical changes, for example `feat(posts): add draft update endpoint`.
- Integrate continuously instead of merging a complete implementation at the end.

## Security requirements

- Supabase Auth owns passwords and access-token lifecycle; the mobile app stores the session in Expo SecureStore.
- Keep the service-role key, Google client secret, token-encryption key, Cloudinary/AI secrets on the server only.
- Never expose encrypted or plaintext social tokens or provider API keys to the mobile app or logs.
- Validate inputs and uploaded files; apply size limits and rate limits.
- Check ownership for every user-owned resource.
- Store scheduled times in UTC; use native provider scheduling where available and an idempotent worker only for providers that lack it.
- Mock analytics must be clearly labelled as demonstration data.

## Testing checklist

Run `npm run typecheck`, `npm test` and `npm run build` in `server/`; run `npm run typecheck` and `npm run export:web` in `mobile/`. The backend unit suite covers authentication, Cloudinary upload validation/signatures, encrypted token round-trips/tamper rejection and YouTube metadata constraints. End-to-end OAuth, Supabase RLS, real Cloudinary streaming, Google upload interruption/recovery, native scheduling and the real unlisted-video test require configured credentials and are not run by the local unit suite.

Before enabling YouTube publishing in production, review Google's current API policies, OAuth verification requirements, upload quota and channel eligibility. Do not use the development demo accounts as real publishing targets.
