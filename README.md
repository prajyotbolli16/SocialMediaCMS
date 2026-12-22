# Social Media CMS

AI-powered social media content management system for Android and iOS, built with Expo, Express, Supabase PostgreSQL/Auth and Cloudinary.

## Overview

Social Media CMS gives content creators one mobile workspace for drafting posts, generating captions and hashtags, uploading media, selecting social accounts, publishing or scheduling content, and reviewing results.

The core flow is:

1. Register or sign in.
2. Select connected social accounts (development demo accounts are available).
3. Create a post and optionally upload media.
4. Generate AI-assisted captions and hashtags and edit the approved result.
5. Save a draft or persist a scheduled UTC publication time.
6. Add a social-platform publishing worker before enabling delivery.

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
- Development-only mock social accounts stored in Supabase.
- Real social OAuth, a publishing worker, and delivery/retry handling are not included.

Real OAuth publishing is added later, one platform at a time, after confirming the platform's current developer policies and permissions.

## Current development status

**Estimated completion: about 55% of the full scope in the project guide.** This is a qualitative estimate of implemented feature scope, not a release-readiness score. The Expo app, authenticated API and core post-creation flow are implemented, but publishing, background delivery, notifications, complete history/analytics, live-service verification and release deployment remain.

| Guide phase / feature | Current status |
| --- | --- |
| Foundation | Expo Router app, Express API, environment configuration and health endpoint are implemented and run locally. Supabase project setup and live Auth/database verification still depend on project configuration. |
| Core build | Registration/login, Supabase session handling, profile details, post composer, manual draft CRUD, AI endpoints, Cloudinary signed-upload flow, demo accounts, and a Posts view for drafts and scheduled posts are implemented. External AI/Cloudinary/Supabase flows still need end-to-end validation with configured services. |
| Supabase data model | PostgreSQL migration, foreign keys, indexes, RLS policies and post/media operations are authored. The migration must still be applied to the target Supabase project, and cross-user RLS behavior must be tested there. |
| Publishing flow | Incomplete. Publish Now currently returns `PUBLISHING_UNAVAILABLE`; there is no mock publishing connector or per-account delivery result yet. |
| Scheduling and notifications | Scheduled UTC times can be saved and listed. There is no BullMQ/Redis worker, automatic delivery, schedule cancellation flow, in-app notification API or Expo push delivery. |
| History and analytics | The Posts screen lists drafts and scheduled posts. Published/failed history, per-platform outcomes and live analytics are not implemented; dashboard activity and post examples are preview content. |
| QA and release | Mobile typecheck and web export, server typecheck/build, and five server tests have passed. Live RLS/ownership, provider, Cloudinary, device/network recovery and full end-to-end tests remain. Production deployment, monitoring/backups and installable EAS builds are not complete. |
| Real social integrations | OAuth and real platform publishing are intentionally deferred, as allowed by the guide. |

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
| Scheduling | UTC timestamp persisted in PostgreSQL (no delivery worker yet) |
| Testing | Jest/Vitest, Supertest, Postman/Thunder Client and Expo device testing |

## Architecture

The mobile app uses Supabase Auth for identity and sends its access token to the Express API. Express verifies the token and uses that same user-scoped token for Postgres operations, so Row Level Security remains active. Upload bytes go directly from the app to Cloudinary using short-lived signed parameters; the API keeps the signing secret and registers verified metadata. No scheduled publishing worker or platform publishing connector exists yet.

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

Supabase PostgreSQL is the application's relational database. Apply `supabase/migrations/20261220120000_create_module.sql` to create the `posts`, `media`, `post_media`, `social_accounts` and `post_targets` tables. Post and media rows reference Supabase Auth's `auth.users`; relation rows carry `user_id` and use composite foreign keys to prevent cross-user associations. Row Level Security is enabled on user-owned tables. The `save_post` function atomically persists draft fields, ordered media associations and selected account targets. `media.deleting` is an internal reservation flag that prevents a media item from being attached while Cloudinary cleanup is in progress.

`posts.status` supports `draft`, `scheduled`, `publishing`, `published`, `partial`, `failed` and `cancelled`. The app currently creates drafts and stores scheduled posts; the status values for delivery are reserved for a future worker.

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
| GET | `/api/posts` | List posts, optionally filtered by status | Yes |
| POST | `/api/posts` | Create a draft | Yes |
| GET | `/api/posts/:id` | Read an owned post | Yes |
| PATCH | `/api/posts/:id` | Update a draft | Yes |
| DELETE | `/api/posts/:id` | Delete an owned draft or scheduled post | Yes |
| POST | `/api/ai/caption` | Generate a caption through the configured AI provider | Yes |
| POST | `/api/ai/hashtags` | Generate hashtag suggestions through the configured AI provider | Yes |
| POST | `/api/posts/:id/publish` | Explicitly reports that no publishing connector is configured | Yes |
| POST | `/api/posts/:id/schedule` | Persist a future UTC time (does not deliver the post) | Yes |
| GET | `/health` | Check server health | No |

Responses should use consistent JSON shapes and meaningful HTTP status codes. Never derive ownership from a user ID supplied by the client; derive it from the verified authenticated session.

## Development setup

Install dependencies and configure local environment files:

```powershell
cd mobile
npm ci
Copy-Item .env.example .env
# Fill EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
# For a physical device, use your computer's current LAN IPv4 address (find it with `ipconfig`), for example `http://192.168.1.26:4000`.
# For the Android Studio emulator, use `http://10.0.2.2:4000`; for the iOS simulator, `http://localhost:4000` usually works.
# Put the URL in mobile/.env and restart Expo after changing it.
npm start
```

The API listens on all IPv4 interfaces so a device on the same Wi-Fi can reach it. If a physical device still cannot connect, check that it is on the same Wi-Fi and that Windows Firewall permits Node.js on that network.

In another terminal:

```powershell
cd server
npm ci
Copy-Item .env.example .env
# Fill Supabase, Cloudinary and (optionally) AI provider values.
npm run dev
```

Apply `supabase/migrations/20261220120000_create_module.sql` to your Supabase project using its SQL editor or migration tooling before using post/media endpoints. Configure Supabase Auth email sign-up and the app's redirect/auth policies in the Supabase dashboard. Set the project URL and anon key in `mobile/.env`; set the project URL, anon key and service-role key in `server/.env`. The service-role key must remain server-side.

In Cloudinary, create two **signed** upload presets and configure their names as `CLOUDINARY_IMAGE_UPLOAD_PRESET` and `CLOUDINARY_VIDEO_UPLOAD_PRESET`. Restrict image preset formats to JPEG/PNG/WebP with a 20 MB maximum; restrict video preset formats to MP4/MOV/WebM with a 200 MB maximum. Do not enable unsigned uploads. The signed preset is part of the server-generated upload signature.

`SUPABASE_SERVICE_ROLE_KEY` is used only by the API to register server-verified media metadata. Never place it in `mobile/.env`, a public Expo variable, or client code. The app only needs the Supabase anon key.

For AI, set `AI_PROVIDER` to `openai` or `gemini`, then supply `AI_API_KEY` and optionally `AI_MODEL`. Provider credentials remain on the server. `server/.env.example` documents the required environment variables; never commit either `.env` file.

The app's Publish Now action calls the API, which intentionally returns `PUBLISHING_UNAVAILABLE` until a platform connector is implemented. Schedule saves a UTC timestamp, but no background worker currently delivers scheduled posts. Do not treat either operation as live social publishing.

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
- Keep any future service-role key and Cloudinary/AI API secrets on the server only.
- Never expose social tokens or provider API keys to the mobile app or logs.
- Validate inputs and uploaded files; apply size limits and rate limits.
- Check ownership for every user-owned resource.
- Store scheduled times in UTC and add an idempotent worker before enabling delivery.
- Mock analytics must be clearly labelled as demonstration data.

## Testing checklist

Run `npm run typecheck`, `npm test` and `npm run build` in `server/`; run `npm run typecheck` and `npm run export:web` in `mobile/`. The current five backend unit tests cover authentication rejection and upload validation/signature checks. End-to-end tests for ownership, manual draft saving, Supabase RLS, real Cloudinary uploads and configured AI providers require project credentials and are not run by the local unit suite.

Before real platform publishing, review the selected platform's current official API, content rules, scopes, app review process, quotas and commercial terms.
