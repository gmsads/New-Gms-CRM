# Lead sources

Settings > Integrations (Admin, MD, CEO). Every enquiry becomes a lead in Lead Pool Master, not
assigned to anyone, with its source name.

Before you start, the API server needs `INTEGRATION_ENCRYPTION_KEY` (16 characters or more). Without
it nothing can be saved. Do not change it later: saved keys can only be read with the same value.

| Source | How it connects | Format |
|---|---|---|
| IndiaMART | You add our link in Lead Manager > Push API | Published by IndiaMART |
| Google and YouTube Ads | You add our link and key in each lead form | Published by Google |
| Meta Lead Ads | Webhook in your Meta app, plus Page ID, token, app secret | Published by Meta |
| Website form | You add our link as the form's webhook (POST) | Any usual field names |
| Justdial | You send our link to your account manager | Not published, check the first lead |
| Sulekha | You send our link to your account manager | Not published, check the first lead |
| TradeIndia | We ask TradeIndia every 15 minutes with your user ID, profile ID and key | Not published, check the first lead |

## What happens to an enquiry

1. It is saved exactly as it came, then the sender is told "received".
2. The same enquiry sent twice counts once.
3. If the phone number already has a lead, the enquiry is added to that lead and its owner gets an
   alert. A Lost or Not Interested lead is opened again.
4. Otherwise a new lead is made and managers get one alert an hour.

Recent enquiries (inside each source) shows the last 50. "Needs checking" means no phone or email
was found: open "What was sent" to see it. Meta fetches that fail are tried again for about two days.

## Safety

- Each link has its own long secret. "New link" stops the old one at once.
- Google's key and Meta's signature are checked on every message.
- Keys are stored encrypted. Links, keys, names and phone numbers are kept out of the server log.

## Code

- `backend/src/domains/integration/leadSources.js`: names, and how each format is read
- `backend/src/domains/integration/leadIntake.service.js`: saving, making leads, retries, TradeIndia
- `backend/src/api/controllers/leadWebhook.controller.js`: the public links

## When TradeIndia does not connect

The CRM shows the reason, the status number and TradeIndia's own words. The Render log has the same on a line starting with `[TradeIndia]`, with the length of the key but never the key, the ids or a client's details.

| Reason in the log | What it means |
|---|---|
| `credentials` | TradeIndia says the user ID, profile ID or key is wrong |
| `access` | The account may not use the API |
| `service` | "Under maintenance". TradeIndia also says this for ids that do not exist, so it does not show whether the details are right |
| `refused` | Blocked without a clear reason |
| `endpoint` | The API link is wrong |
| `request` | A required detail is missing |
| `limit`, `server`, `network` | Too many requests, a problem at TradeIndia, or no answer |
| `unreadable` | An answer in a shape the CRM does not know |
