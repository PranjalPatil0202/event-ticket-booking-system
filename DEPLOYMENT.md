# Deploy Eventora

Vercel serves the React application and forwards its relative `/api` requests to the HTTPS Render web service. Render connects to a separate cloud PostgreSQL 18 database. The frontend continues to use its existing Bearer tokens and request headers.

## 1. Prepare PostgreSQL

1. Use an existing PostgreSQL 18 instance or create an empty database in **Render Dashboard → New → PostgreSQL**. For the checked-in Blueprint, select **Oregon** for both the database and the web service. Select **Free** only if a temporary demonstration database is suitable. Free Render Postgres expires after 30 days. [Render Postgres setup](https://render.com/docs/postgresql-creating-connecting) · [Free plan limits](https://render.com/docs/free)
2. Use a dedicated production database such as `eventora`. Its connection role needs permission to create the Prisma tables, indexes and trigger and to read and write application data. Keep the local development and test databases separate.
3. Obtain the direct connection URL from the provider. Use the internal URL for a Render database in the same region. For an external provider use its TLS-enabled direct URL. Keep the URL in Render's environment settings.

## 2. Configure the Render API

After the deployment files are available on the approved Git branch:

1. In Render select **New → Blueprint**, connect this repository and select `main`. The root [render.yaml](render.yaml) defines a Free Node web service with `backend` as its root directory, `/api/health` as its health check and automatic redeploys turned off. The Blueprint defines only the web service.
2. Supply the production `DATABASE_URL` when prompted. The Blueprint generates a random `JWT_SECRET` and sets `JWT_EXPIRES_IN=1h`, `NODE_ENV=production` and `NODE_VERSION=22.21.1`. Render provides `PORT`. Keep the JWT secret stable across deploys so active sessions remain valid.
3. Confirm the service uses the Free plan. Start the initial deployment and check the build and startup log. Prisma should report four migrations on an empty database. The health endpoint should return `{"status":"ok"}`. Record the HTTPS service URL shown by Render.

The Blueprint uses these exact commands from `backend`:

```sh
# Build
npm ci --include=dev &&
npm exec -- prisma generate --schema prisma/schema.prisma &&
npm run build &&
cp src/generated/prisma/libquery_engine-*.so.node dist/generated/prisma/

# Start
npm exec -- prisma migrate deploy --schema prisma/schema.prisma && npm start
```

The build includes dev dependencies for Prisma CLI and TypeScript. It copies the generated Linux query engine beside the compiled Prisma client because TypeScript emits JavaScript only. Startup applies pending migrations before Express listens. The Free plan uses startup for this step because its web services lack a separate pre-deploy command. [Prisma deployment requirements](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/module-bundlers) · [Render deploy steps](https://render.com/docs/deploys)

For a manually created Render web service, set the same root directory, Node version, environment values, build and start commands, and health check. Supply a cryptographically generated JWT secret of at least 32 bytes.

## 3. Configure Vercel and the same-origin API path

1. The first rewrite in [frontend/vercel.json](frontend/vercel.json) uses the deployed Render origin `https://eventora-backend-qqav.onrender.com`. Keep `/api/:path*` on the destination. If you deploy a different Render service, copy its exact HTTPS origin from the dashboard and update the rewrite.
2. Make the updated file available on the approved Git branch. In Vercel select **Add New → Project**, import this repository and set **Root Directory** to `frontend`. Choose the **Vite** preset and **Node.js 22.x** in project settings. The configuration specifies install command `npm ci --include=dev`, build command `npm run build` and output directory `dist`.
3. Leave `VITE_API_URL` unset or set it to `/api`. Vercel handles the HTTPS proxy. Keep database and JWT secrets in Render.
4. Deploy the approved revision. The first rewrite proxies `/api/*` to Render at the same browser-visible URL. The fallback serves `index.html` for React Router routes such as `/login` and `/bookings`. The proxy rule leaves request headers intact and does not opt into rewrite caching. [Vercel external rewrites](https://vercel.com/docs/routing/rewrites) · [Vite SPA routing](https://vercel.com/docs/frameworks/frontend/vite)

## 4. Verify the hosted deployment

- Request `https://<vercel-host>/api/health` and check for HTTP 200 with JSON. Open `https://<vercel-host>/login` directly to verify the SPA fallback. On a Free Render service, wait for health to succeed after a cold start before signing in.
- Request `/api/events` through Vercel without a token and expect 401. Sign in and load events to verify that the `Authorization` header reaches Render. Provision any first admin with the README's [administrator procedure](README.md#provision-an-application-administrator).
- Use a disposable event for mutation checks. An edit with an old `If-Match` version should return 412. Repeat a booking with the same `Idempotency-Key` and request body, then check that both responses refer to the same booking and inventory decreased once. Keep tokens out of shared logs and screenshots.
- Leave `TRUSTED_PROXY_CIDRS` unset until the provider hops and forwarded-header handling are verified. Without a trusted allowlist the auth limiter uses the direct peer IP, so visitors sharing a proxy can also share a limit. [Backend HTTP configuration](README.md#backend-configuration-and-http-errors)
