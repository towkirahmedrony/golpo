# AGENTS.md — Private Messaging Web App

> Project guidance for AI coding agents and human contributors.
> This document defines the product scope, architecture, engineering standards, security rules, and delivery expectations for a small private messaging web app intended for a limited group of people.

---

## 1. Project Goal

Build a lightweight, reliable, mobile-first private messaging web app for personal use.

The app should prioritize:

- Fast, dependable user-to-support messaging in a shared staff inbox.
- A clean and intuitive chat interface.
- Secure authentication and strict conversation privacy.
- Real-time message delivery and status updates.
- Simple deployment and low operational complexity.
- Maintainable code without unnecessary infrastructure.

This is a private-use application, not a public social network. Do not add complex enterprise features unless explicitly requested.

### Product principles

1. Keep the experience simple and familiar.
2. Make the mobile layout the primary design target.
3. Prefer Supabase-managed services over building and operating custom servers.
4. Keep authorization in the database (RLS) and trusted backend code, never only in the UI.
5. Avoid overengineering. Introduce abstractions only when they solve a real problem.
6. Do not silently expand the product scope.

---

## 2. Mandatory Preparation Before Coding

For every coding task—implementation, debugging, review, refactoring, or documentation that changes technical behavior—the agent MUST:

1. Read this `AGENTS.md` completely.
2. Load and follow the user's **Karpathy Guidelines** skill before starting work.
3. Load and follow the user's **unslop / antislop** skill before starting work.
4. Inspect the repository structure, existing code, package manager, scripts, and current implementation.
5. Read relevant project-specific instructions and skills, if present.
6. State assumptions and identify important unknowns before making changes when the task is ambiguous.
7. Make the smallest complete change that solves the requested problem.

Do not assume a particular coding agent or editor. Do not introduce OpenCode-specific setup, paths, flags, or agent names unless the user explicitly says to use OpenCode.

If a required skill is unavailable, say so clearly and proceed using the principles in this document; do not pretend the skill was loaded.

---

## 3. Technology Stack

Use the following stack unless the project already has a deliberate, documented alternative approved by the user.

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Frontend | React |
| Build tool | Vite |
| Styling | Tailwind CSS |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Backend logic | Supabase Edge Functions |
| Edge runtime | Deno + TypeScript |
| Real-time | Supabase Realtime |
| File storage | Supabase Storage |
| Hosting | Cloudflare Pages (or another user-approved static host) |

### Important architecture choice

This is a React SPA built with Vite. Do not migrate it to Next.js or add server-side rendering without an explicit request.

Supabase is the primary backend platform. Do not add a separate Express/Nest/Fastify server unless a concrete requirement cannot reasonably be met with Supabase Edge Functions and Supabase services.

---

## 4. High-Level Architecture

```text
                   React + Vite
                 TypeScript frontend
                         |
                  Supabase client
                         |
          +--------------+---------------+
          |              |               |
      Supabase Auth   PostgreSQL     Supabase Storage
                         |
                  Row Level Security
                         |
                 Supabase Realtime
                         |
               Live message updates

              React frontend
                    |
             Edge Function API
                    |
       Trusted server-side business logic
                    |
        Supabase database / Auth / Storage
```

### Direct client access vs Edge Functions

Use the Supabase client directly for normal operations when database permissions and RLS can safely enforce access. Examples:

- Sign in and sign out.
- Fetch the current user's conversations.
- Fetch messages from a conversation the user belongs to.
- Send a message through a permitted insert policy.
- Subscribe to authorized Realtime changes.
- Upload an attachment through a restricted Storage policy.

Use Edge Functions for trusted or privileged operations, such as:

- Creating a conversation while validating participants.
- Inviting or adding participants with membership checks.
- Operations involving service-role credentials.
- Sending push notifications through a trusted provider.
- Moderation or administrative actions.
- Complex workflows that must run atomically or must not be controlled by the browser.
- Validating webhooks from external services.

Do not route every ordinary database query through an Edge Function. That adds latency and complexity without automatically improving security.

Never expose the Supabase service-role key or any privileged secret in frontend code, browser storage, client-side environment variables, or public repositories.

---

## 5. Initial Product Scope

Build the smallest useful messaging experience first.

### Communication model — the only one

Golpo is a private **user-to-support** messaging platform, not a messenger and not a group chat.

- One regular user sends messages.
- Every authorised admin and moderator reads one shared support inbox.
- Any authorised staff member can reply to a user's conversation, and all staff see the same
  conversation and its history.
- A conversation belongs to one user, never to an individual staff member. Staff do not create a
  second conversation with the same user.
- Assignment to a staff member records responsibility; it never grants or removes access.

### MVP features

1. Sign up and sign in.
2. Sign out.
3. User profile with display name and optional avatar.
4. One conversation per user, created on first use.
5. Send and receive text messages in real time.
6. Conversation status: open, pending, resolved.
7. Shared staff inbox with user identity, last message preview, unread count, status and assignee.
8. Staff assignment, transfer and release.
9. Staff-only internal notes on a conversation.
10. Message timestamps, unread indicator and read status.
11. Responsive mobile-first chat interface.
12. Loading, empty, offline, and error states.

See `README.md` for the exact schema and policies the running app uses.

### Later features — only when requested

- Image, video, and document attachments.
- Voice messages.
- Message replies and reactions.
- Edit and delete messages.
- Typing indicators.
- Read receipts.
- Online presence and last-seen status.
- Push notifications.
- Audio/video calls.
- End-to-end encryption.

Do not implement all future features in the initial version. Keep the data model extensible, but avoid speculative abstractions.

---

## 6. Suggested Database Design

The exact schema must be checked against the existing repository and migration history before implementation. Do not recreate tables or overwrite existing data blindly.

A practical starting model:

### `profiles`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key; references `auth.users.id` |
| `display_name` | text | Required, validated |
| `avatar_path` | text | Optional Storage path |
| `created_at` | timestamptz | Default current timestamp |
| `updated_at` | timestamptz | Maintained on update |

### `staff_members`

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | Primary key; references `profiles.id` |
| `role` | text | `admin` or `moderator` |
| `created_at` | timestamptz | Default current timestamp |

Written by the service role only. There must be no client policy that lets an account grant itself
staff membership.

### `conversations`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `user_id` | uuid | The conversation's user; unique, so each user has one conversation |
| `assigned_staff_id` | uuid | Nullable; responsibility only, not ownership |
| `status` | text | `open`, `pending` or `resolved` |
| `created_at` | timestamptz | Default current timestamp |
| `updated_at` | timestamptz | Updated when appropriate |
| `last_message_at` | timestamptz | Updated when a message lands |

### `conversation_reads`

| Column | Type | Notes |
|---|---|---|
| `conversation_id` | uuid | References conversations |
| `user_id` | uuid | References profiles/auth users |
| `last_read_at` | timestamptz | The reader's cursor |

One row per reader: the user's cursor and each staff member's cursor. Only the owner of the row may
write it.

### `conversation_internal_notes`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `conversation_id` | uuid | References conversations |
| `author_id` | uuid | The staff member who wrote it |
| `body` | text | Validated length |
| `created_at` | timestamptz | Default current timestamp |

Staff only, in every policy. A user must never be able to read a note.

### `messages`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `conversation_id` | uuid | References conversations |
| `sender_id` | uuid | References auth user |
| `sender_role` | text | `user` or `staff`, set by the database, never by the client |
| `body` | text | Message content; validate length |
| `created_at` | timestamptz | Default current timestamp |
| `updated_at` | timestamptz | Optional edit timestamp |
| `deleted_at` | timestamptz | Optional soft-delete timestamp |

Add an index on `(conversation_id, created_at desc)` and any additional indexes justified by real queries.

### Schema rules

- Use foreign keys and appropriate delete behavior.
- Add database constraints for invariants that must always hold.
- Use migrations for schema changes; do not rely on manual dashboard-only edits.
- Avoid storing redundant data unless there is a clear performance reason.
- Never store passwords in application tables.
- Do not store secrets in database rows accessible to normal users.
- Decide and document whether message deletion is soft-delete or hard-delete before implementing it.
- Validate message length and reject empty or whitespace-only messages.

---

## 7. Security and Authorization

Security is a core requirement, even for a small private app.

### Row Level Security

Enable RLS on every table exposed through the Supabase API.

Policies must enforce at least:

- A user can read and update only their own profile, except for explicitly public profile fields.
- A user can read a conversation only if they are a member.
- A user can read messages only if they are a member of the message's conversation.
- A user can insert a message only as themselves and only into a conversation they belong to.
- A user cannot add themselves or another person to arbitrary conversations by directly editing membership rows.
- A user cannot change message ownership or conversation ownership through an update.
- A user cannot read private storage objects belonging to conversations they are not part of.

Do not trust a `user_id`, `sender_id`, role, or membership claim supplied by the browser. Validate identity with the authenticated Supabase user and enforce authorization in RLS or trusted Edge Function code.

### Edge Function security

- Validate the JWT/authenticated user for user-specific functions.
- Validate all input on the server.
- Check conversation membership and permissions for every sensitive action.
- Apply sensible request size and message length limits.
- Return safe, predictable error responses.
- Do not return stack traces, secrets, or internal database details to clients.
- Use service-role credentials only inside Edge Functions when truly necessary.
- Never disable JWT verification for a function that performs private user operations.
- If a function must be public (for example, a webhook), verify its signature or use an appropriate authentication mechanism.

### Frontend security

- Treat frontend validation as a usability feature, not an authorization boundary.
- Do not put service-role keys, provider secrets, or private credentials in `VITE_*` variables.
- Do not use `dangerouslySetInnerHTML` for message content.
- Render message text as text; prevent script/HTML injection.
- Avoid logging message bodies, access tokens, or personal data in production.
- Do not persist sensitive message content unnecessarily in local storage.

### Privacy

- Do not expose a public directory of all users unless explicitly required.
- Return only the profile fields needed by the UI.
- Avoid revealing email addresses to other users by default.
- Ensure private conversations and attachments are inaccessible to non-members.

---

## 8. Real-Time Messaging

Use Supabase Realtime for live updates.

### Expected flow

1. Load the user's conversation list.
2. Load a page of messages for the selected conversation.
3. Subscribe to message inserts for that conversation.
4. Add incoming messages to the UI without duplicating existing messages.
5. Reconcile optimistic messages with the server response.
6. Unsubscribe when leaving the conversation or unmounting the component.
7. Reconnect and refresh relevant data after network recovery.

### Reliability requirements

- Do not assume Realtime events are a permanent message history.
- PostgreSQL is the source of truth.
- Fetch messages from the database on initial load and after reconnect when needed.
- Handle duplicate events safely using message IDs.
- Sort messages consistently by timestamp and a stable tie-breaker.
- Avoid creating one subscription per message.
- Clean up subscriptions to prevent memory leaks.
- Handle permission errors and expired sessions.
- Do not subscribe to conversations the user is not authorized to access.

### Message sending

- Disable or guard repeated submission while a send is pending.
- Support Enter to send and Shift+Enter for a newline if the UI uses a multiline composer.
- Preserve the draft when sending fails.
- Show a retry action for failed sends.
- Use optimistic UI only if it can reconcile safely with the database response.
- Never display a message as permanently sent before the server confirms it.

---

## 9. Frontend Structure and Code Quality

Follow the existing repository conventions. If the project is new, use a clear structure similar to:

```text
src/
  app/
    App.tsx
    routes.tsx
  components/
    ui/
    layout/
  features/
    auth/
      components/
      hooks/
      services/
      types.ts
    chat/
      components/
      hooks/
      services/
      types.ts
    profile/
      components/
      services/
      types.ts
  lib/
    supabase.ts
    env.ts
  hooks/
  styles/
  types/
```

Supabase migrations and Edge Functions should remain in the Supabase project structure, typically:

```text
supabase/
  migrations/
  functions/
    function-name/
      index.ts
```

### TypeScript rules

- Use strict TypeScript settings where practical.
- Avoid `any`; use proper types or `unknown` with validation.
- Keep database row types and UI view-model types distinct when useful.
- Prefer small, focused components and functions.
- Avoid giant components that mix data fetching, state, and presentation.
- Do not introduce a global state library unless the app genuinely needs one.
- Prefer React state/context or a small existing solution for the MVP.
- Reuse the Supabase client instance; do not create a new client in every component.
- Keep environment access centralized and validate required variables at startup.

### Data fetching

- Avoid fetching the same data repeatedly without need.
- Use pagination for message history.
- Fetch the latest messages first, then load older messages on demand.
- Avoid unbounded queries.
- Add database indexes based on actual query patterns.
- Keep loading and error states explicit.

---

## 10. UI and UX Standards

The app should feel like a polished, modern messaging product while remaining lightweight.

### Design direction

- Mobile-first and responsive.
- Clean visual hierarchy.
- Comfortable message spacing and readable typography.
- Clear distinction between sent and received messages.
- Simple conversation list.
- Sticky message composer that respects mobile keyboard behavior.
- Consistent spacing, radius, borders, and interaction states.
- Use subtle transitions; avoid excessive animation.
- Support narrow screens without horizontal overflow.

### Required UI states

Every major screen should handle:

- Initial loading.
- Empty state.
- Error state with a useful recovery action.
- Offline or reconnecting state where relevant.
- Disabled/pending action state.
- Long names and long messages.
- No avatar or missing optional profile data.

### Accessibility

- Use semantic HTML.
- Ensure keyboard navigation works.
- Provide visible focus states.
- Use accessible labels for icon-only buttons.
- Maintain sufficient text contrast.
- Do not communicate status using color alone.
- Respect reduced-motion preferences.

Do not add decorative UI that makes the app slower or harder to use.

---

## 11. File Attachments (When Requested)

Use Supabase Storage with private buckets by default.

- Validate file type and size on both client and trusted server-side paths where applicable.
- Use random or safely generated object names; do not trust user-provided paths.
- Restrict uploads to authenticated users and authorized conversation members.
- Use Storage RLS policies.
- Use signed URLs or authorized downloads for private files.
- Do not make private chat attachments publicly readable.
- Avoid loading full-size images in the chat list; use thumbnails where appropriate.
- Do not assume that a file extension proves the file's actual content type.

Do not implement attachments in the MVP unless requested.

---

## 12. Environment Variables and Configuration

Use only public Supabase client values in the browser:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

These values are intended for client use; security must come from RLS and correct authorization policies.

Secrets such as service-role keys, notification credentials, webhook secrets, and third-party API keys must be configured as Supabase Edge Function secrets or in the appropriate trusted hosting environment.

Rules:

- Commit an `.env.example` with variable names and empty/example values only.
- Never commit real `.env` files or credentials.
- Never prefix a secret with `VITE_`.
- Validate required environment variables and show a clear startup error if missing.
- Do not print secrets in logs.

---

## 13. Testing and Verification

Use the project's existing test and lint setup. Do not add a large testing framework without a reason.

At minimum, verify:

### Authentication
- Sign-up and sign-in work.
- Sign-out works.
- Session restoration works after refresh.
- Expired or invalid sessions are handled safely.

### Authorization
- User A cannot read User B's private conversation.
- A non-member cannot read messages by guessing a conversation ID.
- A user cannot send a message as another user.
- A user cannot add arbitrary participants through direct client requests.
- Private attachments cannot be accessed by non-members.

### Messaging
- Messages persist after refresh.
- Real-time incoming messages appear once.
- Duplicate events do not create duplicate UI messages.
- Failed sends preserve the draft and can be retried.
- Older messages load without losing the current scroll position.
- Reconnection restores a correct message history.

### UI
- Mobile and desktop layouts work.
- Empty, loading, error, and offline states are usable.
- Keyboard and screen-reader basics work.

### Before declaring completion

- Run the available typecheck, lint, and build scripts.
- Run relevant tests.
- Review the final diff.
- Check for accidental secrets or unrelated changes.
- Report what was changed, what was tested, and what remains unverified.

Never claim a test passed if it was not actually run.

---

## 14. Performance and Cost Awareness

This is a small private app. Keep resource usage proportional to actual use.

- Use pagination; never load an unlimited message history.
- Avoid unnecessary Realtime subscriptions.
- Unsubscribe when components unmount or conversations change.
- Avoid polling when Realtime is suitable.
- Optimize images before upload when appropriate.
- Lazy-load nonessential routes and heavy components.
- Avoid unnecessary dependencies.
- Avoid expensive database queries and missing indexes.
- Do not create an Edge Function for every simple database operation.
- Be mindful of Supabase free-tier quotas and current product limits; verify current limits before making cost claims.

---

## 15. Deployment

### Frontend

The Vite app can be deployed to Cloudflare Pages or another static hosting provider.

Typical build settings:

- Build command: `npm run build`
- Output directory: `dist`

Use the package manager and lockfile already present in the repository. Do not replace package managers casually.

Configure the SPA fallback/redirect behavior required by the chosen host so direct navigation to app routes works.

### Supabase

- Apply schema changes through migrations.
- Deploy Edge Functions through the Supabase CLI or the project's approved deployment workflow.
- Configure function secrets outside source control.
- Verify RLS and Storage policies in the deployed project.
- Keep development and production environments separate when practical.

Do not run destructive database commands against production without explicit approval and a verified backup/recovery plan.

---

## 16. Git and Change Management

- Inspect `git status` before editing.
- Do not discard, overwrite, or reformat unrelated user changes.
- Do not reset, force-push, or rewrite shared history unless explicitly requested.
- Keep changes focused and reviewable.
- Use clear commit messages if asked to commit.
- Do not commit secrets, build artifacts, local databases, or temporary files.
- Do not make a commit unless the user requests it or the established workflow explicitly requires it.

---

## 17. Agent Workflow for Every Task

Use this sequence:

1. **Understand:** Restate the requested outcome briefly and identify constraints.
2. **Prepare:** Read this file, load Karpathy Guidelines and unslop/antislop skills, and inspect relevant project instructions.
3. **Inspect:** Review relevant files, data flow, migrations, RLS, and existing tests before editing.
4. **Plan:** Give a short implementation plan for nontrivial work. For tiny obvious fixes, keep the plan brief.
5. **Implement:** Make the smallest complete change. Preserve existing conventions.
6. **Verify:** Run relevant checks and test both success and failure paths where practical.
7. **Review:** Inspect the diff for regressions, security issues, dead code, and unrelated changes.
8. **Report:** Summarize changed files, behavior, checks run, and known limitations.

### Stop and ask before proceeding when

- The request could delete or irreversibly alter user data.
- A production migration is destructive or risky.
- The requirements conflict with existing behavior and the intended outcome is unclear.
- A security-sensitive product decision is missing (for example, who may discover users or create conversations).
- A required credential, external service, or permission is unavailable.

Do not ask questions whose answers can be safely established by inspecting the repository.

---

## 18. Explicit Non-Goals

Unless the user asks, do not:

- Migrate the app to Next.js.
- Add a separate always-on Node.js backend.
- Add Redis, Kafka, or other infrastructure for a small private app.
- Build a custom WebSocket server when Supabase Realtime is sufficient.
- Implement voice/video calling.
- Claim the app has end-to-end encryption merely because it uses HTTPS or Supabase.
- Expose a public user directory.
- Implement user-to-user messaging, user-created group conversations, or a separate admin copy of a
  user's conversation.
- Add complex role systems or enterprise administration.
- Add unnecessary analytics, tracking, or advertising.
- Overbuild for hypothetical scale.

---

## 19. Definition of Done

A task is complete only when:

- The requested behavior is implemented.
- The implementation follows this document and existing project conventions.
- Database access is protected by correct RLS policies where applicable.
- No privileged secrets are exposed to the browser.
- Relevant loading, error, and empty states are handled.
- Relevant checks have been run and accurately reported.
- The final diff contains no unrelated changes.
- Any remaining risks or unverified behavior are stated clearly.

**Core rule:** Build a small, secure, dependable messaging app. Prefer clarity and correctness over unnecessary complexity.
