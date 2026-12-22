# Deploy CBRUCENCLEX on Railway

Deploy **one app service** for the React frontend and Express API, and **one PostgreSQL service** for the database. The app routes visitors to the public site, admin dashboard, or student portal based on the hostname.

On Railway Hobby, add `cbrucenclex.com` and `*.cbrucenclex.com` to the same app service. The wildcard covers both `admin.cbrucenclex.com` and `student.cbrucenclex.com` and uses one of the two custom-domain slots. [Railway custom domains](https://docs.railway.com/networking/domains/working-with-domains#custom-domains) · [How Railway counts wildcards](https://station.railway.com/questions/custom-domain-maximum-number-a04e6013)

## 1. Create the services

1. In the Railway project, add **PostgreSQL** to the production environment.
2. Add an app service named `cbrucenclex`, connect this GitHub repository, and select the branch with the deployment changes.
3. In the app's **Settings**, leave **Root Directory** blank or set it to `/` so the build can access both `frontend/` and `backend/`.
4. If you're moving an existing PostgreSQL database, complete [Import an existing database](#import-an-existing-database) before clicking **Deploy** on the app service. For a fresh database, continue to step 2.

Railway builds from the connected GitHub branch. The repository's GitHub Actions workflow deploys to the old VPS. Disable that workflow in GitHub when you retire the VPS. [Railway GitHub deployments](https://docs.railway.com/deployments/github-autodeploys)

## 2. Add the app variables

Open **cbrucenclex → Variables → RAW Editor** and use these values. If the database service has a different name, select its `DATABASE_URL` with the reference variable picker. Keep your existing `JWT_SECRET` on repeat deployments. For a fresh deployment, replace the placeholder with a random secret of at least 32 characters.

```dotenv
DATABASE_URL=${{Postgres.DATABASE_URL}}
NODE_ENV=production
HOST=0.0.0.0
PORT=3000
RAILPACK_NODE_VERSION=24
RAILPACK_PRUNE_DEPS=false
VITE_PORTAL_DOMAIN=cbrucenclex.com
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
```

`VITE_PORTAL_DOMAIN` takes the bare domain and is used in the frontend build and by Express. If you're switching a live deployment from path-based access, wait until the admin and student DNS records and HTTPS work before deploying this variable. Keep credentials in Railway's backend variables. The portals use same-origin `/api` requests, so you can leave `CORS_ORIGINS` and `TRUST_PROXY` unset for this setup. Set `TRUST_RAILWAY_EDGE=true` only when traffic reaches the app through Railway's HTTP ingress and you trust the workloads that can reach it on the private network. [Railway variables](https://docs.railway.com/variables) · [Railpack Node.js options](https://railpack.com/languages/node) · [Railway ingress guidance](https://station.railway.com/questions/railway-http-ingress-and-trusted-client-a25955eb)

### Enroll admin authenticators before deploying

Generate a separate authenticator key for each admin from a private terminal after installing the backend dependencies.

```sh
npm --prefix backend run admin:authenticator-key
```

Add a time-based account in the admin's authenticator app using that setup key. Use six digits and a 30-second period if the app asks. Set `ADMIN_TOTP_SECRETS` in the Railway app's Variables screen to a JSON object mapping each exact admin username to its own key. For example, use `{"your-admin-username":"PASTE_ITS_GENERATED_KEY_HERE"}` and replace both placeholders. Keep the setup keys private and store recovery copies securely. The same variable goes in your local `.env` for local administration.

Existing deployments should stage this variable before deploying the release. The pre-deploy command below adds the session table and login fields. Existing admin and student sessions end at cutover, so everyone signs in again. Admin password resets still require the authenticator at sign-in. To replace a lost authenticator, generate a new key, replace its entry in Railway, and reset the admin password to revoke existing sessions.

### Fresh database only

Add these variables before the first deploy. Use a unique password of at least 16 characters and a recovery inbox you control. If you restored your database, sign in with your existing administrator account.

```dotenv
ADMIN_USERNAME=replace-with-your-admin-username
ADMIN_PASSWORD=replace-with-your-admin-password
ADMIN_EMAIL=replace-with-your-admin-recovery-address
```

Sign in with the email on the admin account, the password, and the six-digit authenticator code. On a fresh database, the seed uses `ADMIN_EMAIL` for that address. Keep the admin username as the key in `ADMIN_TOTP_SECRETS` so the same authenticator works after a verified email change.

### Mailtrap for contact and account recovery

1. In Mailtrap **Sending Domains**, add your sending domain and publish the DNS records Mailtrap gives you. Wait for verification and the compliance check.
2. Copy the **Email Sending API token** for that domain. Add these variables to the Railway **app** service.

   | Variable | Value |
   | --- | --- |
   | `MAILTRAP_KEY` | Paste your Mailtrap Email Sending API token. |
   | `MAILTRAP_FROM_EMAIL` | A plain sender address on the exact verified domain, such as `noreply@cbrucenclex.com` if you verified `cbrucenclex.com`. Use the verified subdomain if applicable. |
   | `CONTACT_EMAIL` | The inbox that should receive messages from the Contact form. |

The app sets the sender name to **CBRUCENCLEX**. Password reset and recovery emails go to the account addresses. [Mailtrap Sending setup](https://docs.mailtrap.io/getting-started)

Admins can email reset codes to active password-based students from **Dashboard → Users**. Students enter the code through **Forgot password? → I already have a code**. Students who still have a temporary password need to set a new one through the same form before signing in.

### Google student sign-up

1. In Google Cloud, configure the OAuth consent screen and create a **Web application** OAuth client. Add `https://student.cbrucenclex.com/api/student/auth/google/callback` as an authorized redirect URI.
2. In Railway, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the client's credentials. Set `GOOGLE_REDIRECT_URI` to the exact URI above.
3. If the OAuth app is in **Testing**, add test users or publish it before opening student sign-up. New Google users need approval under **Admin Dashboard → Users → Pending approvals** before their next sign-in. [Google OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)

## 3. Set the build and deploy commands

In the app's **Settings**, set the build and deployment fields as follows.

| Setting | Value |
| --- | --- |
| Builder | Railpack |
| Build Command | `npm ci --prefix backend --include=dev && npm ci --prefix frontend --include=dev && npm run build` |
| Pre-Deploy Command | `sh -c 'npm --prefix backend run db:prepare-google && npm --prefix backend run db:push -- --skip-generate'` |
| Start Command | `npm --prefix backend start` |
| Healthcheck Path | Leave blank. The app's portal routing rejects `healthcheck.railway.app`. |

The build installs the Mailtrap SDK, generates Prisma Client, and builds React. Pre-deploy prepares an existing student schema for Google sign-up and applies the Prisma schema over the private database connection. Keep development dependencies available for the Prisma CLI. Review any Prisma data-loss warning against a backup before proceeding. [Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command) · [Railway healthchecks](https://docs.railway.com/deployments/healthchecks)

The password attempt delays are shared through PostgreSQL. Keep the app at one replica if you rely on its in-process per-IP limits. If you scale horizontally, configure a shared per-IP limit at the ingress or in the application.

## 4. Attach the domains and deploy

1. If you're bringing over blog uploads or plan to upload images through the blog editor, configure [image storage](#image-storage).
2. In **cbrucenclex → Settings → Networking → Public Networking**, add `cbrucenclex.com` and `*.cbrucenclex.com` as custom domains. Set both target ports to `3000`.
3. At your DNS provider, add the records Railway shows. For the apex (`@`), use CNAME flattening or an ALIAS record. For the wildcard, add both CNAME records, including the `_acme-challenge` record, and the verification TXT record. If using Cloudflare, set the `_acme-challenge` CNAME to **DNS only**.
4. Check DNS for explicit `admin` and `student` records because they take precedence over the wildcard. If they point to the old host, remove those DNS entries at cutover so the wildcard takes effect. Preserve unrelated DNS and mail records.
5. Click **Deploy** to apply the staged changes. After setting `VITE_PORTAL_DOMAIN`, verify that the deployment includes a new frontend build. If Railway reused an earlier image, use **Deploy Latest Commit** to rebuild. Wait for domain verification and HTTPS before opening the portals. [Railway skipped builds](https://docs.railway.com/builds/skipped-builds)

| Open | Expected page |
| --- | --- |
| `https://cbrucenclex.com` | Public homepage and Question Bank |
| `https://admin.cbrucenclex.com` | Admin sign-in and dashboard |
| `https://student.cbrucenclex.com` | Student sign-in and study portal |

[Railway DNS and wildcard records](https://docs.railway.com/networking/domains/working-with-domains#wildcard-domains) · [Review and deploy staged changes](https://docs.railway.com/deployments/staged-changes)

### Preview on the Railway URL before connecting DNS

Leave `VITE_PORTAL_DOMAIN` unset for the preview deployment. The public site, `/admin`, and `/student-sign-in` then share the generated Railway hostname. The backend accepts its own HTTPS origin when Railway supplies that hostname through `RAILWAY_PUBLIC_DOMAIN`.

If the browser shows a blank page and scripts or styles return `Origin is not allowed by CORS`, add the exact HTTPS preview origin to `CORS_ORIGINS` in the app service. For this service, use `https://cbrucenclex-production.up.railway.app` without a trailing slash. Preserve any existing entries by separating origins with commas. Apply the staged change and reload. Once you set `VITE_PORTAL_DOMAIN=cbrucenclex.com`, rebuild and use the custom domains. [Railway-provided domains](https://docs.railway.com/networking/domains/working-with-domains#railway-provided-domains) · [Railway system variables](https://docs.railway.com/variables/reference)

## 5. Seed a fresh database and verify

For a fresh database, link the Railway CLI to the production project and environment with `railway link`. After the first deploy succeeds, run the seed once inside the app service. The seed creates the first admin and starter site data. Running it again can overwrite the configured admin's password and recovery email, categories, and site settings. [Railway SSH](https://docs.railway.com/cli/ssh)

```bash
railway ssh --service cbrucenclex
cd /app
npm run seed
```

- [ ] Railway deploy logs show `Database connected successfully.` and the server listening on port `3000`.
- [ ] Admin sign-in opens `/dashboard` on the admin hostname.
- [ ] Visiting `https://cbrucenclex.com/admin` redirects to `https://admin.cbrucenclex.com/`. Visiting `https://cbrucenclex.com/student-sign-in` redirects to `https://student.cbrucenclex.com/`.
- [ ] Guest practice opens from the public Question Bank. On a fresh database, publish at least one free question first.
- [ ] Student sign-in opens the student portal. If Google is enabled, approve a test signup and verify the student can sign in again.
- [ ] Submitting the public Contact form shows a delivery event in [Mailtrap Email Logs](https://mailtrap.io/sending/email_logs). Verify a password reset email for a test account too.

| If you see | Check |
| --- | --- |
| **Application failed to respond** | App logs, the private `DATABASE_URL`, `HOST=0.0.0.0`, and that `PORT` matches both target ports. |
| **404 on a custom hostname** | Railway DNS verification and `VITE_PORTAL_DOMAIN`. Deploy a new build after changing `VITE_PORTAL_DOMAIN`. |
| **`/admin` opens on the public hostname** | Check that the production app service has `VITE_PORTAL_DOMAIN=cbrucenclex.com` and that the deployment used a fresh build. |
| **Mailtrap 401 or 403** | Sending permission for `MAILTRAP_KEY` and verification of the exact domain in `MAILTRAP_FROM_EMAIL`. |
| **Google `redirect_uri_mismatch`** | The production callback matches `GOOGLE_REDIRECT_URI` and the Google OAuth client's authorized redirect URI exactly. |

## Import an existing database

Do this before the first app deployment if you're moving your users, questions, study sessions, and content to a new Railway PostgreSQL service.

1. Back up your source PostgreSQL database and confirm the Railway target database is empty.
2. For a restore from your machine, enable **Public Access** on the Railway PostgreSQL service and get its `DATABASE_PUBLIC_URL`. Set `SOURCE_DATABASE_URL` and `RAILWAY_DATABASE_PUBLIC_URL` in your local shell to the old database URL and the Railway public URL, respectively.
3. Create the dump and restore it into the empty target. Check the restored records before switching traffic. Keep the app's `DATABASE_URL` on the private reference. Remove temporary public access after the transfer if you no longer need it. [Railway PostgreSQL connections](https://docs.railway.com/databases/postgresql#connecting-externally) · [PostgreSQL backups and restores](https://www.postgresql.org/docs/current/backup-dump.html)

   ```powershell
   pg_dump --format=custom --file=nclex.dump "$env:SOURCE_DATABASE_URL"
   pg_restore --single-transaction --no-owner --no-privileges --dbname="$env:RAILWAY_DATABASE_PUBLIC_URL" nclex.dump
   ```

## Image storage

- **Blog covers, question images, and rationale images.** Set `AWS_REGION`, `AWS_S3_BUCKET_NAME`, and `AWS_MEDIA_BASE_URL` on the app service. Use the public HTTPS delivery URL for the bucket, such as a CloudFront distribution with access to the images. Supply credentials with permission to upload to the configured prefix through `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, plus `AWS_SESSION_TOKEN` for temporary credentials. `AWS_S3_IMAGE_PREFIX` defaults to `question-images`.
- **Existing blog covers.** Posts with `/uploads/...` image paths still depend on the files in `/app/backend/public/uploads`. Keep any existing volume mounted there or restore those files from a backup. To move a cover to S3, open the post in the admin editor, choose **Replace image**, and save the post. [Railway volumes](https://docs.railway.com/volumes)
