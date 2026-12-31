# Golpo (গল্প)

A private support inbox. People who use Golpo write to the support team; the whole team works out
of one shared inbox. Golpo is Bengali for "story": the app is a quiet, reliable thread between a
person and the people who answer them, not a newsfeed or a directory.

There is exactly one communication model: user to support team. A user has one conversation, which
belongs to them and is readable by every authorised admin and moderator. Assignment to a staff
member is organisational and never ownership.

Everything is built on Supabase, so there is no server to run.

---

## What it does

### The user's side

- **One support thread.** Open the app and write. The thread is created on first use.
- **Real time.** Replies arrive without a refresh, with unread counts and sent/read ticks driven by
the team's read cursor.
- **Attachments.** Up to four images or documents per message. Images preview before sending and
  open in a full-screen viewer with a download link; documents show their name, type and size with
  a download action.
- **Replies.** Quote any message, with the sender and the original text or attachment in the
  preview. Tapping the quote jumps to the original.
- **History.** The last 30 messages load first; older pages load on scroll, keeping the position.
- **States.** Loading, empty, error with retry, and offline notices.
- **Themes.** Light, dark, or follow the system.

### Studio — the staff side

Staff never see the user chat. They work in **Studio**, a separate interface with its own sidebar,
header and dashboard, at `/studio`. The old `/inbox` links redirect there.

- **Overview.** Conversations by status, unassigned threads, registered users, staff and message
  counts, all counted from the database on each load.
- **Shared inbox.** `/studio/inbox`. Every admin and moderator sees every conversation, with the
  user's name, last message preview, unread count, status and who it is assigned to.
- **Search and filters.** Filter by status (open, pending, resolved), by assignment (anyone,
  unassigned, assigned to you), and search names and message text.
- **Replying.** Staff reply into the same thread. Each reply shows which staff member sent it.
- **Assignment.** An admin assigns a conversation to any staff member or clears it; a moderator can
  take a free conversation for themselves, release their own, or hand it back.
- **Status.** Open, pending and resolved. A staff reply moves an open thread to pending; a new user
  message reopens a pending or resolved one.
- **Internal notes.** A separate, staff-only record per conversation, with its own composer.
- **Users.** `/studio/users`, admin only. Every registered account with the state of its thread,
  searchable by name, with a link into the conversation.
- **Team.** `/studio/team`, admin only. Grant Studio access by email, change a role, or remove
  access. The last admin cannot be demoted or removed; removing someone frees their conversations.
- **Analytics.** `/studio/analytics`, admin only. New threads and messages in the last 30 days,
  answered and unanswered threads, the first reply time, and what each staff member has answered.
- **Settings.** `/studio/settings`, admin only. Appearance and the role rules the database enforces.

Not included, on purpose: user-to-user messaging, group chats, voice notes, presence, push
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
| Storage      | Supabase Storage (private buckets)         |
| Backend code | SQL functions in PostgreSQL (no Edge Function) |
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
│   │   ├── chat/                  Message thread, list, composer, attachments, services
│   │   ├── support/               User support chat, inbox list and context, internal notes
│   │   ├── studio/                Studio shell, dashboard, inbox, users, team, analytics
│   │   └── profile/               Profile dialog, avatar URL cache
│   ├── hooks/                     Theme, online status
│   ├── lib/                       Supabase client, env, time, message helpers
│   ├── styles/index.css           Design tokens and base styles
│   ├── test/setup.ts              jsdom setup
│   └── types/db.ts                Row types that mirror the SQL schema
├── supabase/
│   ├── migrations/20260101000000_init.sql
│   ├── migrations/20260102000000_message_server_time.sql
│   ├── migrations/20260103000000_attachments_replies_reactions_reads.sql
│   ├── migrations/20260104000000_support_inbox.sql
│   ├── migrations/20260105000000_studio.sql
│   ├── bootstrap_first_admin.sql First staff account, run by hand in the SQL Editor
│   └── tests/support_rls.sql     Authorization boundary tests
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

Open your Supabase project, then **SQL Editor**, and run each file in
`supabase/migrations/` in order (the five files dated 20260101 to 20260105).

The first migration creates the initial tables, their indexes and constraints, every RLS policy,
the trusted SQL functions, the Realtime publication entry, and the private `avatars` storage
bucket. The second puts message timestamps under the server clock. The third adds attachments,
replies, reactions and read receipts, plus the private `attachments` bucket. The fourth replaces
the one-to-one model with the support inbox: `staff_members`, the conversation owner, status and
assignment, `conversation_reads`, `conversation_internal_notes` and the staff-only policies.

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

### 5. Bootstrap the first admin

Staff membership is never written by the app: `staff_members` has no insert or update policy and no
grant to `authenticated`, so a browser cannot make anyone staff. The first admin is created by hand,
once, with `supabase/bootstrap_first_admin.sql`.

1. The person signs up at `/auth` and confirms their address.
2. Open **SQL Editor**, paste `supabase/bootstrap_first_admin.sql`, and set `v_email` to their
   address. Leave `v_role` as `admin`.
3. Run the file. It fails loudly if no confirmed account matches that address, so a typo cannot
   create a ghost admin. The roster it prints at the end is the check.
4. Sign in as that account. Golpo sends staff to `/inbox`.

Run the same file with another address and `v_role` set to `moderator` to add the rest of the team.
Running it again for an existing staff member changes their role.

Roles: an **admin** can assign a conversation to any staff member and sees the whole roster. A
**moderator** can reply, change status, keep notes, and assign a free conversation to themselves.
They cannot hand work to someone else or take a conversation another staff member holds.

### 6. Run it

```bash
npm run dev
```

Open http://localhost:5173. A staff account is sent to `/studio`; anyone else lands in their own
support chat, which is created the first time they open it. A second browser profile is the easiest
way to write as a user while working the inbox in Studio.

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

Access is the conversation's own user, or any staff member (`is_staff()`).

| Table                           | Read                                        | Write                                                  |
| ------------------------------- | ------------------------------------------- | ------------------------------------------------------ |
| `profiles`                      | Any signed-in user                          | Update your own row only                               |
| `staff_members`                 | Your own row; admins read the roster        | None from the client; service role only                |
| `conversations`                 | Its own user, or any staff member            | None from the client; created by a trusted function     |
| `conversation_reads`            | Anyone with access to that conversation     | Insert and update your own cursor only                 |
| `messages`                      | Anyone with access to that conversation     | None from the client; written by `send_message()`       |
| `message_attachments`           | Anyone with access to that conversation     | Senders, on their own message                          |
| `message_reactions`             | Anyone with access to that conversation     | Insert and delete your own only                        |
| `conversation_internal_notes`   | Staff only                                  | Staff, as themselves only                              |

Additional rules enforced by the database:

- A user has exactly one conversation: `conversations.user_id` is not null and unique, and it is
  created only by `get_or_create_my_conversation()`. There is no insert policy on `conversations`.
- There is no update policy on `conversations`. Status changes go through
  `set_conversation_status()`, and assignment through `assign_conversation()`, both of which refuse
  a signed-out caller and a non-staff account.
- `assign_conversation()` is where the role difference lives: an admin may name any staff member or
  clear the assignment; a moderator may only name themselves and may not take a thread that someone
  else holds.
- `messages.sender_role` is set by `send_message()` from the caller's identity: the conversation's
  own user writes as `user`, staff write as `staff`, and nobody else writes at all. The client never
  supplies it.
- There is no insert, update or delete policy on `messages`: the function is the only writer, so the
  sender and the role cannot disagree, and a message cannot be rewritten after it is written.
- A `before insert` trigger on `messages` overwrites `created_at`, `updated_at` and `deleted_at`, so
  a sender cannot backdate or post-date their own row to reorder a thread.
- The same trigger moves the status on where the rules say so: a staff reply to an open thread marks
  it `pending`, and a user message reopens a `pending` or `resolved` one.
- `conversation_internal_notes` has policies for staff only, so a user querying the table gets
  nothing back. A note is always written as its author.
- Studio is gated twice. The `/studio` routes hide themselves from a non-staff account, and every
  Studio call is a `SECURITY DEFINER` function that raises `not_staff` or `not_admin` for the rest:
  `studio_overview()` for staff, and `studio_analytics()`, `studio_staff_activity()`,
  `studio_list_users()`, `studio_add_staff()`, `studio_set_staff_role()` and `studio_remove_staff()`
  for admins. A moderator calling one of the admin functions gets nothing.
- `is_admin()` is NULL rather than false for an account that is not staff at all, so the Studio
  functions test `is_admin() is not true` and a plain `not` never leaves a check open.
- Studio cannot lock the project out: the last admin cannot be demoted (`last_admin`), an admin
  cannot remove their own access, and removing a staff member returns their conversations to the
  unassigned pool.
- Triggers protect identity columns. A permitted update cannot change a profile's id and creation
  time.
- Email addresses never leave `auth.users`. Other users only ever see `display_name` and
  `avatar_path`.
- The `avatars` bucket is private. Images are read through short-lived signed URLs, and a user can
  only write inside their own `<user-id>/` folder.
- `list_my_conversation()` and `list_support_inbox()` are `SECURITY DEFINER` and return rows only for
  the caller: the first for their own thread, the second for staff.
- The `attachments` bucket is private and keyed by conversation: the first folder of every object is
  a conversation id, and the storage policies only allow someone with access to that conversation to
  read or upload. Only the uploader can delete an object.
- A reaction carries `user_id` and is checked against `auth.uid()`, and the primary key
  `(message_id, user_id, emoji)` makes a duplicate reaction impossible.
- Read state is one `conversation_reads` row per reader, which only its owner may write. A user
  never writes a staff member's cursor.

---

## Database schema

| Table                          | Columns                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `profiles`                     | `id` (PK, → `auth.users`), `display_name`, `avatar_path`, `created_at`, `updated_at`         |
| `staff_members`                | `user_id` (PK, → `profiles`), `role` (`admin` or `moderator`), `created_at`                  |
| `conversations`                | `id` (PK), `user_id` (unique, → `profiles`), `assigned_staff_id`, `status` (`open`, `pending`, `resolved`), `created_at`, `updated_at`, `last_message_at` |
| `conversation_reads`           | `conversation_id`, `user_id` (PK together), `last_read_at`                                    |
| `conversation_internal_notes`  | `id` (PK), `conversation_id`, `author_id`, `body`, `created_at`                              |
| `messages`                     | `id` (PK), `conversation_id`, `sender_id`, `sender_role` (`user` or `staff`), `client_id`, `body`, `reply_to_id`, `attachment_count`, `created_at`, `updated_at`, `deleted_at` |
| `message_attachments`          | `id` (PK), `message_id`, `storage_path`, `file_name`, `mime_type`, `size_bytes`, `width`, `height`, `created_at` |
| `message_reactions`            | `message_id`, `user_id`, `emoji` (PK together), `created_at` |

`messages.client_id` is generated by the browser for each send and uniquely keyed with the sender,
which makes a retry idempotent and lets the optimistic row be matched to the row the server saved.

Functions:

- `get_or_create_my_conversation()` — returns the caller's thread id, creating it if needed, with an
  advisory lock so two tabs cannot make two threads.
- `list_my_conversation()` — the user's own thread in one round trip: status, last message, unread
  count, and when the team last read it.
- `list_support_inbox(status, search, assigned, unassigned)` — the staff inbox in one round trip:
  the user, the assignee, the last message and the caller's unread count.
- `assign_conversation(conversation, staff)` and `set_conversation_status(conversation, status)` —
  the staff-only writes on a conversation.
- `is_staff()`, `is_admin()`, `staff_role()`, `can_access_conversation(id)` — the RLS helpers.
- `handle_new_user()` — creates a profile when an account is created.
- `send_message(conversation, client_id, body, attachments, reply_to)` — the single write path for
  a message, its reply link and its attachments.
- `can_access_attachment(name)` — the storage policy helper: true only inside a conversation the
  caller can read.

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

The unit suite covers the pieces that are easy to get wrong: message ordering and de-duplication
(optimistic rows, Realtime events, retries), day dividers, auth error copy, the modal's keyboard
focus loop, the crash screen, and the rendered message bubbles and sign-in form (through jsdom).

Authorization is tested against the database, not in jsdom:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/support_rls.sql
```

The file runs inside one transaction that is rolled back, so it leaves nothing behind. It creates
two users, an admin and a moderator, then checks the limits: a user cannot read or write another
user's conversation, cannot insert a message directly, cannot read internal notes, cannot make
itself staff, and cannot change a status or an assignment; staff can read and reply, and a
moderator cannot assign a conversation to someone else.

What is **not** verified in this repository: the live UI against a real project. Sign-up, Realtime
delivery and storage uploads must be checked against your own project.

---

## Notes and limits

- Messages are plain text, rendered as text. Nothing is injected as HTML.
- Attachments are capped at 4 per message, 5 MB per image and 10 MB per document, and must be on the
  allowed type list checked in the composer, in the bucket and by the database.
- Byte-level upload progress is not available from the Supabase storage client, so the composer
  shows an uploading state per send and keeps the files when an upload fails.
- Message history is paginated at 30 rows per request.
- Realtime is a delivery hint, never the source of truth: the database is fetched on load, after
  every reconnect and when the browser comes back online, and every row is keyed by id so a
  duplicate event cannot duplicate a bubble.
- Older pages are fetched with a `(created_at, id)` keyset, so two messages written in the same
  instant cannot hide each other at a page boundary.
- `deleted_at` exists in the schema for a future soft delete; it is never set.
- A user has exactly one conversation. There is no user-to-user messaging, no group chat, and no
  per-admin copy of the same thread: `conversations.user_id` is unique.
- Assignment is organisation, not ownership. Every staff member can read every conversation; the
  assignee is who is expected to answer it.
- Realtime is used for new messages, conversation status and assignment changes, read cursors and
  internal notes. It respects RLS, so a user subscribes only to their own thread.
