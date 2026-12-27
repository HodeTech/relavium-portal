import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { language, mailbox, planName, reference, review } from "@portal/contracts";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DB, LocalMail } from "../access/common.ts";
import type { Notice } from "../checkout/outcomes.ts";
import { mailRoute, type Purpose, purposes, type Route } from "./config.ts";

export type { Family } from "./config.ts";
export const stamp = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
export const recipientAddress = mailbox.refine((s) => s.indexOf("@") <= 64);
function render(
  route: Route,
  purpose: Purpose,
  to: string,
  locale: "en" | "tr",
  deadline: number,
  subject: string,
  text: string,
) {
  const parsed = mailRoute.safeParse(route);
  if (!parsed.success || parsed.data.family !== purposes[purpose])
    throw new Error("Invalid mail configuration");
  const { sender, classifications } = parsed.data;
  return JSON.stringify({
    sender: { profile: sender.profile, address: sender.address },
    to: [{ address: recipientAddress.parse(to) }],
    content: { locale: language.parse(locale), subject, text },
    expiresAt: stamp(deadline),
    classification: classifications[purpose],
  });
}

// Only the private producer and the matching worker receive a family-specific lab key.
export function vault(key: Buffer) {
  if (key.length !== 32) throw new Error("Invalid mail configuration");
  return {
    bind(event: string, body: string) {
      return createHmac("sha256", key)
        .update(JSON.stringify(["notice", event, body]))
        .digest();
    },
    seal(event: string, body: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(event));
      const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    },
    open(event: string, value: Buffer) {
      const cipher = createDecipheriv("aes-256-gcm", key, value.subarray(0, 12));
      cipher.setAAD(Buffer.from(event));
      cipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString("utf8");
    },
  };
}
export type Vault = ReturnType<typeof vault>;

export async function queueCode(
  db: DB,
  m: LocalMail,
  protection?: Pick<Vault, "seal">,
  route?: Route,
) {
  if (!m.code || !/^\d{6}$/.test(m.code)) throw new Error("Mail unavailable");
  const enabled = (await db.execute(sql`select mail.codes() as enabled`))[0]?.enabled;
  if (enabled && (!protection || !route)) throw new Error("Mail unavailable");
  const recovery = m.purpose === "recovery";
  const [row] = await db.execute(
    sql`select ticket,floor(extract(epoch from sent)+${m.validMinutes * 60}::int)*1000 as expiry from identity.challenge where email=${m.to} and recovery=${recovery} and not invalidated`,
  );
  const id = z.uuid().parse(row?.ticket);
  const envelope =
    enabled && protection && route
      ? protection.seal(id, codeText(m, Number(row?.expiry), route))
      : null;
  const [result] = await db.execute(
    sql`select mail.issue(${id},${m.language},${envelope}) as handled`,
  );
  if (typeof result?.handled !== "boolean") throw new Error("Mail unavailable");
  return result.handled;
}
export function codeText(m: Extract<LocalMail, { code: string }>, deadline: number, route: Route) {
  if (
    typeof m.code !== "string" ||
    !/^\d{6}$/.test(m.code) ||
    !Number.isSafeInteger(m.validMinutes) ||
    m.validMinutes < 1
  )
    throw new Error("Mail unavailable");
  const recovery = m.purpose === "recovery";
  const tr = m.language === "tr";
  const labels = recovery
    ? { en: "account recovery", tr: "hesap kurtarma" }
    : { en: "sign-in", tr: "giriş" };
  const label = labels[m.language];
  const subject = tr ? `Relavium Access ${label} kodu` : `Relavium Access ${label} code`;
  const warning = recovery
    ? { en: " Recovery closes other sessions.", tr: " Kurtarma, diğer oturumları kapatır." }[
        m.language
      ]
    : "";
  const text = tr
    ? `${subject}: ${m.code}. ${m.validMinutes} dakika geçerlidir.${warning} Bu kod CLI cihazınızı bağlamaz. Kimseyle paylaşmayın.`
    : `${subject}: ${m.code}. It expires in ${m.validMinutes} minutes.${warning} It cannot connect a CLI device. Never share it.`;
  return render(route, m.purpose, m.to, m.language, deadline, subject, text);
}

export const destination = z.object({
  email: recipientAddress,
  language: language.optional(),
  label: review.shape.label.optional(),
  device: z.uuid().optional(),
});
export function deviceText(
  to: z.infer<typeof destination>,
  connected: boolean,
  locale: "en" | "tr",
  deadline: number,
  route: Route,
) {
  const tr = locale === "tr";
  const subjects = connected
    ? { en: "CLI device connected", tr: "CLI cihazı bağlandı" }
    : { en: "CLI device disconnected", tr: "CLI bağlantısı kesildi" };
  const subject = subjects[locale];
  const { label, device } = destination.parse(to);
  if (!label || !device) throw new Error("Device unavailable");
  return render(
    route,
    connected ? "device-connected" : "device-disconnected",
    to.email,
    locale,
    deadline,
    subject,
    `${subject} · ${label} · ${reference(device)}\n${tr ? "Cihazlarınız" : "Your devices"}: https://portal.invalid/device`,
  );
}
const titles = {
  receipt: ["Your Relavium receipt", "Relavium makbuzunuz"],
  "recharge-paid": ["Automatic top-up receipt", "Otomatik bakiye yükleme makbuzu"],
  "recharge-failed": ["Automatic top-up failed", "Otomatik bakiye yüklenemedi"],
  "renewal-failed": ["Subscription renewal failed", "Abonelik yenilenemedi"],
  "renewal-reminder": ["Upcoming subscription renewal", "Yaklaşan abonelik yenilemesi"],
};
export function billingText(email: string, n: Notice, deadline: number, route: Route) {
  const tr = n.language === "tr";
  const subject = z.string().parse(titles[n.purpose][tr ? 1 : 0]);
  let text = subject;
  if (n.purpose === "renewal-reminder") {
    const { plan, totalUSD, date } = z
      .object({ plan: planName.exclude(["Free"]), totalUSD: z.int().positive(), date: z.int() })
      .parse(n.renewal);
    const locale = tr ? "tr-TR" : "en-US";
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
      date,
    );
    const amount = (totalUSD / 100).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    text = tr
      ? `${plan} planınızın yenileme tarihi ${day} (UTC). Beklenen tutar ${amount} USD.`
      : `Your ${plan} plan renews on ${day} (UTC). Expected charge: ${amount} USD.`;
  }
  const link = z
    .string()
    .regex(/^https:\/\/portal\.invalid\/account#(?:billing|subscription|receipt=[0-9a-f-]{36})$/)
    .parse(n.link);
  return render(
    route,
    n.purpose,
    email,
    n.language,
    deadline,
    subject,
    `${text}\n${tr ? "Hesabınızda inceleyin" : "Review in your account"}: ${link}`,
  );
}
