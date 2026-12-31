// Live chat spam protection (modules/support/live-chat-spam.ts): checks before a chat starts,
// automatic blocks into Admin → Security, and staff's Block button in Admin → Live chat.

import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { signToken } from "@/lib/auth/auth";
import { issueFormToken } from "@/modules/enquiries/spam";
import { chatTextProblem, FLOOD_MESSAGES_PER_MINUTE } from "@/modules/support/live-chat-spam";
import { forgetBlocklist } from "@/modules/security/visitor-log";

const app = createApp();
let staffCookie = "";

// Public test addresses (TEST-NET-2), a new one per test so limits and blocks don't leak.
const ipBase = Math.floor(Math.random() * 200);
let k = 0;
const freshIp = () => `198.51.${100 + ((ipBase + k++) % 150)}.${1 + Math.floor(Math.random() * 250)}`;
const freshEmail = () => `guest-${Math.random().toString(36).slice(2, 10)}@example.com`;

beforeAll(async () => {
  const agent = await prisma.user.create({ data: { email: `spam-agent-${Date.now()}@example.com`, passwordHash: "x", name: "Rahul Sheokand", role: "OPERATOR" } });
  staffCookie = `vc_token=${signToken({ userId: agent.id, email: agent.email, role: "OPERATOR", name: agent.name })}`;
});

const start = (ip: string, body: Record<string, unknown> = {}) =>
  request(app)
    .post("/api/concierge/live-chat")
    .set("X-Forwarded-For", ip)
    .send({ name: "Amanda Clarke", email: freshEmail(), note: "Do you have tours to Lake Louise in July?", formToken: issueFormToken(Date.now() - 10_000), transcript: [], ...body });

const blockOf = (kind: "IP" | "EMAIL", value: string) => prisma.blockedSender.findUnique({ where: { kind_value: { kind, value: value.toLowerCase() } } });
const spamEvents = (ip: string) => prisma.securityEvent.findMany({ where: { form: "LIVE_CHAT", ip }, orderBy: { createdAt: "asc" } });

describe("spam text", () => {
  it("lets normal questions and one or two links through", () => {
    expect(chatTextProblem("Hi, can we pay in cash? We are 4 adults.")).toBeNull();
    expect(chatTextProblem("Is this the tour? https://www.vistachase.com/tours/banff")).toBeNull();
    expect(chatTextProblem("Can I pay with bitcoin? I work from home so dates are flexible.")).toBeNull();
    expect(chatTextProblem("Do you do escorted tours? Where can I get forex in Banff?")).toBeNull();
  });
  it("catches spam words, hidden links and link dumps", () => {
    expect(chatTextProblem("We offer SEO services to rank your website")).toBe("spam words");
    expect(chatTextProblem("Get 1000 backlinks today")).toBe("spam words");
    expect(chatTextProblem("check this t.me/joinchat123")).toBe("hidden link");
    expect(chatTextProblem("http://a.ru http://b.ru http://c.ru")).toBe("too many links");
  });
});

describe("before a live chat starts", () => {
  it("starts a real guest's chat and saves the IP for Block", async () => {
    const ip = freshIp();
    const res = await start(ip);
    expect(res.status).toBe(201);
    const chat = await prisma.liveChat.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(chat.ip).toBe(ip);
  });

  it("refuses a bot: no form token, a form sent too fast, a filled honeypot, a random name", async () => {
    const ip = freshIp();
    expect((await start(ip, { formToken: undefined })).status).toBe(400);
    expect((await start(freshIp(), { formToken: issueFormToken(Date.now()) })).body.retry).toBe(true);
    expect((await start(freshIp(), { website: "http://spam" })).status).toBe(400);
    expect((await start(freshIp(), { name: "xQkZpLmWvR" })).status).toBe(400);
    expect(await prisma.liveChat.count({ where: { name: "xQkZpLmWvR" } })).toBe(0);
    expect(await prisma.liveChat.count({ where: { ip } })).toBe(0);
    const [ev] = await spamEvents(ip);
    expect(ev).toMatchObject({ outcome: "SPAM", reason: "missing form token" });
  });

  it("refuses a disposable email, and asks to check an email that can't receive mail", async () => {
    const res = await start(freshIp(), { email: "amanda@mailinator.com" });
    expect(res.status).toBe(400);
    expect(res.body.fields.email).toBeTruthy();
    const ip = freshIp();
    const noMx = await start(ip, { email: "amanda@fake-domain.test" });
    expect(noMx.status).toBe(400);
    expect(noMx.body.error).toContain("can't receive mail");
    // A refusal (not spam) is recorded in the background.
    await vi.waitFor(async () => expect((await spamEvents(ip))[0]?.outcome).toBe("REFUSED"));
  });

  it("blocks the IP and email at once for spam text, and the block stops their next chat", async () => {
    const ip = freshIp();
    const email = freshEmail();
    const res = await start(ip, { email, note: "We offer SEO services, first page of Google guaranteed" });
    expect(res.status).toBe(400);
    const ipBlock = await blockOf("IP", ip);
    expect(ipBlock).toMatchObject({ auto: true });
    expect(ipBlock!.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600_000);
    expect(await blockOf("EMAIL", email)).toMatchObject({ auto: true });
    const again = await start(ip);
    expect(again.status).toBe(403);
  });

  it("allows 3 chats an hour from one IP, then counts more as spam and blocks after 3 catches", async () => {
    const ip = freshIp();
    // One catch from earlier today (the route's own rate limit allows 5 starts per 10 minutes).
    await prisma.securityEvent.create({ data: { form: "LIVE_CHAT", outcome: "SPAM", reason: "honeypot filled", ip } });
    for (let i = 0; i < 3; i++) expect((await start(ip)).status).toBe(201);
    for (let i = 0; i < 2; i++) {
      const res = await start(ip);
      expect(res.status).toBe(400);
      expect(res.body.error).toContain("several chats");
    }
    expect(await blockOf("IP", ip)).toMatchObject({ auto: true });
    expect((await start(ip)).status).toBe(403);
  });

  it("never auto-blocks a private address", async () => {
    const ip = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    await start(ip, { note: "cheap backlinks here" });
    expect(await blockOf("IP", ip)).toBeNull();
  });

  it("lets a sender through again once an automatic block lapses", async () => {
    const ip = freshIp();
    await prisma.blockedSender.create({ data: { kind: "IP", value: ip, auto: true, expiresAt: new Date(Date.now() - 1000), reason: "Auto: test" } });
    forgetBlocklist();
    expect((await start(ip)).status).toBe(201);
  });
});

describe("during a live chat", () => {
  it("closes the chat and blocks the sender when a message is spam", async () => {
    const ip = freshIp();
    const email = freshEmail();
    const { body } = await start(ip, { email });
    const res = await request(app).post(`/api/concierge/live-chat/${body.id}/messages`).set("X-Forwarded-For", ip).send({ token: body.token, body: "Buy followers cheap at http://x.ru" });
    expect(res.status).toBe(201);
    expect(res.body.chat.status).toBe("CLOSED");
    const chat = await prisma.liveChat.findUniqueOrThrow({ where: { id: body.id } });
    expect(chat.closedReason).toBe("SPAM");
    expect(await blockOf("EMAIL", email)).toMatchObject({ auto: true });
    expect(await blockOf("IP", ip)).toMatchObject({ auto: true });
  });

  it("closes a chat that is flooded with messages", async () => {
    const ip = freshIp();
    const { body } = await start(ip);
    await new Promise((r) => setTimeout(r, 1100)); // the copied conversation doesn't count
    let last;
    for (let i = 0; i < FLOOD_MESSAGES_PER_MINUTE; i++) {
      last = await request(app).post(`/api/concierge/live-chat/${body.id}/messages`).set("X-Forwarded-For", ip).send({ token: body.token, body: `hello ${i}` });
    }
    expect(last!.body).toMatchObject({ chat: { status: "CLOSED" } });
  });

  it("keeps an ordinary conversation open", async () => {
    const ip = freshIp();
    const { body } = await start(ip);
    for (const text of ["Hi", "Is pickup from Canmore possible?", "Thanks!"]) {
      const res = await request(app).post(`/api/concierge/live-chat/${body.id}/messages`).set("X-Forwarded-For", ip).send({ token: body.token, body: text });
      expect(res.body.chat.status).toBe("WAITING");
    }
  });
});

describe("Block button in Admin → Live chat", () => {
  it("blocks the guest's email and IP permanently and ends the chat", async () => {
    const ip = freshIp();
    const email = freshEmail();
    const { body } = await start(ip, { email });
    // An automatic block on the IP already: Block makes it permanent.
    await prisma.blockedSender.create({ data: { kind: "IP", value: ip, auto: true, expiresAt: new Date(Date.now() + 3600_000), reason: "Auto: x" } });

    const res = await request(app).post(`/api/admin/live-chats/${body.id}/block`).set("Cookie", staffCookie).set("X-Forwarded-For", "192.0.2.10").send({});
    expect(res.status).toBe(200);
    expect(res.body.blocked.map((b: { kind: string }) => b.kind).sort()).toEqual(["EMAIL", "IP"]);
    expect(res.body.chat.status).toBe("CLOSED");
    expect(res.body.chat.closedReason).toBe("BLOCKED");
    expect(res.body.chat.blocked).toEqual({ email: { auto: false }, ip: { auto: false } });
    expect(await blockOf("IP", ip)).toMatchObject({ auto: false, expiresAt: null });
    expect(await blockOf("EMAIL", email)).toMatchObject({ auto: false, expiresAt: null });

    const log = await prisma.auditLog.findFirst({ where: { action: "SENDER_BLOCKED", entityId: res.body.blocked[0].id } });
    expect(log).toBeTruthy();
  });

  it("doesn't block the agent's own IP", async () => {
    const ip = freshIp();
    const { body } = await start(ip);
    const res = await request(app).post(`/api/admin/live-chats/${body.id}/block`).set("Cookie", staffCookie).set("X-Forwarded-For", ip).send({});
    expect(res.body.blocked.map((b: { kind: string }) => b.kind)).toEqual(["EMAIL"]);
    expect(res.body.skipped[0]).toContain("same as yours");
  });

  it("is for staff only", async () => {
    const { body } = await start(freshIp());
    expect((await request(app).post(`/api/admin/live-chats/${body.id}/block`).send({})).status).toBe(403);
  });
});
