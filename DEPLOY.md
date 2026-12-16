# Deploying GMS CRM (free plans)

| Part | Service | Address |
|---|---|---|
| Website (frontend) | Cloudflare Pages | https://crm.globalmarketingsolutions.in |
| Server (backend) | Render, free plan | https://api.globalmarketingsolutions.in |
| Database | MongoDB Atlas, free M0 cluster | (private) |
| Uploaded files | Cloudflare R2 bucket | served through the backend at `/uploads/...` |

Free-plan limits to know:
- **Render** puts the server to sleep after a quiet spell. The first visit after that takes about a minute; live updates pause while it sleeps.
- **Atlas M0**: 512 MB of data.
- **R2**: 10 GB of files free per month.
- **Email**: Render's free plan may block outgoing mail ports (25/465/587). After going live, send a test email from the app's email settings. If it fails, the CRM's emails need a paid Render plan or a mail service that works over HTTPS.

Run only **one** backend instance: the cache, job queue and live updates are kept in memory.

Never point the seed scripts, `harness/*` or `tests/security` at production. They create test users.

---

## 1. Database: MongoDB Atlas

1. Create a **new free (M0) cluster** in a new project. Region: **AWS Singapore** (`ap-southeast-1`), next to the Render server, so each database call is quick. If Singapore isn't offered for free, pick Mumbai.
2. **Database Access** → add a user with a **new, long password** (Autogenerate). Role: *Read and write to any database*.
   - Do **not** reuse the old Atlas users or passwords. They are in this repository's public history.
3. **Network Access** → *Allow access from anywhere* (`0.0.0.0/0`). Render's outgoing addresses change, so a fixed list won't work. The strong password is what protects the database.
4. **Connect → Drivers** → copy the connection string. Put the password in it and add the database name before the `?`:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/gms_crm?retryWrites=true&w=majority`
   This is `MONGO_URI`.

## 2. File storage: Cloudflare R2

1. Cloudflare dashboard → **R2** → create a bucket named `gms-crm-files`. Location: Automatic. Keep it **private**; don't turn on public access.
2. **R2 → Manage API tokens → Create API token**:
   - Permission: *Object Read & Write*
   - Bucket: `gms-crm-files` only
3. Copy these values (the secret is shown only once):
   - **Account ID** → `R2_ACCOUNT_ID`
   - **Access Key ID** → `R2_ACCESS_KEY_ID`
   - **Secret Access Key** → `R2_SECRET_ACCESS_KEY`
   - bucket name → `R2_BUCKET`

## 3. Backend: Render

1. Sign in to Render with GitHub and give it access to `gmsads/New-Gms-CRM`.
2. **New → Blueprint** → pick the repository. Render reads `render.yaml`.
3. Enter the values it asks for: `MONGO_URI`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
   - Render generates `JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY` and `TELEPHONY_WEBHOOK_SECRET` itself. **Never change the first two afterwards.** Changing `JWT_SECRET` logs everyone out; changing `INTEGRATION_ENCRYPTION_KEY` makes saved integration keys unreadable.
4. Wait for the deploy, then open `https://<service>.onrender.com/health`. It should show `"mongodb":{"status":"connected"}`.
5. **Settings → Custom Domains** → add `api.globalmarketingsolutions.in`. Then add the DNS record it shows (step 5).

## 4. Frontend: Cloudflare Pages

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → `gmsads/New-Gms-CRM`.
2. Build settings:
   - Framework preset: *None*
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
3. **Environment variables** (Production):
   - `VITE_API_URL` = `https://api.globalmarketingsolutions.in/api`
   - `NODE_VERSION` = `22`

   `VITE_API_URL` is built into the site, so if you change it, deploy the site again.
4. After the first build: **Custom domains** → add `crm.globalmarketingsolutions.in`. Cloudflare shows the CNAME to add at Hostinger (step 5).
5. Test only at `crm.globalmarketingsolutions.in`. The backend accepts sign-ins from that address only, so the `*.pages.dev` address will show a sign-in error.

## 5. DNS for globalmarketingsolutions.in (hosted at Hostinger)

The domain's DNS is at **Hostinger** (name servers `ns1/ns2.dns-parking.com`). Keep it there; moving the whole domain to Cloudflare isn't needed. In Hostinger → **Domains → DNS / Nameservers → DNS records**:

| Name | Type | Target |
|---|---|---|
| `crm` | CNAME | `<project>.pages.dev` (shown by Cloudflare Pages) |
| `api` | CNAME | `<service>.onrender.com` (shown by Render) |

- `crm` and `api` already have **A records** (32.236.169.57 and 3.110.43.37). Neither server answered when checked on 16 Dec 2026. Delete those two A records first, because a name can't have both an A and a CNAME. Only do that if nothing else uses them.
- If Hostinger, Pages or Render asks for an extra verification record (TXT), add it as shown.
- `api` must reach Render directly, not through a proxy. The backend trusts exactly one proxy hop (Render's), so it can see that requests came over HTTPS and build the correct `https://` file links.

## 6. First admin account

Once the backend has started against the new database at least once, run this on a trusted computer with Node 22.

1. Create `backend/.env.production` containing one line, `MONGO_URI=<the same MONGO_URI>`. Git ignores this file.
2. Run:

```powershell
cd backend
node --env-file=.env.production src/scripts/createFirstAdmin.js --name "Your Name" --email you@globalmarketingsolutions.in --phone 9XXXXXXXXX --out admin-login.txt
```

- The temporary password goes into `admin-login.txt`, not onto the screen.
- Sign in at https://crm.globalmarketingsolutions.in, set your own password, then **delete the file**.
- The script refuses to run if an admin already exists.
- Then, in the app: set the company details and logo, and add employees through HR.

## 7. After going live

- **Telephony provider** (Exotel, Knowlarity and others): set its callback URL to
  `https://api.globalmarketingsolutions.in/api/telecrm/webhook/<provider>?token=<TELEPHONY_WEBHOOK_SECRET>`.
  Copy the secret from Render's Environment page, or have the provider send it as the `x-webhook-secret` header.
- **WhatsApp / Meta:** set the webhook URL to the new backend address.
- **Old Atlas clusters** (`cluster0.bv44x16`, `gms.bv44x16`): change or delete their database users. Their passwords are public in git history.
- **Optional: stop the sleeping.** A free uptime monitor that calls `/health` every 10 minutes keeps the backend awake during office hours. It uses free-plan hours.
