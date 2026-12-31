// Live chat spam protection (owner, 2026-12-31: "Automatic block nhi ho sakta kya ... detect karle
// chats se phele ki yeh spammers hai ... fir usko block karde"). A fake guest ("Amanda",
// Amanda@gmail.com) asked for a live agent about ski tours and wasted an agent's time.
//
// Before a chat starts (checkLiveChatStart), cheapest first:
//   1. Hidden honeypot field filled                         -> spam (bot)
//   2. Form token missing or forged -> spam (bot); sent within 3 seconds or a day old -> asked to
//      try again. Same token the enquiry form uses (modules/enquiries/spam.ts)
//   3. Cloudflare Turnstile, only when TURNSTILE_SECRET_KEY is set -> refused, may retry
//   4. Random-string name ("xkqzplWQ") or disposable email  -> spam
//   5. Email domain that can't receive mail (no MX)         -> refused: "check your email"
//   6. Links or spam words in what the guest wrote          -> spam, and blocked at once
//   7. More than 3 chats an hour from one IP, or 3 a day from one email -> spam
// Spam gets a polite refusal and no chat, no staff alert, no email. Every attempt is a row in
// Admin → Security (form LIVE_CHAT).
//
// Automatic blocks (into Admin → Security's block list, one-click Unblock there):
//   - Links/spam words in the guest's text, before or during a chat: IP + email at once.
//   - Flooding an open chat (12+ messages in a minute): IP + email at once, chat closed.
//   - 3 spam catches from one IP (or one email) within 24 hours: that IP (or email).
// Automatic blocks lapse on their own (IP 7 days, email 30 days), never touch private/server
// addresses or staff emails, and never replace a manual block. The checks are deliberately loose:
// one link, a typo'd email or a quick message never blocks anybody.

import prisma from "@/lib/db/prisma";
import { hasValidMxRecords, isSuspiciousEmail, DISPOSABLE_EMAIL_DOMAINS } from "@/lib/security/spam-detector";
import { formTokenProblem, looksLikeBotName, verifyTurnstile } from "@/modules/enquiries/spam";
import { autoBlock } from "@/modules/security/visitor-log";

/** Chats one IP may start in an hour, and one email in a day. */
export const MAX_CHATS_PER_IP_PER_HOUR = 3;
export const MAX_CHATS_PER_EMAIL_PER_DAY = 3;
/** Spam catches from one sender within 24 hours before it is blocked. */
export const STRIKES_TO_BLOCK = 3;
/** Guest messages in one chat within a minute that count as flooding. */
export const FLOOD_MESSAGES_PER_MINUTE = 12;

// Phrases that only spam uses. Kept short and specific on purpose: a real guest asking about a
// tour never writes these, and a broad list ("free", "offer", "money") would catch real people.
const SPAM_PHRASES: RegExp[] = [
  /\bcasino\b/i,
  /\bviagra\b/i,
  /\bcialis\b/i,
  /\bporn\w*/i,
  /\bcrypto\s*(currency|trading|investment|wallet|signals?)\b/i,
  /\bbinary options?\b/i,
  /\bbacklinks?\b/i,
  /\bguest posts?\b/i,
  /\bseo (services?|agency|expert|package)\b/i,
  /\b(rank|ranking) (your|ur) (website|site)\b/i,
  /\bfirst page (of|on) google\b/i,
  /\b(increase|boost) (your )?(website )?traffic\b/i,
  /\bbuy (followers|likes|reviews)\b/i,
  /\b(web|website|app) (design|development) services?\b/i,
  /\bmake money (online|fast|from home)\b/i,
  /\binvestment opportunit(y|ies)\b/i,
  /\bloan offers?\b/i,
  /\bcheap (essays?|pills|meds)\b/i,
];

// Link shorteners and invite links spammers use to hide where a link goes.
const HIDDEN_LINK = /\b(bit\.ly|tinyurl\.com|t\.me|cutt\.ly|is\.gd|goo\.gl|rebrand\.ly|shorturl\.at|wa\.me\/message)\//i;
const LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\./gi;

/** Why a guest's text looks like spam ("spam words", "too many links", "hidden link"), or null. */
export function chatTextProblem(text: string): string | null {
  if (!text.trim()) return null;
  if (SPAM_PHRASES.some((re) => re.test(text))) return "spam words";
  if (HIDDEN_LINK.test(text)) return "hidden link";
  // One or two links are normal ("is this the tour? vistachase.com/..."); three or more is spam.
  if ((text.match(LINK)?.length ?? 0) >= 3) return "too many links";
  return null;
}

export interface StartInput {
  name: string;
  email: string;
  note?: string;
  transcript: { role: "user" | "assistant"; content: string }[];
  website?: string;
  formToken?: string;
  turnstileToken?: string;
}

export type StartVerdict =
  | { ok: true }
  | {
      ok: false;
      /** SPAM: a bot or spammer (counts as a strike). REFUSED: maybe a person, asked to fix it. */
      outcome: "SPAM" | "REFUSED";
      reason: string;
      /** What the guest is told. */
      error: string;
      /** Field errors for the form, if any. */
      fields?: Record<string, string[]>;
      /** Ask the browser to fetch a fresh form token and try again. */
      retry?: boolean;
      /** Block the sender right away (spam text), not only after 3 strikes. */
      blockNow?: boolean;
    };

const GENERIC = "We couldn't start the chat. Please reload the page and try again, or email support@vistachase.com.";

/** The checks before a live chat starts (see the top of this file). */
export async function checkLiveChatStart(input: StartInput, ip: string, now = Date.now()): Promise<StartVerdict> {
  if (input.website?.trim()) return { ok: false, outcome: "SPAM", reason: "honeypot filled", error: GENERIC };

  const tokenProblem = formTokenProblem(input.formToken, now);
  // Too fast or a page left open for a day can be a person: ask again, no strike. A missing or
  // forged token is a bot posting straight to the API.
  if (tokenProblem === "form sent too fast" || tokenProblem === "stale form token") {
    return { ok: false, outcome: "REFUSED", reason: tokenProblem, error: "Please wait a moment and press Start live chat again.", retry: true };
  }
  if (tokenProblem) return { ok: false, outcome: "SPAM", reason: tokenProblem, error: GENERIC, retry: true };

  if (!(await verifyTurnstile(input.turnstileToken, ip))) {
    return { ok: false, outcome: "REFUSED", reason: "Turnstile check failed", error: "Please complete the security check and try again.", retry: true };
  }

  if (looksLikeBotName(input.name)) return { ok: false, outcome: "SPAM", reason: "random-string name", error: GENERIC };

  const email = input.email.trim().toLowerCase();
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain) || isSuspiciousEmail(email)) {
    return { ok: false, outcome: "SPAM", reason: "disposable or fake email", error: "Please use your real email address so our team can reply.", fields: { email: ["Please use your real email address."] } };
  }
  if (!(await hasValidMxRecords(domain))) {
    return {
      ok: false,
      outcome: "REFUSED",
      reason: "email domain can't receive mail",
      error: "That email address can't receive mail. Please check it.",
      fields: { email: ["That email address can't receive mail. Please check it."] },
    };
  }

  const guestText = [input.note ?? "", ...input.transcript.filter((m) => m.role === "user").map((m) => m.content)].join("\n");
  const textProblem = chatTextProblem(guestText);
  if (textProblem) return { ok: false, outcome: "SPAM", reason: `${textProblem} in the message`, error: GENERIC, blockNow: true };

  const hourAgo = new Date(now - 60 * 60_000);
  const dayAgo = new Date(now - 24 * 60 * 60_000);
  const [byIp, byEmail] = await Promise.all([
    ip && ip !== "unknown" ? prisma.liveChat.count({ where: { ip, createdAt: { gte: hourAgo } } }) : Promise.resolve(0),
    prisma.liveChat.count({ where: { email: { equals: email, mode: "insensitive" }, createdAt: { gte: dayAgo } } }),
  ]);
  if (byIp >= MAX_CHATS_PER_IP_PER_HOUR || byEmail >= MAX_CHATS_PER_EMAIL_PER_DAY) {
    return {
      ok: false,
      outcome: "SPAM",
      reason: byIp >= MAX_CHATS_PER_IP_PER_HOUR ? "too many chats from this IP" : "too many chats from this email",
      error: "You've started several chats already. Please continue in your open chat, or email support@vistachase.com and we'll reply.",
    };
  }
  return { ok: true };
}

/**
 * After a spam catch has been recorded in Admin → Security: blocks the sender at once for spam
 * text, or once an IP or email has STRIKES_TO_BLOCK catches in 24 hours.
 */
export async function blockIfRepeated(input: { ip: string; email?: string | null; reason: string; blockNow?: boolean }) {
  if (input.blockNow) return autoBlock({ ip: input.ip, email: input.email, reason: `live chat ${input.reason}` });
  const since = new Date(Date.now() - 24 * 60 * 60_000);
  const email = input.email?.trim().toLowerCase() || null;
  const [ipStrikes, emailStrikes] = await Promise.all([
    prisma.securityEvent.count({ where: { form: "LIVE_CHAT", outcome: "SPAM", ip: input.ip, createdAt: { gte: since } } }),
    email ? prisma.securityEvent.count({ where: { form: "LIVE_CHAT", outcome: "SPAM", email, createdAt: { gte: since } } }) : Promise.resolve(0),
  ]);
  const ipHit = ipStrikes >= STRIKES_TO_BLOCK;
  const emailHit = emailStrikes >= STRIKES_TO_BLOCK;
  if (!ipHit && !emailHit) return { ip: false, email: false };
  return autoBlock({
    ip: ipHit ? input.ip : null,
    email: emailHit ? email : null,
    reason: `${STRIKES_TO_BLOCK} live chat spam attempts in 24 hours (last: ${input.reason})`,
  });
}

/**
 * True when the guest has sent FLOOD_MESSAGES_PER_MINUTE or more messages in this chat in the last
 * minute. The concierge conversation copied in when the chat started doesn't count.
 */
export async function isFlooding(chat: { id: string; createdAt: Date }, now = Date.now()) {
  const from = Math.max(now - 60_000, chat.createdAt.getTime() + 1_000);
  const recent = await prisma.liveChatMessage.count({ where: { chatId: chat.id, sender: "GUEST", createdAt: { gte: new Date(from) } } });
  return recent >= FLOOD_MESSAGES_PER_MINUTE;
}
