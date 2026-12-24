# WhatsApp chats and automatic replies

## Switch on receiving
1. Render, API service: set `WEBHOOK_VERIFY_TOKEN` (any long word you choose) and `INTEGRATION_ENCRYPTION_KEY`, then deploy.
2. CRM, Communication Center, WhatsApp: save the App secret from Meta (App settings, Basic).
3. Meta app, WhatsApp, Configuration: paste the callback URL shown in the CRM, type the same verify word, and subscribe to `messages`.
4. Send "hi" to the business number from your own phone. It shows in WhatsApp chats.

## What answers a client
| The client | What happens |
|---|---|
| Taps Track my order | Their own orders, found by phone number, with the tracking link |
| Taps Ask for a price, Talk to a person | The team gets a bell alert |
| Asks a question, AI on | AI answers from the business details, product names and that client's own order stage |
| Replies to an order, payment or delay message | The AI sees that message too, with amounts hidden |
| Asks about price, payment, a new date, or complains | The team, not the AI |
| Sends a photo, file or voice message | The team |
| Sends STOP | No more automatic messages to that number until they send START |

A seller sees chats of their own clients. Managers see their team's chats and chats nobody has. Vendor chats go to
production, service and operations managers. A person who replies stops automatic replies in that chat until
they tap Mark as done, or a day after their last reply.

An AI answer is not sent if it has a number or link that is not in your business details, product names or that client's order.
The team gets the chat instead. If WhatsApp fails to deliver a reply, the chat goes back to Needs reply.

## Limits set by WhatsApp
- Replies are allowed for 24 hours after the client's last message.
- Files clients send are kept by WhatsApp, not the CRM, and expire. Save artwork you need.

## Privacy
The AI company receives the chat text, product names and order stage. It does not receive prices, dues, phone numbers from
the CRM or staff details. ChatGPT is asked not to store requests. Claude Opus 5.6 needs 30-day data retention on the account.
