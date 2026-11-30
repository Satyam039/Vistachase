// Sign-in code email (owner, 2026-11-30: the /seo "Verification Code" page said a code was sent
// but none arrived, even after Resend code). When the email provider reports a failed send, the
// sign-in and resend answers now say so instead of claiming the code was sent.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { hashPassword } from "@/lib/auth/auth";
import { setEmailProvider } from "@/lib/email/email.provider";

const app = createApp();
const ip = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const PASSWORD = "a-long-password";
let email = "";
let sendOk = true;
const sent: string[] = [];

beforeAll(async () => {
  email = `login-code-${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
  await prisma.user.create({ data: { email, passwordHash: await hashPassword(PASSWORD), name: "Seo Person", role: "SEO_MANAGER" } });
  setEmailProvider({
    async sendEmail(payload) {
      if (!sendOk) return { success: false, error: "Invalid login: 535 Username and Password not accepted" };
      sent.push(String(payload.to));
      return { success: true, messageId: "m1" };
    },
  });
});

afterAll(() => setEmailProvider(null));

const login = () => request(app).post("/api/auth/login").set("X-Forwarded-For", ip()).send({ email, password: PASSWORD, enforceOtp: true });
const resend = () => request(app).post("/api/auth/resend-otp").set("X-Forwarded-For", ip()).send({ email });

describe("sign-in code email", () => {
  it("asks for the code when the email was sent", async () => {
    sendOk = true;
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body.requireOtp).toBe(true);
    expect(sent).toContain(email);
  });

  it("says the email failed instead of claiming it was sent", async () => {
    sendOk = false;
    const res = await login();
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.requireOtp).toBeUndefined();
    expect(res.body.error).toMatch(/couldn't send the verification code/);
  });

  it("Resend code reports a failed send too", async () => {
    sendOk = false;
    const res = await resend();
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/couldn't send the verification code/);
    sendOk = true;
    const ok = await resend();
    expect(ok.status).toBe(200);
  });
});
