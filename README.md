# CBRUCENCLEX

CBRUCENCLEX is an NCLEX preparation platform with a React student experience and an administrative content-management system. It supports focused practice sessions, NGN question formats, study guides, performance tracking, premium content, blog publishing, video placeholders, and email-based account recovery.

## Technology

- React 19 and Vite
- Node.js and Express
- PostgreSQL with Prisma ORM
- Mailtrap transactional email
- Railway or VPS deployment

## Project structure

```text
frontend/                  React application
backend/                   Express API and services
backend/prisma/schema.prisma
                           PostgreSQL data model
backend/database/          Prisma runner and seed script
backend/public/uploads/    Legacy local blog images
zoom_s3_pipeline_setup.md  Planned video-processing pipeline
```

## Main features

### Student experience

- Authenticator codes for admin sign-in and email codes for password resets
- Practice and test modes
- Filtering by client need and question type
- Multiple-choice, multiple-response, and NGN question formats
- Physical drag-and-drop ordering with accessible move controls
- Immediate rationales in practice mode
- Final scores, answer review, history, and performance summaries
- Database-managed study guides and a future video library

### Administration

- Secure login and email OTP password reset
- Student and subscription-tier management
- Question creation, editing, publishing, archiving, search, filters, and pagination
- JSON and CSV imports with duplicate detection
- Separate blog-category and study-topic management
- Study-domain and module management
- Blog publishing with image uploads

### Security

- Five login requests per IP per 15 minutes and progressive delays per account
- CORS origin allowlist
- CSP, production HSTS, clickjacking and MIME-sniffing protection, referrer policy, and permissions policy
- Revocable PostgreSQL sessions in host-only HttpOnly cookies, with same-origin checks on authenticated writes
- Admin sessions expire after 15 minutes idle or 8 hours total. Student sessions expire after one hour idle or 12 hours total.
- Hashed passwords and hashed, expiring password-reset OTPs

Account delays are stored in PostgreSQL. The per-IP limiter uses application memory, so multi-instance deployments need a shared per-IP limiter.

## Requirements

- Node.js 22.12 or newer
- npm
- PostgreSQL
- A verified Mailtrap sending domain and an Email Sending API token

## Environment configuration

Copy `.env.example` to `.env` in the project root and replace every placeholder:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/cbrucenclex
PORT=3000
NODE_ENV=development

JWT_SECRET=replace-with-at-least-32-random-characters
ADMIN_USERNAME=replace-with-admin-username
ADMIN_PASSWORD=replace-with-at-least-16-random-characters
ADMIN_EMAIL=admin@cbrucenclex.com
ADMIN_TOTP_SECRETS={}

CORS_ORIGINS=http://localhost:5173

MAILTRAP_KEY=replace-with-your-mailtrap-email-sending-api-token
MAILTRAP_FROM_EMAIL=noreply@cbrucenclex.com
CONTACT_EMAIL=support@cbrucenclex.com
```

Generate one setup key per administrator with `npm --prefix backend run admin:authenticator-key` after installing dependencies. Add each key to an authenticator app and set `ADMIN_TOTP_SECRETS` to a JSON object mapping each exact admin username to its own setup key. Keep those keys private. Follow the [Railway rollout instructions](RAILWAY_DEPLOYMENT.md#enroll-admin-authenticators-before-deploying) for a deployed site.

Sign in with the email address on the admin account, the password, and a current authenticator code. Use the newly verified email after changing it in **Account**.

### Mailtrap email

- Set `MAILTRAP_KEY` to the API token from Mailtrap Email Sending for your sending domain.
- Set `MAILTRAP_FROM_EMAIL` to a plain email address on the exact domain verified in Mailtrap. Use `noreply@cbrucenclex.com` if that domain is verified, or an address on the verified subdomain. The app sets the sender name to CBRUCENCLEX.
- Set `CONTACT_EMAIL` to the inbox that should receive Contact form messages. Password resets and recovery email messages use the relevant account addresses.

The backend loads these variables from the root `.env`. An optional `backend/.env` can override them. Restart the backend after updating the variables. Submit the Contact form to check delivery, then open [Mailtrap Email Logs](https://mailtrap.io/sending/email_logs). [Mailtrap Email Sending setup](https://docs.mailtrap.io/getting-started)

The frontend uses relative `/api` and `/uploads` URLs, so `VITE_API_URL` is not currently required. In production, Nginx should proxy those paths to the backend, or the backend can serve the built frontend directly.

## Local setup

```bash
npm install
npm run install:all
npm run setup
npm run seed
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3000`

`npm run setup` generates Prisma Client and synchronizes the PostgreSQL schema. Vite proxies `/api` and `/uploads` during development.

## Database workflow

The schema is located at `backend/prisma/schema.prisma`.

```bash
npm run setup
npm run seed
npm --prefix backend run prisma:generate
npm --prefix backend run db:push
npm --prefix backend run db:studio
```

This repository currently does **not** contain a `backend/prisma/migrations` history. Therefore, `npx prisma migrate deploy` has no migrations to apply. The current deployment workflow is `npm --prefix backend run db:push` after backing up the production database.

To adopt a migration-based workflow, create and commit an initial migration in development, review it, and then use `prisma migrate deploy` on the VPS. Do not create development migrations directly in production.

## Question imports

For a complete field reference and examples for multiple choice, multiple response, drag-and-drop, cloze, and matrix questions, see [`QUESTION_CSV_TEMPLATE_GUIDE.md`](QUESTION_CSV_TEMPLATE_GUIDE.md).

The administrator Question Bank accepts `.csv` and `.json` files. Imports are limited to 500 questions per request. Duplicate external IDs or matching normalized stem/prompt combinations are skipped.

CSV columns:

```text
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
```

Example drag-and-drop question:

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
drag-001,"A nurse is preparing medication.","Arrange the actions in the correct order.","a:Verify the order|b:Identify the client|c:Administer the medication|d:Document administration","a|b|c|d","Use the medication-administration sequence.",MANAGEMENT_OF_CARE,DRAG_DROP,ZERO_ONE,0.5,PUBLISHED,PREMIUM
```

For `DRAG_DROP`, the sequence in `correctAnswers` is significant. Set content to `PUBLISHED` for it to appear in student sessions; `DRAFT` content remains visible only in administration.

Supported question types:

- `MULTIPLE_CHOICE`
- `MULTIPLE_RESPONSE`
- `EXTENDED_MULTIPLE_RESPONSE`
- `DRAG_DROP`
- `HOT_SPOT`
- `MATRIX_GRID`
- `CLOZE_DROP_DOWN`
- `CASE_STUDY`
- `RATIONALE_PAIRED`
- `BOW_TIE`

Supported client needs:

- `MANAGEMENT_OF_CARE`
- `SAFETY_AND_INFECTION_CONTROL`
- `HEALTH_PROMOTION_AND_MAINTENANCE`
- `PSYCHOSOCIAL_INTEGRITY`
- `BASIC_CARE_AND_COMFORT`
- `PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES`
- `REDUCTION_OF_RISK_POTENTIAL`
- `PHYSIOLOGICAL_ADAPTATION`

## Validation

```bash
npm run lint
npm run build
npm --prefix backend test
```

The backend tests cover portal routing, API separation, and origin handling.

## Production deployment

For Railway, follow the [Railway deployment guide](RAILWAY_DEPLOYMENT.md) for the app, PostgreSQL, and custom domains. The PM2 and Nginx instructions below apply to VPS deployments.

From the project root on the VPS:

```bash
npm ci
npm run install:all
npm --prefix backend run prisma:generate
npm --prefix backend run db:push
npm run build
cd /var/www/cbrucenclex/backend
pm2 start npm --name cbrucenclex-api -- start
pm2 save
```

The backend verifies PostgreSQL during startup and logs `Database connected successfully.` before accepting requests.

### Public site, admin, and student subdomains

One React build, Express process, and PostgreSQL database serve all three sites. The public site stays at `cbrucenclex.com` (including the guest Question Bank). Admins sign in at `admin.cbrucenclex.com` and students sign in at `student.cbrucenclex.com`.

Set these in the **repository root** `.env` before building and restarting:

```env
VITE_PORTAL_DOMAIN=cbrucenclex.com
NODE_ENV=production
HOST=127.0.0.1
TRUST_PROXY=loopback
```

`VITE_PORTAL_DOMAIN` is the public hostname without a scheme, port, path, or `www`. Express reads it at startup and Vite embeds it at build time. Leave it blank for single-host mode. To test subdomains locally, set it to `localhost`, run `npm run dev`, and open `http://localhost:5173`, `http://admin.localhost:5173`, or `http://student.localhost:5173`.

1. Point the `admin` and `student` DNS records to the current VPS. Add IPv6 records only if the VPS and Nginx serve IPv6.
2. Configure Nginx to proxy pages, files, and API requests to Express, preserving the hostname. Keep the existing public HTTPS configuration and replace its application `location /` with the proxy location below. For the new subdomains, add this HTTP server block:

```nginx
server {
    listen 80;
    server_name admin.cbrucenclex.com student.cbrucenclex.com;
    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Remove redundant public `/api/` and `/uploads/` proxy locations or update them to use the same headers. When trusting the loopback proxy, it must overwrite `X-Forwarded-For` with the client address. Run `sudo nginx -t` and `sudo systemctl reload nginx`.

3. Once DNS resolves and port 80 is reachable, install HTTPS certificates. With the Certbot Nginx plugin installed:

```bash
sudo certbot --nginx --redirect -d admin.cbrucenclex.com -d student.cbrucenclex.com
```

4. Run `npm run build` and restart the existing PM2 process from the same account that owns it. The deploy workflow uses the process name `QuestionBank`.

Each site calls its own same-origin `/api` URLs. The portal origins do not need to be added to `CORS_ORIGINS`. Existing `/admin`, `/dashboard`, `/student-area`, and `/study-session` bookmarks redirect, with query strings preserved. Users sign in once on the new host because browser storage is scoped to its origin.

See [Nginx proxy headers](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header) and the [Certbot user guide](https://eff-certbot.readthedocs.io/en/stable/using.html).

Blog covers and question images use the same S3 storage. See [image storage configuration](RAILWAY_DEPLOYMENT.md#image-storage). Preserve any legacy files in `backend/public/uploads/` while posts still reference them, or replace those covers in the admin editor.

## Video pipeline

The student video area is present, but ingestion and processing are not connected yet. See `zoom_s3_pipeline_setup.md` for the planned Zoom/S3 implementation.
