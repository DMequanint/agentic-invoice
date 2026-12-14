import { logger } from "@invoice/infra";
import type { Locale } from "@invoice/domain";

export interface AuthEmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface AuthEmailTemplate {
  subject: string;
  text: string;
}

export function verificationEmail(locale: Locale, url: string): AuthEmailTemplate {
  switch (locale) {
    case "en":
      return {
        subject: "Verify your email address",
        text: `Confirm your email address to activate your account:\n${url}`,
      };
    case "fr":
      return {
        subject: "Confirmez votre adresse e-mail",
        text: `Confirmez votre adresse e-mail pour activer votre compte :\n${url}`,
      };
    default:
      return {
        subject: "E-Mail-Adresse bestätigen",
        text: `Bestätigen Sie Ihre E-Mail-Adresse, um Ihr Konto zu aktivieren:\n${url}`,
      };
  }
}

export function passwordResetEmail(locale: Locale, url: string): AuthEmailTemplate {
  switch (locale) {
    case "en":
      return {
        subject: "Reset your password",
        text: `Use this link within 30 minutes to reset your password:\n${url}`,
      };
    case "fr":
      return {
        subject: "Réinitialisez votre mot de passe",
        text: `Utilisez ce lien dans les 30 minutes pour réinitialiser votre mot de passe :\n${url}`,
      };
    default:
      return {
        subject: "Passwort zurücksetzen",
        text: `Nutzen Sie diesen Link innerhalb von 30 Minuten, um Ihr Passwort zurückzusetzen:\n${url}`,
      };
  }
}

function maskEmail(value: string): string {
  const separator = value.indexOf("@");
  if (separator <= 0) return "[redacted]";
  return `${value.slice(0, 1)}***${value.slice(separator)}`;
}

export async function sendAuthEmail(message: AuthEmailMessage): Promise<void> {
  const webhookUrl = process.env.AUTH_EMAIL_WEBHOOK_URL;
  if (webhookUrl) {
    const token = process.env.AUTH_EMAIL_WEBHOOK_TOKEN;
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ to: message.to, subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`auth email delivery failed with status ${response.status}`);
    }
    return;
  }
  if (process.env.NODE_ENV === "development") {
    logger.info("auth.email.development", {
      to: maskEmail(message.to),
      subject: message.subject,
      text: message.text,
    });
    return;
  }
  throw new Error("auth email delivery is not configured");
}
