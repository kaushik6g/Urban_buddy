# UrbanBuddy

UrbanBuddy helps people in a campus, residential community, or workplace report local problems and follow them through resolution. A resident can report a leaking pipe with a photo and location. Their community admin can review the evidence, record what is being done, and tell the reporter when the repair is complete.

[Open UrbanBuddy](https://urban-buddy-delta.vercel.app/) · [API health check](https://urban-buddy-api.vercel.app/api/health)

## How a report moves through the app

1. **Join a community.** An admin registers a community and chooses a permanent invite code or lets UrbanBuddy generate one. Citizens enter the code at registration. Returning users sign in with email and password.
2. **Report an issue.** The citizen adds a title, description, category, and coordinates from GPS or manual entry. They can include an address and JPEG or PNG photos. New reports enter the review queue as **Pending**.
3. **Review and track the work.** The community admin approves or rejects the report. After approval, the admin can mark it **In Progress** or **Resolved** and leave a comment. Rejections include a reason.
4. **Follow the outcome.** The citizen dashboard shows status counts, recent reports, and a dated feed of decisions and point changes. Profile holds the full issue details, rejected reports, and deletion history.

Approval awards **15 points**. Resolving an approved report adds **35**, bringing its total to **50**. Rejecting or deleting a report removes the points it earned. The community leaderboard ranks citizen accounts by points.

## Accounts, review and recovery

- **Registration** checks the full birth date against the current date in India. People aged 18 through 100 can register. Resident signup returns the new account and community together. A duplicate email prompts the resident to sign in.
- **Account recovery** provides five single-use, 10-character backup codes. Generating a set replaces the previous set and enables the current community admin to issue a temporary code. The admin confirms their password and shares the code privately. It expires after ten minutes.
- **Report submission** checks the community again when saving. If membership changes during an upload, the resident must confirm the new destination. Failed submissions and archived reports queue their uploaded photos for cleanup.
- **Admin review** supports status filters and pages of 20 reports. Saving checks the version the admin opened. If someone else has updated the report, the admin can refresh it and review their draft note before retrying.
- **Resident dashboards** show exact status totals and the five most recent reports. The top five community contributors refresh every 15 seconds and when the resident returns to the tab.
- **Missing pages** display a custom 404 with a route back to sign-in or the appropriate dashboard.

## Architecture

| Part | Implementation | Responsibility |
| --- | --- | --- |
| Citizen and admin portals | React, TypeScript, Vite, Tailwind CSS | Reporting, review, filters, profile, and dashboards |
| Application API | Node.js, Express, JWT, bcrypt, Multer | Authentication, community-scoped admin review, and uploads |
| Database | PostgreSQL on Supabase | Communities, accounts, complaints, review history, and rewards |
| Photos | Supabase Storage on Vercel by default | Private complaint photos served through signed links |

The frontend and API deploy as separate Vercel projects. In production, the browser sends application requests through the frontend’s `/backend-api` rewrite. The API also serves the community leaderboard. Local development uses the Express API directly.

## Run locally

Use Node.js 22.12+ and npm. Clone the repository and open two terminals at its root.

### 1. Prepare a development database

Create a Supabase project and run the following files in its SQL Editor, in the order shown. This sequence is for a **fresh database**. Some migrations backfill existing rows and replace earlier functions.

| Order | SQL file | Purpose |
| --- | --- | --- |
| 1 | [schema.sql](backend/supabase/schema.sql) | Base tables and relationships |
| 2 | [switch community](backend/supabase/20261121_switch_community.sql) | Confirmed community transfers |
| 3 | [archive complaints](backend/supabase/20261122_archive_complaints.sql) | Per-user deletion history |
| 4 | [deduct deleted points](backend/supabase/20261122_deduct_deleted_points.sql) | Reverse rewards on deletion |
| 5 | [reward events](backend/supabase/20261122_reward_events.sql) | Track earned points and complaint updates |
| 6 | [revoke rejected points](backend/supabase/20261122_revoke_rejected_points.sql) | Reverse rewards on rejection |
| 7 | [complaint identity views](backend/supabase/20261122_complaint_identity_views.sql) | Restricted reporter and deletion lookups |
| 8 | [scope complaint reviews](backend/supabase/20261122_scope_complaint_reviews.sql) | Check community membership during review writes |
| 9 | [20261123_community_invites.sql](backend/supabase/20261123_community_invites.sql) | Community invitations |
| 10 | [20261124_password_recovery.sql](backend/supabase/20261124_password_recovery.sql) | Password recovery |
| 11 | [20261125_recovery_codes.sql](backend/supabase/20261125_recovery_codes.sql) | Single-use recovery codes |
| 12 | [20261126_login_attempt_limits.sql](backend/supabase/20261126_login_attempt_limits.sql) | Shared login attempt limits |
| 13 | [20261127_unique_active_complaints.sql](backend/supabase/20261127_unique_active_complaints.sql) | Concurrent duplicate prevention |
| 14 | [20261128_exact_active_complaints.sql](backend/supabase/20261128_exact_active_complaints.sql) | Exact duplicate matching |
| 15 | [20261130_complaint_ownership.sql](backend/supabase/20261130_complaint_ownership.sql) | Capture complaint ownership and archive transfers |
| 16 | [20261130_dashboard.sql](backend/supabase/20261130_dashboard.sql) | Dashboard counts and thumbnails |
| 17 | [20261130_register_admin.sql](backend/supabase/20261130_register_admin.sql) | Atomic administrator signup |
| 18 | [Community-scoped reports](backend/supabase/20261202_community_reports.sql) | Membership, transfers, duplicate checks and leaderboard scores |
| 19 | [Upload reconciliation](backend/supabase/20261202_upload_reconciliation.sql) | Serialize uncertain inserts with photo cleanup |
| 20 | [Report lifecycle](backend/supabase/20261202_report_lifecycle.sql) | Bind reports to the selected community, summarize activity, and queue photo removal |
| 21 | [Activity pages](backend/supabase/20261202_activity_pages.sql) | Cursor-based activity feed |
| 22 | [Review versions](backend/supabase/20261205_review_version.sql) | Reject stale admin decisions |

For an existing installation, apply only outstanding migrations before deploying the matching API. Historical complaints lack membership history. The ownership migration leaves them in the reporter's profile and excludes them from admin queues until an operator verifies their original community. List the outstanding rows with `select id, created_at from public.complaints where community_id is null`. Assign verified IDs individually using independent records. Current membership alone cannot establish historical ownership.


### 2. Start the API

Create `backend/.env` using the following values. Generate a private signing secret for `JWT_SECRET`. Keep it and the Supabase server key out of Git and browser-exposed variables.

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVER_KEY
JWT_SECRET=YOUR_RANDOM_SIGNING_SECRET
CLIENT_URL=http://localhost:5173
PORT=5000
```

```sh
cd backend
npm ci
npm run dev
```

Check that the API starts successfully at [localhost:5000/api/health](http://localhost:5000/api/health).

### 3. Start the frontend

Use the second terminal to start Vite.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite, normally [localhost:5173](http://localhost:5173). The default API address is `http://localhost:5000/api`. To use another local port, set `VITE_API_URL` and `VITE_API_ASSET_URL` in `frontend/.env`.

### 4. Try both roles

Register an **Admin** and copy the community invite code. In a second browser profile, register a **User** with that code and submit a report. In the admin session, open **Complaint Review**, approve the report, then mark it **Resolved** with a comment. The citizen dashboard should show the comment and a total of 50 points for that report. Deleting it from Profile should move it to **Deleted complaints** and reverse those points.

## Deployment

- **API project** — Set the Vercel root directory to `backend`. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, and the deployed frontend origin in `CLIENT_URL`.
- **Photo cleanup** — Set `CRON_SECRET` in the backend Vercel project so the scheduled job can retry queued removals. Apply the review-version migration before deploying the matching API.
- **Frontend project** — Set the root directory to `frontend`, use the Vite preset, build with `npm run build`, and publish `dist`.
- **Deploying a fork** — Update the API destination in [vercel.json](frontend/vercel.json) to point to your backend.
- **Photo storage** — Local uploads use the backend’s uploads directory. On Vercel, the API creates the private `urbanbuddy-complaint-photos` bucket on first upload if needed. Optional Cloudinary configuration takes precedence. [Storage implementation](backend/src/services/storageService.js)

## Working in the repository

| Directory | Contents |
| --- | --- |
| [frontend/src](frontend/src) | Pages, shared components, authentication state, and API client |
| [backend/src](backend/src) | Express routes, controllers, middleware, and services |
| [backend/supabase](backend/supabase) | Base schema and ordered SQL migrations |

Run `npm run build` from `frontend` to type-check and build the production bundle. Run `npm run lint` there for ESLint checks. GitHub Actions runs the application regression tests on Node.js 24 and applies the documented migrations to a fresh PostgreSQL database. Tests cover stale reviews, queue pagination, photo-cleanup retries, registration age limits, and recovery-code formats. For the API contract, start with the [Express routes](backend/src/routes).
