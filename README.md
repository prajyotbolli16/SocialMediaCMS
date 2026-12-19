# Social Media CMS

AI-powered social media content management system for Android and iOS, based on the supplied MERN + React Native project guide.

## Overview

Social Media CMS gives content creators one mobile workspace for drafting posts, generating captions and hashtags, uploading media, selecting social accounts, publishing or scheduling content, and reviewing results.
okokko
The core flow is:

1. Register or sign in.
2. Connect eligible social accounts through official OAuth flows.
3. Create a post and optionally upload media.
4. Generate AI-assisted captions and hashtags and edit the approved result.
5. Publish immediately or schedule a UTC publication time.
6. Let the backend worker publish through a platform connector.
7. Review per-platform success/failure, notifications, history and analytics.

## MVP scope

### MVP 1

- User registration and login
- Profile management
- Create, edit, delete and retrieve drafts
- AI caption and hashtag suggestions

### MVP 2

- Media upload
- Platform and account selection
- Mock publish connectors
- Post history and in-app notifications

### MVP 3

- BullMQ and Redis scheduling
- Retry and duplicate-publish handling
- Dashboard analytics
- Per-platform publish results

Real OAuth publishing is added later, one platform at a time, after confirming the platform's current developer policies and permissions.

## Technology stack

| Area | Technology |
| --- | --- |
| Mobile app | React Native, Expo SDK 58, TypeScript |
| Navigation | Expo Router |
| Mobile API state | Axios/fetch and TanStack Query |
| Backend | Node.js, Express.js, TypeScript |
| Database | MongoDB Atlas and Mongoose |
| Authentication | JWT access tokens, refresh-token rotation, bcrypt/Argon2 |
| AI | Gemini, OpenAI or another server-side text-generation provider |
| Media | Cloudinary |
| Scheduling | BullMQ and Redis |
| Push notifications | Expo Notifications |
| Testing | Jest/Vitest, Supertest, Postman/Thunder Client and Expo device testing |

## Architecture

The mobile app communicates with an Express JSON API over HTTPS. The API owns authentication, validation, data access, AI calls, media uploads and social publishing. Scheduled jobs are processed by a separate BullMQ worker, never by a timer in the mobile app.

```text
Android / iOS app
        |
        | HTTPS JSON API + JWT
        v
Node.js + Express API
        |
        +--> MongoDB (users, posts, accounts, targets, notifications)
        +--> AI provider (caption and hashtag generation)
        +--> Cloudinary (media)
        +--> OAuth providers
        +--> Redis + BullMQ
                   |
                   v
            Background worker
                   |
                   +--> Mock / real platform connectors
                   +--> Per-target status and analytics
                   +--> In-app and push notifications
```

## Repository structure

```text
social-media-cms/
  mobile/
    app/                  # Expo Router screens/routes
    src/
      components/
      features/
      hooks/
      services/api.ts
      store/
      types/
      utils/
    assets/
    app.json
  server/
    src/
      config/             # environment, MongoDB and Redis
      middleware/         # authentication, validation and errors
      models/             # Mongoose schemas
      routes/
      controllers/
      services/           # AI, media, publishing and notifications
      platforms/          # connector interface, mock and real connectors
      jobs/               # BullMQ queues and workers
      utils/
      app.ts
      server.ts
    tests/
    .env.example
  README.md
  .gitignore
```

Mobile and server code share one monorepository for coordinated team development.

## Data model

The MongoDB collections and relationships are:

- `users`: identity, password hash and timezone preferences.
- `socialAccounts`: connected platform accounts and encrypted OAuth credentials.
- `posts`: draft, scheduled or published content and the post-level status.
- `postTargets`: one destination record per social account, including target status and platform result.
- `notifications`: in-app success, failure and scheduling notifications.
- `deviceTokens`: Expo push notification destinations for one or more devices.

One user owns multiple posts and social accounts. A post can have multiple post targets, one for every selected account. Every user-owned query must filter by the authenticated user ID.

Post statuses: `draft`, `scheduled`, `processing`, `published`, `partial`, `failed`, `cancelled`.

Post-target statuses: `pending`, `processing`, `published`, `failed`.

## API contract

All write endpoints require server-side validation and authenticated ownership checks unless listed otherwise.

| Method | Route | Purpose | Auth |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Create account | No |
| POST | `/api/auth/login` | Sign in | No |
| POST | `/api/auth/refresh` | Rotate and return session tokens | Refresh token |
| GET | `/api/users/me` | Read current profile | Yes |
| GET | `/api/posts` | List posts, optionally filtered by status | Yes |
| POST | `/api/posts` | Create a draft | Yes |
| GET | `/api/posts/:id` | Read an owned post | Yes |
| PATCH | `/api/posts/:id` | Update a draft | Yes |
| DELETE | `/api/posts/:id` | Delete a draft or cancel eligible work | Yes |
| POST | `/api/ai/caption` | Generate an edited caption | Yes |
| POST | `/api/ai/hashtags` | Generate hashtag suggestions | Yes |
| POST | `/api/media/upload` | Upload or request signed media upload | Yes |
| GET | `/api/accounts` | List connected accounts | Yes |
| POST | `/api/accounts/mock-connect` | Add a demo account | Yes |
| POST | `/api/posts/:id/publish` | Queue immediate publishing | Yes |
| POST | `/api/posts/:id/schedule` | Schedule publishing at a UTC time | Yes |
| POST | `/api/posts/:id/cancel-schedule` | Cancel an eligible scheduled job | Yes |
| GET | `/api/notifications` | List notifications | Yes |
| PATCH | `/api/notifications/:id/read` | Mark a notification read | Yes |
| GET | `/api/analytics/summary` | Read dashboard totals and time series | Yes |
| GET | `/health` | Check server health | No |

Responses should use consistent JSON shapes and meaningful HTTP status codes. Never derive ownership from a user ID supplied by the client; derive it from the verified authenticated session.

## Development setup

The mobile app includes frontend-only login and registration screens. Authentication requests and the backend application are not implemented yet.

To run the mobile app:

1. Change to `mobile/` and run `npm install`.
2. Run `npm start` and open the app in Expo Go or an emulator.
3. Set `EXPO_PUBLIC_API_URL` when connecting the reusable mobile API client to a backend.

Backend setup is still pending: create the Express TypeScript API under `server/`, copy `server/.env.example` to `server/.env`, and configure the required local services. Provision MongoDB Atlas and Redis, configure Cloudinary and the selected AI provider, then run the API and worker as separate processes.

Do not commit `.env`, API keys, OAuth secrets, private certificates or real user data.

## Team ownership

- **Member 1 — Team lead and backend/auth:** requirements, architecture, Express setup, authentication, profile APIs and integration coordination.
- **Member 2 — Backend/data/integrations:** Mongoose models, post/account/notification APIs, AI, Cloudinary, scheduling, workers and connectors.
- **Member 3 — Mobile app/UI:** Expo setup, navigation, screens, API integration, device notifications and loading/error/empty states.

Ownership is shared: members review one another's work and understand the end-to-end publishing flow.

## Git workflow

- Keep `main` stable.
- Use feature branches such as `feature/auth-api`, `feature/create-post-screen` and `feature/scheduler-worker`.
- Open a pull request for every feature and obtain at least one review before merging.
- Commit small logical changes, for example `feat(posts): add draft update endpoint`.
- Integrate continuously instead of merging a complete implementation at the end.

## Security requirements

- Hash passwords with bcrypt or Argon2.
- Use short-lived access tokens and a secure refresh-token strategy.
- Store mobile credentials in Expo SecureStore.
- Encrypt OAuth access and refresh tokens at rest.
- Never expose social tokens or provider API keys to the mobile app or logs.
- Validate inputs and uploaded files; apply size limits and rate limits.
- Check ownership for every user-owned resource.
- Store scheduled times in UTC and use idempotency keys or locks to prevent duplicate publishing.
- Mock analytics must be clearly labelled as demonstration data.

## Testing checklist

Test authentication, authorization, draft CRUD and autosave, AI failures and timeouts, media MIME/size validation, mock publishing outcomes, partial success, scheduling after app closure, worker restart, cancellation, retries, duplicate prevention, notifications and mobile loading/offline/error states.

Before real platform publishing, review the selected platform's current official API, content rules, scopes, app review process, quotas and commercial terms.
