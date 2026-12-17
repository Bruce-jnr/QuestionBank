# Deploy CBRUCENCLEX on Railway

Use one Railway app service for the public site, admin portal, and student portal, plus one PostgreSQL service. Express serves the built React app and its APIs, and routes each request by hostname. Railway handles public routing and HTTPS.

## 1. Create the services

1. Create a Railway project and add **PostgreSQL**.
2. Connect the GitHub repository as a second service and name it `cbrucenclex`. Select the branch that contains the portal changes.
3. Leave the app service **Root Directory** at `/` or blank. The build needs both `frontend/` and `backend/`.

Railway deploys the committed files on the selected branch. The existing GitHub Actions workflow targets the old VPS, independently of Railway. Disable that workflow in GitHub when retiring the VPS. [GitHub autodeploys](https://docs.railway.com/deployments/github-autodeploys) · [Build configuration](https://docs.railway.com/builds/build-configuration)

## 2. Set the app service variables

In the `cbrucenclex` service, open **Variables**. Replace the placeholders with your own values. If the database service has a different name, select its `DATABASE_URL` from Railway’s variable picker.

```dotenv
DATABASE_URL=${{Postgres.DATABASE_URL}}
NODE_ENV=production
HOST=0.0.0.0
PORT=3000
TRUST_RAILWAY_EDGE=true
VITE_PORTAL_DOMAIN=cbrucenclex.com
RAILPACK_NODE_VERSION=24
RAILPACK_PRUNE_DEPS=false
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
ADMIN_USERNAME=replace-with-your-admin-username
ADMIN_PASSWORD=replace-with-a-password-at-least-16-characters-long
ADMIN_EMAIL=admin@cbrucenclex.com
```

Generate the JWT secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep secrets in Railway Variables. The `VITE_` domain variable is public and is embedded in the frontend build. Use the bare domain, with no protocol, `www`, or trailing slash. Leave `TRUST_PROXY` unset for this setup. Each site calls its own `/api`, so the portal domains do not need `CORS_ORIGINS` entries. [Railway variables](https://docs.railway.com/variables) · [PostgreSQL connections](https://docs.railway.com/databases/postgresql)

Enable `TRUST_RAILWAY_EDGE=true` when public requests go through Railway's HTTP ingress and you trust every workload that can reach the app on the private network. The rate limiter uses Railway's edge-set `X-Real-IP` in this mode. Leave the flag unset if the app is exposed through a TCP proxy or untrusted services can reach its listener. [Railway ingress guidance](https://station.railway.com/questions/railway-http-ingress-and-trusted-client-a25955eb)

For password reset, administrator recovery email verification, and the contact form, add `RESEND_KEY`, `RESEND_FROM_EMAIL` using an address on your verified sending domain, and `CONTACT_EMAIL`. For question-image uploads, add `AWS_REGION`, `AWS_S3_BUCKET_NAME`, and `AWS_MEDIA_BASE_URL`, along with credentials authorized to upload to the configured S3 prefix. The default prefix is `question-images`. Credential variables supported by the AWS SDK include `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` for temporary credentials. Keep the existing media URL reachable if you are migrating question images.

If the server logs a Resend 403 during password reset, open the Resend team that owns the sending key and check the exact domain in `RESEND_FROM_EMAIL`. Publish the records shown for that domain in your DNS provider and verify sending in Resend. For a verified sending subdomain, use that subdomain in `RESEND_FROM_EMAIL` and make sure the key is authorized for it. Request a fresh code once sending is verified. [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction)

## 3. Configure the build and database setup

| Railway setting | Value |
| --- | --- |
| Builder | Railpack |
| Build Command | `npm ci --prefix backend --include=dev && npm ci --prefix frontend --include=dev && npm run build` |
| Pre-Deploy Command | `npm --prefix backend run db:prepare-google && npm --prefix backend run db:push -- --skip-generate` |
| Start Command | `npm --prefix backend start` |

The backend package’s `postinstall` generates Prisma Client. The frontend build writes to `frontend/dist`, and the start command serves it from Express. Keeping the development dependencies in the image lets pre-deploy use the Prisma CLI. The project currently uses `db push` because it has no committed Prisma migration history. Run schema changes against a backup or staging database first, and investigate any data-loss warning before proceeding. Pre-deploy runs on Railway’s private network, where it can reach PostgreSQL. [Railpack Node settings](https://railpack.com/languages/node) · [Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command)

Leave **Healthcheck Path** blank with the current code. Express checks the database before listening, but the app has no dedicated health route and the configured portal host allowlist rejects Railway’s health-check hostname. [Railway health checks](https://docs.railway.com/deployments/healthchecks)

Apply the Prisma schema before starting this version. The pre-deploy command adds session versions and reset-code account bindings. Existing users will sign in again, and any previously requested reset codes must be requested again.

The pre-deploy command also creates the admin audit log table. The dashboard shows activity recorded after this version starts.

### Enable Google student sign-up

1. In Google Cloud, configure the OAuth consent screen and create a **Web application** OAuth client. Add `https://student.cbrucenclex.com/api/student/auth/google/callback` as an authorized redirect URI. For local development, register `http://localhost:5173/api/student/auth/google/callback` on a development client and access the app at `http://localhost:5173`. If Google lists the app as **Testing**, add your test users or publish the app before opening sign-up to students. [Google OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the Railway app service. Use the exact authorized redirect URI. Use the backend environment for local values and keep the secret out of `VITE_` variables.
3. Use the Pre-Deploy Command above to add the Google identity column and index before `db push` checks the schema. Existing student accounts keep their credentials and access. For local development, run `npm run setup`.
4. On the student portal, select **Continue with Google**. In **Admin Dashboard → Users → Pending approvals**, approve the request. Have the student continue with Google again to enter the portal.

## 4. Initialize or transfer your data

**Fresh database.** After the first successful deploy, run the seed once inside the app service. If you use the Railway CLI, link this directory to the intended project and environment, then open a shell:

```bash
railway ssh --service cbrucenclex
cd /app
npm run seed
```

The seed creates the initial administrator and starter site data. It updates the password and email if the configured admin username already exists, so keep it out of recurring deploy commands. [Railway SSH](https://docs.railway.com/cli/ssh)

**Existing database.** To preserve users, questions, flashcards, sessions, and blog records, restore a PostgreSQL dump into an empty Railway database before the app first runs its pre-deploy command. If connecting from your own machine, use Railway’s external database connection for the restore and keep the app on the private `DATABASE_URL` reference. For a PostgreSQL custom-format dump, set the two connection URLs in your shell and use:

```bash
pg_dump --format=custom --no-owner --no-privileges --file=nclex.dump "$SOURCE_DATABASE_URL"
pg_restore --single-transaction --no-owner --no-privileges --dbname="$RAILWAY_DATABASE_PUBLIC_URL" nclex.dump
```

Check the restored data before switching traffic. If you temporarily enabled public database access for the restore, you can remove it once the transfer is complete. [Railway PostgreSQL connections](https://docs.railway.com/databases/postgresql)

**Uploaded blog images.** Add a volume to the app service at `/app/backend/public/uploads` before accepting uploads. If migrating, copy your existing `backend/public/uploads/` files into that mounted directory. Keep one app replica with this setup. Question images stored in S3 continue to use S3. [Railway volumes](https://docs.railway.com/volumes)

## 5. Attach the domains

Under **Settings → Networking → Public Networking**, add each hostname below as a custom domain on the **same app service**. Use target port `3000` for each.

| Hostname | What opens |
| --- | --- |
| `cbrucenclex.com` | Public homepage and guest Question Bank |
| `admin.cbrucenclex.com` | Admin sign-in and dashboard |
| `student.cbrucenclex.com` | Student sign-in, study sessions, and flashcards |

Copy the routing record and the verification TXT record Railway shows for each hostname into your DNS provider. For the apex (`@`), use a provider that supports CNAME flattening or a compatible ALIAS/ANAME record. Keep mail-related and unrelated DNS records in place. Wait for verification and the HTTPS certificates. If you also use `www.cbrucenclex.com`, attach it as a fourth hostname or redirect it to the apex with your DNS provider’s redirect service.

Railway currently documents a limit of two custom domains per Hobby service, so plan for Pro when attaching all three exact hostnames to one service. A generated Railway hostname can be used for a temporary preview with `VITE_PORTAL_DOMAIN` blank. Once the split is enabled, use the custom domains because the app’s hostname allowlist rejects the generated hostname. [Custom domains, plan limits, and HTTPS](https://docs.railway.com/networking/domains/working-with-domains)

## 6. Verify the deployment

- In Railway’s deploy logs, look for `Database connected successfully.` followed by the server listening on port `3000`.
- Open the public Question Bank and check guest practice. Follow **Student Area** and sign in on the student hostname.
- Open the admin hostname and sign in. Check that `/dashboard` stays on that hostname. Review a pending student sign-up or publish a test deck using your normal admin workflow.
- Check that public bookmarks such as `/admin` and `/student-area?view=flashcards` redirect to the intended domains. Users with an old browser session sign in again on their new hostname.
- If Railway shows **Application failed to respond**, check `HOST`, `PORT`, target ports, and the database connection in the logs. If only the custom hostname returns **404**, check Railway’s domain verification and the app’s `VITE_PORTAL_DOMAIN` value. Rebuild after changing that value. [Railway networking troubleshooting](https://docs.railway.com/networking/troubleshooting/application-failed-to-respond)
