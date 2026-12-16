# Sales Executive: screen, access and usability report

Checked on 13 Dec 2026 against the local test stack, signed in as a sales executive.

## 1. What a sales executive does here

| Daily job | Screen | Status |
|---|---|---|
| Mark attendance | Automatic at login (check-in bar) | Works |
| Set working status (Available, Calling, Break, Lunch…) | Lead Desk bar | Works, fixed for phone |
| Call leads and log calls | Tele Sales → My Leads Desk | Works |
| See own numbers for the day | Tele Sales → My Reports | Works |
| Manage prospects | Prospects | Works, reworked for phone |
| Follow up prospects, orders, meetings | Follow-ups (3 tabs) | Works |
| Book client meetings | Appointments | Works |
| Create and track orders, add payments | Orders | Works |
| Track own requests (advance, payment, leave) | Approvals | Works (view only, correct) |
| Send brochures and quotations | Catalog, Quotations | Works |
| Apply for leave | Leaves | Works |
| See own score | Performance | Works |
| Notices and help | Notifications, Raise an issue | Works |

## 2. Screens on every device

16 pages × 3 devices (phone 390 px, tablet 820 px, desktop 1440 px) = 48 checks.

- Page crashes: **0**
- Failed server calls: **0**
- Console errors: **0** (2 per page found and fixed: see 4.5)
- Sideways scrolling: **0**
- "Access restricted" pages in the exec's own menu: **0**

Screenshots of every page on every device: `scratchpad/pw/shots/exec/`.

## 3. Server rules: what a sales executive can and cannot do

Tested as a plain sales executive (not a team leader) against another executive's records.

| Action | Before | Now |
|---|---|---|
| Open another executive's order by link | **Allowed** | Blocked |
| Add a payment to another executive's order | **No owner check** | Blocked |
| Change another executive's order status or items | **No owner check** | Blocked |
| Edit another executive's prospect | **Allowed** | Blocked |
| Delete another executive's prospect | **Allowed** | Blocked |
| Edit another executive's order | Blocked | Blocked |
| Verify orders or payments, approve advances, approve requests | Blocked | Blocked |
| See team attendance, desk time, others' performance | Blocked | Blocked |
| Change branches, targets, quotation template | Blocked | Blocked |
| Own prospects, orders, performance, attendance, leave | Allowed | Allowed |

Still allowed for the right people: managers and team leaders on their team's records, and accounts, management and HR on everyone's.

By design, left as is:
- An executive can delete their **own** order only within 24 hours of creating it, and never a completed or delivered one.
- The employee list returns names, roles and departments only, for pickers. No phone numbers, salary or address.

## 4. Fixes made

1. **Owner checks on orders and prospects** (new `backend/src/guards/ownRecord.guard.js`).
   - Orders: only sales roles are limited, to their own or their team's orders. Design, production, operations, service and accounts work as before.
2. **Check-in bar** no longer sits on every page once you're checked in. It shows on the Dashboard only, and the text wraps instead of being cut off.
3. **Prospects page on phone:**
   - Filters fold behind a "Filters" button, the same as Orders.
   - **The Year filter now works.** It did nothing before.
   - The "All Employees" filter and the "Employee" field are hidden for executives, because it's always themselves.
   - The 8 tiny unlabeled icons on each card became two rows of labeled, thumb-sized buttons: Call, WhatsApp, Brochure, Quote, Meeting, Order, Edit, Delete.
   - The status chip is bigger and easier to tap.
4. **Lead Desk:**
   - The working-status buttons wrap onto the screen instead of hiding off the right edge, are finger-sized, and tell screen readers which one is selected.
   - The "Created By Me" tab keeps its label on phone.
   - The jargon subtitle is replaced with plain words.
5. **No-branch case:** an executive without a branch sees "No branch set for you" straight away. The app no longer asks for location or calls the server for nothing.
6. **Quotations:** the search box says "Search by client name" for executives (no "executive name").

7. **Order Follow-ups:**
   - Opens on **To collect**: orders with money still due, oldest first.
   - An **All open** tab shows the rest.
   - Cards show 20 at a time with a "Show 20 more (80 left)" button. Totals and search still cover every order.
8. **Appointment note:** the automatic note now says "Sale confirmed, so this meeting was closed automatically." Old records show the new wording too.
9. **Approvals tabs** sit in one row on phone (Advance, Orders, Payments, Leaves) and scroll sideways if needed.
10. **Client names:**
    - Each link has a finger-sized tap area.
    - A client with no saved phone or ID now shows as plain text. Before, it was a red-dashed link to a dead page (`/clients/missing-client-id`).

## 5. Still open

- None of the items from the first pass. Small targets left on Lead Desk and Prospects are text links and quick-filter words, which is normal.

## 6. Before going live

- **Restart the real backend.** The owner checks and attendance code only work after a restart.
- **Assign every sales executive to a branch** (Attendance → Branches → People). Otherwise they can't check in.
