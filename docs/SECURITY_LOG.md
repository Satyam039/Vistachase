# Admin → Security: form senders and blocking

Owner request 2026-11-15: see the IP and location of whoever sends the website's forms, and block spammers.

## What is recorded
One `SecurityEvent` row per enquiry, account signup, partner application, concierge chat start (one per IP per
30 minutes), live chat start and "chat → support" handoff, and one per blocked sender every 10 minutes. Each row
has the form, the result (went through / spam dropped / refused / blocked) and why, the IP, name, email, browser,
and the city/region/country looked up from the IP after the response (Cloudflare headers when present, else
ipinfo.io with `IPINFO_TOKEN`, else ipwho.is; cached a day per IP). Rows older than 180 days are deleted.
Code: `backend/src/modules/security/visitor-log.ts`.

## Blocking
Admins block an IP or email from Admin → Security (one click on a row, or typed in). A blocked sender gets 403 on
every public POST/PUT/PATCH/DELETE under `/api` (forms, signup, partner apply, chat, bookings). Never blocked:
`/api/admin`, staff sign-in (`/api/auth/login|logout|me`), `/api/seo`, `/api/operations`, webhooks, health.
Private/server addresses, the admin's own current IP and staff emails can't be blocked. Every block and unblock is
in the audit log (`SENDER_BLOCKED` / `SENDER_UNBLOCKED`). The blocklist is cached for 30 seconds per API process.

## Live chat spam (automatic)

Code: `backend/src/modules/support/live-chat-spam.ts`. Before a live chat starts: honeypot, the
signed form token (missing/forged = bot; too fast = asked to retry), optional Turnstile, random
name, disposable email, no-MX email (asked to fix), links/spam words, and at most 3 chats an hour
per IP / 3 a day per email. A refused start creates no chat and alerts nobody.

Automatic blocks (rows with `auto = true`, shown as "Automatic · until …" in Admin → Security):

- spam words, a hidden/short link or 3+ links in the guest's text (before or during a chat): IP + email at once
- 12+ guest messages in one minute: chat closed, IP + email blocked
- 3 spam catches from one IP or email in 24 hours: that IP / email

They lapse by themselves (IP 7 days, email 30), never cover private/server IPs or staff emails, and
never replace a manual block. Staff can also press **Block** on a chat in Admin → Live chat: a
permanent block on the email and IP, chat ended. Unblock either kind in Admin → Security.

## Which IP
`clientIp()` only believes `X-Forwarded-For` when the request came from a local proxy (nginx / Next.js) and then
takes the right-most public address, the one our proxy added, so a visitor can't fake their IP by sending the header.
