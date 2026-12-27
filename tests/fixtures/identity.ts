import assert from "node:assert/strict";
import type postgres from "postgres";
import type { LocalMail, LocalServices } from "../../apps/api/src/access/common.ts";
import { privateAccounts } from "../../apps/api/src/main.ts";
import { rehearsal } from "./lab.ts";
export const portal = "https://portal.invalid";
export const admin = "https://admin.invalid";
export function sessionCookie(res: Response, audience: "staff" | "customer") {
  assert.equal(res.status, 200);
  const [pair = "", ...attributes] = (res.headers.getSetCookie()[0] ?? "").split(";");
  assert.ok(pair.startsWith(`__Secure-${audience}.session_token=`));
  const flags = new Set(attributes.map((value) => value.trim().toLowerCase()));
  const age = audience === "staff" ? 900 : 3600;
  for (const flag of ["httponly", "secure", "samesite=strict", `max-age=${age}`])
    assert.ok(flags.has(flag), `Missing cookie attribute ${flag}`);
  return pair;
}

// Local stand-in for rendering. No credentials, sender selection or external delivery.
function renderSample(mail: LocalMail) {
  const tr = mail.language === "tr";
  const label = (en: string, turkish: string) => (tr ? turkish : en);
  const locale = tr ? "tr-TR" : "en-US";
  if (mail.code !== undefined) {
    const recovery = mail.purpose === "recovery";
    const purpose = recovery
      ? label("account recovery code", "hesap kurtarma kodu")
      : label("sign-in code", "giriş kodu");
    const subject = `Relavium Access ${purpose}`;
    const body = tr
      ? `${subject}: ${mail.code}. ${mail.validMinutes} dakika geçerlidir. Bu kod CLI cihazınızı bağlamaz. Kimseyle paylaşmayın.`
      : `${subject}: ${mail.code}. It expires in ${mail.validMinutes} minutes. It cannot connect a CLI device. Never share it.`;
    return { ...mail, locale, subject, body };
  }
  const subject =
    mail.purpose === "device-connected"
      ? label("CLI device connected", "CLI cihazı bağlandı")
      : label("CLI device disconnected", "CLI bağlantısı kesildi");
  const body = `${subject} · ${mail.label} · ${mail.deviceRef}\n${tr ? "Cihazlarınız" : "Your devices"}: ${portal}/device`;
  return { ...mail, locale, subject, body };
}
export function lab(
  database: postgres.Sql,
  factory = privateAccounts,
  codeProtection?: LocalServices["codeProtection"],
) {
  const messages: ReturnType<typeof renderSample>[] = [];
  let next: Record<string, unknown> | undefined;
  const services: LocalServices = {
    ...(codeProtection ? { codeProtection } : {}),
    database,
    identify(issuer, nonce) {
      const claim = next;
      next = undefined;
      if (!claim) return null;
      return {
        issuer,
        nonce,
        audience: portal,
        event: crypto.randomUUID(),
        expires: Date.now() + 30000,
        verified: true,
        ...claim,
      };
    },
    capture(mail) {
      if (!mail.id || !messages.some((item) => item.id === mail.id))
        messages.push(renderSample(mail));
    },
  };
  const api = factory(rehearsal, services);
  function request(body: unknown, cookie = "", origin = portal, path = "account") {
    return api.request(`${portal}/private/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });
  }
  return {
    api,
    services,
    request,
    messages,
    offer(email: string, subject: string, extra: Record<string, unknown> = {}) {
      next = { email, subject, ...extra };
    },
  };
}
