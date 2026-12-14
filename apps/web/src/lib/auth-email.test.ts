import { afterEach, describe, expect, it, vi } from "vitest";
import { passwordResetEmail, sendAuthEmail, verificationEmail } from "./auth-email";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("auth email templates", () => {
  it("includes the link for every locale", () => {
    for (const locale of ["de", "en", "fr"] as const) {
      const verification = verificationEmail(locale, "https://app.example.com/verify?token=1");
      expect(verification.text).toContain("https://app.example.com/verify?token=1");
      expect(verification.subject.length).toBeGreaterThan(0);
      const reset = passwordResetEmail(locale, "https://app.example.com/reset?token=2");
      expect(reset.text).toContain("https://app.example.com/reset?token=2");
    }
  });

  it("states the reset link validity", () => {
    expect(passwordResetEmail("en", "https://app.example.com/reset").text).toContain("30 minutes");
    expect(passwordResetEmail("de", "https://app.example.com/reset").text).toContain("30 Minuten");
  });
});

describe("sendAuthEmail", () => {
  it("posts to the configured webhook with a bearer token", async () => {
    vi.stubEnv("AUTH_EMAIL_WEBHOOK_URL", "https://mailer.example.com/send");
    vi.stubEnv("AUTH_EMAIL_WEBHOOK_TOKEN", "token-1");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendAuthEmail({ to: "user@example.com", subject: "subject", text: "text" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mailer.example.com/send",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: "Bearer token-1" }),
      }),
    );
  });

  it("fails when the webhook rejects the message", async () => {
    vi.stubEnv("AUTH_EMAIL_WEBHOOK_URL", "https://mailer.example.com/send");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(
      sendAuthEmail({ to: "user@example.com", subject: "subject", text: "text" }),
    ).rejects.toThrow(/500/);
  });

  it("fails in production without a webhook", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_EMAIL_WEBHOOK_URL", "");
    await expect(
      sendAuthEmail({ to: "user@example.com", subject: "subject", text: "text" }),
    ).rejects.toThrow(/not configured/);
  });
});
