# Add integration

Settings > Integrations > Add integration (Admin, MD, CEO). Lead sources are described in
[lead-sources.md](lead-sources.md).

| Service | You need | What the CRM does |
|---|---|---|
| Razorpay | Key ID and Key Secret | "Razorpay payment link" box inside an order. The payment comes back to the order. |
| Claude / ChatGPT | An API key with credit | Answers clients on WhatsApp. Same key as in WhatsApp settings. |
| Outpero | Lead link and lead secret | "AI call" button on a lead, and automatic calls if you turn them on. |
| Slack, Google Chat, Zapier, Make, Pabbly, another calling service | The link (and key) that service gives you | Sends the fields you choose when something happens. |
| Any other lead source | Nothing | Gives you a private link. What arrives becomes a lead. |
| Build your own | Web address and key | Both of the above, with your own fields. |

Services that only allow "sign in with your account" need Zapier, Make or Pabbly in between.

## Razorpay

- Add the webhook URL and secret in Razorpay. Without it, open links are still checked every 30 minutes.
- A payment waits in Payment Verification unless "Confirm the payment by itself" is on.
- Payments made with a test key (`rzp_test_`) are never added to orders.
- One open link per order. A payment is recorded once, however many times Razorpay reports it.
- Money paid on a cancelled order is not added by itself. It is listed as "Needs checking".
- Refunds are not handled: do them in Razorpay and correct the order by hand.

## Outpero

- Built from Outpero's public pages, not from its API reference. Make one test call to your own number first.
- Calls only between the hours you set, up to the daily limit, and once: never repeated if the answer is lost.
- Imported lists are never called automatically. Leads someone has already started on are skipped.

## Your own connections

- When to send: new lead, order confirmed, payment confirmed, order delayed, vendor given work, vendor paid.
- A failed message is tried again after 1, 5, 30 and 120 minutes. "Never send the same thing twice" stops
  repeats when it is not certain that the first one was lost.
- "Send a test" uses made-up details and a mobile number you type.
- Recently sent keeps 90 days.

## Safety

- Keys are encrypted (`INTEGRATION_ENCRYPTION_KEY`) and never shown again.
- Only `https://` addresses on the public internet. Redirects are not followed.
- Saved keys are not reused if the address changes to another service.
