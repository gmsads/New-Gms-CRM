# Isolated Railway staging deployment

Do not deploy this Dockerfile to the production service or change production DNS, Render, or MongoDB.

Prepare a new service in the existing empty staging environment. Select repository `gmsads/New-Gms-CRM` and source branch `staging`, not the default branch. Do not enable deployments from main or production environments. The separate private MongoDB service must be the only database used.

Set `RAILWAY_DOCKERFILE_PATH=Dockerfile.railway-staging` and use the new railway.app public domain (never the live CRM domain). Generate the public domain before building, as the build needs the domain and branch provided by Railway. Set the health check to `/health`. Configure the following **only on the new app service**:

- `EXPECTED_STAGING_PROJECT_ID` and `EXPECTED_STAGING_ENVIRONMENT_ID`: the verified staging project/environment IDs in the Railway dashboard.
- `GMS_STAGING=1`, `NODE_ENV=production`, `TZ=Asia/Kolkata`.
- `MONGO_URI`: fresh staging-only credentials, private host `mongodb.railway.internal:27017`, database `gms_crm_staging`, `authSource=admin`. Configure least privilege when possible. Never use the production URI.
- `BACKEND_URL` and `ALLOWED_ORIGINS`: the exact HTTPS Railway app origin.
- `JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, `TELEPHONY_WEBHOOK_SECRET`: independent, cryptographically random staging secrets. Never reuse production secrets or commit them.
- `STORAGE_PROVIDER=LOCAL`, `CACHE_PROVIDER=memory`, `QUEUE_PROVIDER=fallback`, `TELEPHONY_PROVIDER=Mock Provider`, `ENABLE_WHATSAPP_NOTIFICATIONS=false`, `ENABLE_ECC_PHASE_5A=false`.

The startup guard refuses settings outside of these limits. The build excludes dotenv files, old uploads, dumps and repository maintenance scripts. The website and API share one origin to save a second web service. External webhooks are rejected. Do not connect external mail, telephony, ad accounts, payment providers, or messaging systems during tests.

Run `node --test backend/src/railway-staging.test.cjs` at the repository root to verify the configuration guard with mock values. These tests do not connect to a database and do not constitute application or module UAT.

Deployment, first administrative user creation (synthetic identity, secure credential), health check, browser smoke testing, and full dummy-data tests remain required. Do not import original data into this publicly reachable staging service. Any subsequent sanitized-data test needs a separate review and access restriction.
