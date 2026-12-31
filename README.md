# Golpo (গল্প)

A small private messaging app for one-to-one conversations between people who know each other.
Golpo is Bengali for "story": the point is a quiet, reliable thread between two people, not a
newsfeed or a directory.

Version 1.0 is feature-complete for that job: sign up, find someone, write, and get the reply as it
arrives. Everything is built on Supabase, so there is no server to run.

---

## What it does

- **Accounts.** Email and password sign-up, sign-in, sign-out, and session restore on reload.
- **Profiles.** Display name, avatar upload (stored in a private bucket), appearance setting.
- **One-to-one chat.** Send and receive text messages in real time, with optimistic sending, a
  sending indicator, and a retry action on a failed send.
- **Conversation list.** Latest message preview, timestamps, unread counts, search by name or text,
  ordered by the most recent message.
- **New conversation.** Search the people who have joined Golpo and open a thread with one of them.
- **History.** The last 30 messages load first; older pages load when you scroll to the top, and
  the scroll position is kept.
- **States.** Loading skeletons, empty states, error states with a retry, and an offline notice.
- **Themes.** Light, dark, or follow the system.

Not in 1.0, on purpose: group chats, attachments, voice notes, read receipts, presence, push
notifications, calls.

---

## Technology

| Layer        | Choice                                     |
| ------------ | ------------------------------------------ |
| Language     | TypeScript (strict)                        |
| Frontend     | React 19 + Vite                            |
| Styling      | Tailwind CSS 4 with CSS-variable design tokens |
| Routing      | React Router                               |
| Icons        | lucide-react                               |
| Database     | Supabase PostgreSQL                        |
| Auth         | Supabase Auth                              |
| Realtime     | Supabase Realtime (Postgres changes)       |
| Storage      | Supabase Storage (private `avatars` bucket) |
| Backend code | Supabase Edge Functions (Deno)             |
| Tests        | Vitest, Testing Library, jsdom             |
| Hosting      | Cloudflare Pages (static build)            |

This is a single-page app. There is no Next.js, no Express server, and no custom WebSocket layer.

---

## Project structure

```text
golpo/
├── AGENTS.md                      Engineering rules for this repository
├── public/_redirects              Cloudflare Pages SPA fallback
├── src/
│   ├── app/                       App shell, routes, setup and loading screens
│   ├── components/
│   │   ├── layout/                Brand mark and wordmark
│   │   └── ui/                    Button, Field, Avatar, Modal, Toast, Skeleton
│   ├── features/
│   │   ├── auth/                  AuthProvider, AuthPage, error copy
│   │   ├── chat/                  Conversations, messages, composer, dialogs
│   │   └── profile/               Profile dialog, avatar URL cache
│   ├── hooks/                     Theme, online status
│   ├── lib/                       Supabase client, env, time, message helpers
│   ├── styles/index.css           Design tokens and base styles
│   ├── test/setup.ts              jsdom setup
│   └── types/db.ts                Row types that mirror the SQL schema
├── supabase/
│   ├── migrations/20260101000000_init.sql
│   ├── migrations/20260102000000_message_server_time.sql
│   └── functions/create-conversation/index.ts
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Getting started

### 1. Requirements

- Node.js 20 or newer (22 recommended) and npm
- A Supabase project (free tier is enough)
- The Supabase CLI, only if you want to apply migrations and deploy functions from the terminal

### 2. Install

```bash
npm install
```

### 3. Create the Supabase tables

Open your Supabase project, then **SQL Editor**, then paste the contents of
`supabase/migrations/20260101000000_init.sql` and run it once, followed by
`supabase/migrations/20260102000000_message_server_time.sql`.

The first migration creates the four tables, their indexes and constraints, every RLS policy, the
trusted SQL functions, the Realtime publication entry, and the private `avatars` storage bucket.
The second one puts message timestamps under the server clock.

With the CLI instead:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### 4. Configure the app

```bash
cp .env.example .env
```

Fill in both values from **Project Settings → API**:

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your anon public key>
```

These two values are meant for the browser. Access control comes from RLS, not from hiding them.
Never put a service-role key or any other secret in a `VITE_` variable.

### 5. Optional: deploy the Edge Function

`create-conversation` is the trusted entry point for starting a thread. It validates the request,
reads the caller's identity from the verified JWT, and calls the same SQL function the app falls
back to.

```bash
supabase functions deploy create-conversation
```

The app works without it: if the function is missing, the browser calls the SQL function
`get_or_create_direct_conversation` directly, and that function enforces the same rules. Deploying
the function simply keeps conversation creation behind a server-side door.

### 6. Run it

```bash
npm run dev
```

Open http://localhost:5173. Create two accounts (a second browser profile or a private window is
the easiest way to test a conversation with yourself), then start a conversation from the plus
button.

> If your Supabase project requires email confirmation, each new account must confirm its address
> before it can sign in. You can turn that requirement off under **Authentication → Providers →
> Email** while testing with people you know.

---

## Scripts

| Command             | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Vite dev server on port 5173          |
| `npm run build`     | Type-check, then build to `dist/`     |
| `npm run preview`   | Serve the production build locally    |
| `npm run typecheck` | `tsc --noEmit`                        |
| `npm run lint`      | ESLint                                |
| `npm test`          | Vitest (unit and component tests)     |

---

## How access is controlled

Permissions live in PostgreSQL, not in the browser.

| Table                 | Read                                              | Write                                                |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| `profiles`            | Any signed-in user                                | Update your own row only                             |
| `conversations`       | Members only                                      | None from the client; created by a trusted function   |
| `conversation_members`| Members of that conversation                      | Update your own `last_read_at` only                   |
| `messages`            | Members of that conversation                      | Insert as yourself into a conversation you belong to  |

Additional rules enforced by the database:

- There is no insert policy on `conversations` or `conversation_members`, so a browser cannot add a
  participant to a thread or invent a thread. Both happen inside `get_or_create_direct_conversation`,
  a `SECURITY DEFINER` function that reads the caller from `auth.uid()`.
- There is no update or delete policy on `messages`: a message body cannot be rewritten after it is
  written.
- A `before insert` trigger on `messages` overwrites `created_at`, `updated_at` and `deleted_at`, so
  a sender cannot backdate or post-date their own row to reorder a thread.
- Triggers protect identity columns. A permitted update cannot change a membership's conversation or
  user, or a profile's id and creation time.
- Email addresses never leave `auth.users`. Other users only ever see `display_name` and
  `avatar_path`.
- The `avatars` bucket is private. Images are read through short-lived signed URLs, and a user can
  only write inside their own `<user-id>/` folder.
- `list_conversations()` is `SECURITY DEFINER` and only ever returns rows for `auth.uid()`.

---

## Database schema

| Table                  | Columns                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `profiles`             | `id` (PK, → `auth.users`), `display_name`, `avatar_path`, `created_at`, `updated_at`         |
| `conversations`        | `id` (PK), `type` (`direct`), `created_by`, `created_at`, `updated_at`                       |
| `conversation_members` | `conversation_id`, `user_id` (PK together), `joined_at`, `last_read_at`                      |
| `messages`             | `id` (PK), `conversation_id`, `sender_id`, `client_id`, `body`, `created_at`, `updated_at`, `deleted_at` |

`messages.client_id` is generated by the browser for each send and uniquely keyed with the sender,
which makes a retry idempotent and lets the optimistic row be matched to the row the server saved.

Functions:

- `get_or_create_direct_conversation(other_user)` — returns the thread id, creating it if needed,
  with an advisory lock so two clicks cannot make two threads.
- `list_conversations()` — the conversation list in one round trip: other participant, last message,
  unread count.
- `is_conversation_member(conversation_id)` — the RLS helper.
- `handle_new_user()` — creates a profile when an account is created.

---

## Deploying to Cloudflare Pages

| Setting                | Value           |
| ---------------------- | --------------- |
| Build command          | `npm run build` |
| Build output directory | `dist`          |
| Environment variables  | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |

`public/_redirects` already sets the SPA fallback, so deep links such as `/c/<id>` resolve.
In Supabase, add the Pages URL under **Authentication → URL Configuration** so auth redirects stay
on your domain.

---

## Testing

```bash
npm test
```

The suite covers the pieces that are easy to get wrong: message ordering and de-duplication
(optimistic rows, Realtime events, retries), day dividers, auth error copy, the modal's keyboard
focus loop, the crash screen, and the rendered chat bubbles and sign-in form (through jsdom).

What is **not** verified in this repository: anything that needs a live Supabase project. Sign-up,
Realtime delivery, RLS enforcement and storage uploads must be checked against your own project.

---

## Notes and limits

- Messages are plain text, rendered as text. Nothing is injected as HTML.
- Message history is paginated at 30 rows per request.
- Realtime is a delivery hint, never the source of truth: the database is fetched on load, after
  every reconnect and when the browser comes back online, and every row is keyed by id so a
  duplicate event cannot duplicate a bubble.
- Older pages are fetched with a `(created_at, id)` keyset, so two messages written in the same
  instant cannot hide each other at a page boundary.
- `deleted_at` exists in the schema for a future soft delete; version 1.0 never sets it.
- Only one-to-one conversations are supported. `conversations.type` is constrained to `direct`.
