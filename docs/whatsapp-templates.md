# WhatsApp messages to create in Meta

Create these five templates in WhatsApp Manager > Message templates.

- Category: **Utility**
- Language: the same as "Template language" in the CRM (Communication Center > WhatsApp). The CRM starts with `en`, which Meta calls **English**.
- Copy the name and the text exactly. Do not add a header, footer or buttons.
- Meta asks for one example per variable. Use the examples below.

The same texts are in the CRM under Communication Center > WhatsApp > Automatic messages, with copy buttons.

After Meta approves a message: send yourself a test, then switch it on. Every message is off until you do that.
Messages go only to clients and vendors marked as having agreed to WhatsApp updates.

## 1. Order confirmed (to the client)

When an order is confirmed. Includes the tracking link.

Name: `order_confirmed_tracking`

```text
Hello {{1}}, your order #{{2}} is confirmed.
Items: {{3}}
Order total: {{4}}
Expected delivery: {{5}}
See how your order is going: {{6}}
Thank you for choosing us.
```

Examples:

- {{1}}: Ravi
- {{2}}: GMS1001
- {{3}}: Flex banner
- {{4}}: ₹12,500
- {{5}}: 28 Dec 2026
- {{6}}: https://crm.globalmarketingsolutions.in/t/000000000000000000000000O_RTkFo-XDgWel9rFNU8hL

## 2. Payment received (to the client)

When accounts or a manager verifies a payment.

Name: `order_payment_received`

```text
Hello {{1}}, we have received your payment of {{2}} for order #{{3}} ({{4}}).
Order total: {{5}}
Paid so far: {{6}}
Balance: {{7}}
Thank you.
```

Examples:

- {{1}}: Ravi
- {{2}}: ₹5,000
- {{3}}: GMS1001
- {{4}}: Flex banner
- {{5}}: ₹12,500
- {{6}}: ₹5,000
- {{7}}: ₹7,500

## 3. Order delayed (to the client)

Only after a manager checks it and taps Send.

Name: `order_delayed_new_date`

```text
Hello {{1}}, your order #{{2}} is taking longer than planned.
New expected date: {{3}}
See how your order is going: {{4}}
We are sorry for the wait.
```

Examples:

- {{1}}: Ravi
- {{2}}: GMS1001
- {{3}}: 30 Dec 2026
- {{4}}: https://crm.globalmarketingsolutions.in/t/000000000000000000000000O_RTkFo-XDgWel9rFNU8hL

## 4. Work given to vendor (to the vendor)

When a vendor is given a job, or its date changes.

Name: `vendor_work_assigned`

```text
Hello {{1}}, there is new work for you.
Work: {{2}}
Date: {{3}}
Place: {{4}}
Please call us if you cannot do it.
```

Examples:

- {{1}}: Sri Sai Printers
- {{2}}: Flex printing
- {{3}}: 24 Dec 2026
- {{4}}: Auto Nagar, Hyderabad

## 5. Vendor paid (to the vendor)

When accounts records a payment to a vendor.

Name: `vendor_payment_sent`

```text
Hello {{1}}, we have paid you {{2}} on {{3}}.
For: {{4}}
Payment type: {{5}}
Please call us if anything does not match.
```

Examples:

- {{1}}: Sri Sai Printers
- {{2}}: ₹8,000
- {{3}}: 23 Dec 2026
- {{4}}: Flex printing
- {{5}}: Partial
