import { type Billing, charge, profile, type Quote, recharge } from "@portal/contracts/checkout";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import {
  type Actions,
  type Command,
  cents,
  country,
  Price,
  planTerms,
  usd,
} from "./checkout-ui.tsx";

function when(ms: number, tr: boolean) {
  return new Date(ms).toLocaleString(tr ? "tr-TR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "long",
  });
}
export function itemName(item: Quote["item"], tr: boolean) {
  if (item.kind === "manual") return tr ? "Bakiye yükleme" : "Balance top-up";
  if (item.kind === "automatic") return tr ? "Otomatik yükleme" : "Auto-recharge";
  const period = item.months === 12 ? (tr ? "Yıllık" : "Annual") : tr ? "Aylık" : "Monthly";
  return `${item.plan} · ${period}`;
}
function method(id: string, tr: boolean, hosted?: string[]) {
  if (hosted?.includes(id))
    return `${tr ? "Güvenli ödeme sayfası" : "Hosted checkout"} · ${id.slice(-6).toUpperCase()}`;
  return `${tr ? "Deneme" : "Test"} · ${id.slice(-6).toUpperCase()}`;
}
function recipient(q: Quote, tr: boolean) {
  const kind =
    q.profile.kind === "business" ? (tr ? "İşletme" : "Business") : tr ? "Kişisel" : "Personal";
  return [q.profile.recipient, kind, country(q.profile.country, tr)].join(" · ");
}
function breakdown(q: Quote, tr: boolean) {
  return [
    [tr ? "Tutar" : "Subtotal", usd(q.principal, tr)],
    [
      `${tr ? "Vergi" : "Tax"} (${new Intl.NumberFormat(tr ? "tr-TR" : "en-US", { style: "percent", maximumFractionDigits: 2 }).format(q.taxBps / 10000)})`,
      usd(q.total - q.principal, tr),
    ],
    [tr ? "Toplam" : "Total", usd(q.total, tr)],
  ] as const;
}
type Dialog = Readonly<{ close: () => void }>;
function Sheet({
  title,
  children,
  close,
  tr,
  busy,
  returnId,
}: Dialog &
  Readonly<{ returnId?: string; title: string; children: ReactNode; tr: boolean; busy: boolean }>) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      className="payment-sheet"
      data-return-id={returnId}
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="stack">
        <div className="row between">
          <h2 id={id}>{title}</h2>
          <button type="button" onClick={close} disabled={busy}>
            {tr ? "Kapat" : "Close"}
          </button>
        </div>
        <div role="status">
          {busy ? (tr ? "İşlem kontrol ediliyor…" : "Checking the result…") : null}
        </div>
        <div aria-busy={busy} className="stack">
          {children}
        </div>
      </div>
    </dialog>
  );
}
function renewalTime(q: Quote, months: number) {
  const d = new Date(q.created);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.getTime();
}
export function Review({
  elapsed,
  restricted,
  quote: q,
  owner,
  planName,
  tr,
  busy,
  data,
  run,
  close,
}: Actions & Dialog & { quote: Quote; owner: string; planName: string; elapsed: () => number }) {
  const lifetime = q.expires - q.created;
  const [expired, set] = useState(() => elapsed() >= lifetime);
  useLayoutEffect(() => {
    const timer = setTimeout(() => set(true), Math.max(0, lifetime - elapsed()));
    return () => clearTimeout(timer);
  }, [elapsed, lifetime]);

  return (
    <Sheet tr={tr} title={tr ? "Ödemeyi incele" : "Review payment"} busy={busy} close={close}>
      <div>
        <h3>{itemName(q.item, tr)}</h3>
        <p>
          {owner} · {planName}
        </p>
        <p>{recipient(q, tr)}</p>
        <small>{method(q.method, tr, data.hosted)}</small>
      </div>
      <div>
        {breakdown(q, tr)
          .slice(0, 2)
          .map(([k, v]) => (
            <div className="row between" key={k}>
              <span>{k}</span>
              {v}
            </div>
          ))}
        <div className="row between sum">
          <b>{tr ? "Bugün" : "Due today"}</b>
          <Price tr={tr} data={data} value={q.total} />
        </div>
      </div>
      <p>{tr ? "Bugünkü USD toplamına vergi dahildir." : "Today’s USD total includes tax."}</p>
      {q.item.kind === "subscription" ? (
        <>
          <small>{planTerms(q.item.plan, tr)}</small>
          <p>
            {q.item.months === 12
              ? tr
                ? "10 aylık tutar peşin ödenir. Haklar 12 ay boyunca her ay yenilenir."
                : "Pay for 10 months upfront. Allowances refresh each month for 12 months."
              : tr
                ? "Kullanım hakkı aylıktır."
                : "Allowances refresh monthly."}
          </p>
          <p>
            {tr
              ? "Ödeme doğrulanınca plan başlar. Bugün başlarsa tahmini yenileme"
              : "The plan starts on payment verification. Estimated renewal if activated now"}{" "}
            · {when(renewalTime(q, q.item.months), tr)} · {usd(q.total, tr)}{" "}
            {q.item.months === 12 ? (tr ? "yıllık" : "annually") : tr ? "aylık" : "monthly"}
          </p>
          <small>
            {tr
              ? "İptal dönem sonunda geçerli olur. İlk ödeme ve yenilemelerden sonra 7 gün içinde kısmi iade istenebilir. Bu denemede otomatik yenileme tahsilatı, iptal ve iade başvurusu kapalıdır."
              : "Cancellation takes effect at term end. The first purchase and renewals may qualify for a partial refund within 7 days. Automatic renewal charges, cancellation and refund requests are unavailable in this test."}
          </small>
        </>
      ) : (
        <p>
          {tr
            ? "Tek seferlik yükleme. Vergi bakiyeye eklenmez. Bakiye bu hesapta süresiz kalır ve devredilemez. Harcama izinleriniz değişmez. Kullanılmamış yüklemeler için ilk 7 günde iade istenebilir. Bu denemede iade başvurusu kapalıdır."
            : "One-time top-up. Funds exclude tax, never expire and cannot be transferred. Spending permissions stay unchanged. Unused top-ups may qualify for a refund within 7 days. Refund requests are unavailable in this test."}
        </p>
      )}
      <small>
        {tr ? "Deneme ödemesi · Gerçek tahsilat yapılmaz" : "Test checkout · No real charge"} ·{" "}
        {tr ? "Teklif sonu" : "Quote expires"} · {when(q.expires, tr)}
      </small>
      {expired ? (
        <p role="alert">
          {tr
            ? "Teklifin süresi doldu. Kapatıp tekrar inceleyin."
            : "Quote expired. Close and review again."}
        </p>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={busy || restricted}
          onClick={() => void run({ kind: "confirm", order: q.id, consent: "pay-usd" })}
        >
          {tr ? "Deneme ödemesini onayla" : "Confirm test payment"} · {usd(q.total, tr)}
        </button>
      )}
    </Sheet>
  );
}
type Issued = NonNullable<Billing["document"]>;
function rows({ quote: q, captured }: Issued, tr: boolean) {
  return [
    [tr ? "Belge" : "Document", q.id],
    [tr ? "Ödeme tarihi" : "Paid", when(captured, tr)],
    [tr ? "Alıcı" : "Recipient", recipient(q, tr)],
    [tr ? "İşlem" : "Item", itemName(q.item, tr)],
    ...breakdown(q, tr),
  ] as const;
}
export function Document({
  doc,
  recheck,
  revision,
  tr,
  busy,
  run,
  close,
  data,
}: Actions & Dialog & { doc: Issued; revision: number; recheck: () => void }) {
  const title =
    doc.quote.item.kind === "subscription"
      ? tr
        ? "Deneme faturası"
        : "Test invoice"
      : tr
        ? "Deneme makbuzu"
        : "Test receipt";
  const [downloading, loading] = useState(false);
  const [failed, fail] = useState(false);
  const ref = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => ref.current?.abort(), []);
  async function download() {
    if (doc.issuerPdf === "available") {
      loading(true);
      fail(false);
      const controller = new AbortController();
      ref.current = controller;
      try {
        const res = await fetch("/private/v1/account", {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
          headers: { "content-type": "application/json", accept: "application/pdf" },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          body: JSON.stringify({
            action: "checkout",
            version: data.version,
            scope: data.scope,
            operation: crypto.randomUUID(),
            revision,
            expected: data.revision,
            command: { kind: "document", order: doc.quote.id },
          }),
        });
        if ([401, 403, 409].includes(res.status)) {
          if (!controller.signal.aborted) recheck();
          return;
        }
        if (!res.ok || res.headers.get("content-type") !== "application/pdf")
          throw new Error("document");
        const file = await res.blob();
        if (controller.signal.aborted) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = `relavium-${doc.quote.id}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } catch {
        fail(true);
      } finally {
        loading(false);
      }
      return;
    }
    const current = (await run({ kind: "document", order: doc.quote.id }))?.document;
    if (!current || current.quote.id !== doc.quote.id) {
      close();
      return;
    }
    const body = [title, ...rows(current, tr).map((row) => row.join(" · "))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    a.download = `relavium-${doc.quote.id}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <Sheet close={close} title={title} busy={busy || downloading} tr={tr}>
      <dl>
        {rows(doc, tr).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {doc.issuerPdf === "held" && (
        <p role="status">
          {tr
            ? "Belge inceleme süresince indirilemez."
            : "Document download is on hold during review."}
        </p>
      )}
      {failed && (
        <p role="alert">
          {tr
            ? "Belge indirilemedi. Erişiminizi kontrol edin."
            : "Download failed. Check your access."}
        </p>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy || downloading || doc.issuerPdf === "held"}
        onClick={() => void download()}
      >
        {tr ? "Belgeyi indir" : "Download document"}
      </button>
    </Sheet>
  );
}
export function History({ tr, data, busy, run }: Actions) {
  const states = {
    pending: tr ? "Bekliyor" : "Pending",
    paid: tr ? "Ödendi" : "Paid",
    declined: tr ? "Reddedildi" : "Declined",
    review: tr ? "İncelemede" : "Under review",
    cancelled: tr ? "İptal" : "Cancelled",
  };
  return (
    <section className="panel stack" data-return-id="billing-history">
      <div className="row between">
        <h2 id="billing-history" tabIndex={-1}>
          {tr ? "Ödeme geçmişi" : "Payment history"}
        </h2>
        <button type="button" disabled={busy} onClick={() => void run({ kind: "read" })}>
          {tr ? "En yeni işlemler" : "Latest payments"}
        </button>
      </div>
      {data.history.length === 0 ? (
        <p>{tr ? "Henüz ödeme yok." : "No payments yet."}</p>
      ) : (
        <ul>
          {data.history.map((r) => (
            <li className="checkout-row" key={r.order}>
              <div>
                <b>{itemName(r.item, tr)}</b>
                <small>
                  {r.captured ? (tr ? "Ödendi" : "Paid") : tr ? "Oluşturuldu" : "Created"} ·{" "}
                  <time dateTime={new Date(r.captured ?? r.created).toISOString()}>
                    {when(r.captured ?? r.created, tr)}
                  </time>
                </small>
              </div>
              <div>
                {usd(r.total, tr)}
                <small>
                  {states[r.status]}
                  {r.refunded && (tr ? " · İade edildi" : " · Refunded")}
                </small>
              </div>
              {r.captured && r.status !== "review" && (
                <button
                  type="button"
                  disabled={busy}
                  id={`receipt-${r.order}`}
                  aria-description={`${itemName(r.item, tr)} · ${when(r.captured, tr)} · ${usd(r.total, tr)} · ${r.order.slice(-6)}`}
                  onClick={() => void run({ kind: "document", order: r.order })}
                >
                  {r.item.kind === "subscription"
                    ? tr
                      ? "Faturayı aç"
                      : "Open invoice"
                    : tr
                      ? "Makbuzu aç"
                      : "Open receipt"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.next && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run({ kind: "read", before: data.next ?? 1 })}
        >
          {tr ? "Önceki işlemler" : "Older payments"}
        </button>
      )}
    </section>
  );
}
type ConsentCommand = Extract<Command, { kind: "profile" | "backup" | "default" | "recharge" }>;
type Ask = (command: ConsentCommand, message: string) => void;
type Controls = Actions & { ask: Ask };
function Changes({ tr, data, command }: { tr: boolean; data: Billing; command: ConsentCommand }) {
  const label = (id: string | null) => (id ? method(id, tr, data.hosted) : tr ? "Yok" : "None");
  const profileLabel = (p: Billing["profile"]) =>
    p
      ? [
          p.recipient,
          p.kind === "business" ? (tr ? "İşletme" : "Business") : tr ? "Kişisel" : "Personal",
          country(p.country, tr),
        ].join(" · ")
      : tr
        ? "Yok"
        : "None";
  const comparison = (current: string, next: string) => (
    <dl>
      <div>
        <dt>{tr ? "Şimdi" : "Current"}</dt>
        <dd>{current}</dd>
      </div>
      <div>
        <dt>{tr ? "Onaydan sonra" : "After confirmation"}</dt>
        <dd>{next}</dd>
      </div>
    </dl>
  );
  switch (command.kind) {
    case "profile":
      return (
        <>
          {comparison(profileLabel(data.profile), profileLabel(command.profile))}
          <p>
            {tr
              ? "Yeni alıcı sonraki ödemeler için geçerlidir. Eski belgeler ve hesap yetkileri değişmez."
              : "This recipient applies to future purchases. Earlier documents and account access stay unchanged."}
          </p>
          {data.recharge && (
            <p>
              {tr
                ? "Profil değişince otomatik yükleme kapanır."
                : "Changing your profile turns off auto-recharge."}
            </p>
          )}
        </>
      );
    case "backup":
      return (
        <>
          {comparison(label(data.backup), label(command.method))}
          <p>
            {tr
              ? "Yedek yalnızca varsayılan yöntem yenilemede reddedilirse kullanılabilir. Bakiye yüklemede kullanılmaz."
              : "A backup is for renewals only after a verified default decline. It cannot fund a top-up."}
          </p>
        </>
      );
    case "default":
      return (
        <>
          {comparison(label(data.primary), label(command.method))}
          <p>
            {tr
              ? "Yeni varsayılan, yenilemeler ve izin verdiğiniz otomatik yüklemeler için geçerli olur. Yükleme izniniz değişmez."
              : "This becomes the default for renewals and authorized auto-recharges. Your recharge preference stays unchanged."}
          </p>
          {command.method === data.backup && (
            <p>
              {tr
                ? "Bu yöntem artık yedek olmayacak."
                : "This method will no longer be your backup."}
            </p>
          )}
        </>
      );
    case "recharge": {
      const r = command.rule;
      if (!r) return null;
      const gross = charge({ kind: "automatic", cents: r.cents }, data.taxBps).total;
      const left = Math.max(0, r.cap - data.committed - data.pending);
      const terms = (v: Billing["recharge"]) =>
        v
          ? tr
            ? `Eşik ${usd(v.threshold, tr)} · Yükleme ${usd(v.cents, tr)} · Aylık tavan ${usd(v.cap, tr)}`
            : `Threshold ${usd(v.threshold, tr)} · Top-up ${usd(v.cents, tr)} · Monthly cap ${usd(v.cap, tr)}`
          : tr
            ? "Kapalı"
            : "Off";
      return (
        <>
          <p>
            {profileLabel(data.profile)} · {label(data.primary)}
          </p>
          {comparison(terms(data.recharge), terms(r))}
          <p>
            {tr
              ? "Bakiye eşiğe veya altına düştüğünde varsayılan yöntemden vergi dahil alınacak tutar"
              : "When funds fall to or below the threshold, the default method will be charged including tax"}{" "}
            · <b>{usd(gross, tr)}</b>
          </p>
          <p>
            {tr ? "Bu ay tahsil edilen" : "Charged this month"} · {usd(data.committed, tr)}
            <br />
            {tr ? "Bekleyen" : "Pending"} · {usd(data.pending, tr)}
            <br />
            {tr ? "Yeni tavandan kalan" : "Available under the new cap"} · {usd(left, tr)} (
            {tr
              ? `en fazla ${Math.floor(left / gross)} yükleme`
              : `up to ${Math.floor(left / gross)} top-ups`}
            )
          </p>
          <small>
            {tr
              ? "Vergi değişirse yeniden izin gerekir. Kapatmak yeni yüklemeleri durdurur. Gönderilmiş işlem tamamlanabilir."
              : "Tax changes require fresh consent. Disabling stops new top-ups. Submitted payments may still complete."}
          </small>
        </>
      );
    }
  }
}
function Profile({ tr, busy, data, ask, restricted }: Controls) {
  const [error, set] = useState(false);
  return (
    <section className="panel stack" data-return-id="billing-profile">
      <h2 id="billing-profile" tabIndex={-1}>
        {tr ? "Fatura profili" : "Billing profile"}
      </h2>
      <p>
        {tr
          ? "Sadece örnek bilgi girin. İşletme adına fatura almak hesabınızı bireysel olarak bırakır."
          : "Use sample details only. Business invoicing keeps your account individual."}
      </p>
      <form
        className="checkout-form"
        onSubmit={(e) => {
          e.preventDefault();
          const result = profile.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
          set(!result.success);
          if (result.success)
            ask(
              { kind: "profile", profile: result.data },
              tr ? "Profil kaydedildi." : "Profile saved.",
            );
        }}
      >
        <label>
          {tr ? "Profil türü" : "Profile type"}
          <select name="kind" defaultValue={data.profile?.kind}>
            <option value="personal">{tr ? "Kişisel" : "Personal"}</option>
            <option value="business">{tr ? "İşletme" : "Business"}</option>
          </select>
        </label>
        <label>
          {tr ? "Ad veya şirket" : "Name or business"}
          <input
            name="recipient"
            aria-invalid={error}
            aria-describedby={error ? "recipient-error" : undefined}
            onChange={() => set(false)}
            autoComplete="off"
            required
            maxLength={80}
            defaultValue={data.profile?.recipient}
          />
        </label>
        <label>
          {tr ? "Fatura ülkesi" : "Billing country"}
          <select name="country" defaultValue={data.profile?.country}>
            <option value="US">{tr ? "ABD" : "United States"}</option>
            <option value="DE">{tr ? "Almanya" : "Germany"}</option>
            <option value="TR">Türkiye</option>
            <option value="GB">{tr ? "Birleşik Krallık" : "United Kingdom"}</option>
          </select>
        </label>
        <button type="submit" disabled={busy || restricted}>
          {tr ? "Profili kaydet" : "Save profile"}
        </button>
      </form>
      {error && (
        <p id="recipient-error" role="alert">
          {tr ? "Geçerli bir ad girin." : "Enter a valid name."}
        </p>
      )}
    </section>
  );
}
function Automatic({ tr, busy, data, run, ask, restricted }: Controls) {
  const [error, set] = useState<string[]>([]);
  const rule = data.recharge;
  const [amount, setAmount] = useState(rule?.cents ?? 0);
  const gross =
    amount >= 500 && amount <= 20000
      ? charge({ kind: "automatic", cents: amount }, data.taxBps).total
      : 0;
  const reasons = {
    allowed: data.armed
      ? tr
        ? "Açık"
        : "Enabled"
      : tr
        ? "Eşik üstü bakiye bekleniyor"
        : "Waiting for funds above the threshold",
    pending: tr ? "Ödeme bekliyor" : "Payment pending",
    method: tr ? "Yöntem gerekli" : "Method required",
    reapprove: tr
      ? "Yükleme başlatılamadı. İzni yenileyin."
      : "Top-up could not start. Review consent.",
    tax: tr ? "Vergi değişti. İzni yenileyin." : "Tax changed. Review consent.",
    cap: tr ? "Kalan tavan yetersiz" : "Insufficient headroom",
    retry: tr ? "Yenileme bekleniyor" : "Renewal pending",
    paused: tr ? "Duraklatıldı" : "Paused",
    disabled: tr ? "Kapalı" : "Off",
  };
  return (
    <section className="panel stack" data-return-id="billing-auto">
      <div className="row between">
        <h2 id="billing-auto" tabIndex={-1}>
          {tr ? "Otomatik yükleme" : "Auto-recharge"}
        </h2>
        <b>{reasons[data.reason]}</b>
      </div>
      <p>
        {tr
          ? "Bakiyeniz eşik değerine veya altına düştüğünde varsayılan yöntemle yükleme yapılır. Aylık limite vergi dahildir."
          : "When purchased funds fall to or below the threshold, charge the default method. Tax counts toward the monthly cap."}
      </p>
      <div className="row between">
        <span>
          {tr ? "Bu ay" : "This month"} · {usd(data.committed, tr)}
        </span>
        <span>
          {tr ? "Bekleyen" : "Pending"} · {usd(data.pending, tr)}
        </span>
        {data.remaining !== null && (
          <b>
            {tr ? "Kalan" : "Remaining"} · {usd(data.remaining, tr)}
          </b>
        )}
      </div>
      <small>
        {tr ? "Limit yenileme" : "Cap resets"} · {when(data.reset, tr)}
      </small>
      {!!gross && data.primary && (
        <p>
          {method(data.primary, tr)} ·{" "}
          {tr ? "Vergi dahil her yükleme" : "Each charge including tax"} · {usd(gross, tr)}
        </p>
      )}
      {(rule || (data.primary && data.profile)) && (
        <form
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const result = recharge.safeParse(
              Object.fromEntries(Array.from(fields, ([k, v]) => [k, cents(String(v), tr)])),
            );
            if (!result.success || result.data.cap < gross) {
              if (result.success) set(["cap"]);
              else set(result.error.issues.map((i) => String(i.path[0] ?? "cap")));
              return;
            }
            set([]);
            ask(
              { kind: "recharge", rule: result.data, taxBps: data.taxBps },
              tr ? "Yükleme izni kaydedildi." : "Recharge authorized.",
            );
          }}
        >
          {(
            [
              ["threshold", tr ? "Eşik" : "Threshold"],
              ["cents", tr ? "Yükleme" : "Amount"],
              ["cap", tr ? "Aylık yükleme tavanı" : "Monthly cap"],
            ] as const
          ).map(([k, title]) => (
            <label key={k}>
              {title} (USD)
              <input
                required
                name={k}
                aria-invalid={error.includes(k)}
                aria-describedby={error.includes(k) ? "auto-error" : undefined}
                onChange={(e) => {
                  if (k === "cents") setAmount(cents(e.target.value, tr));
                  set([]);
                }}
                inputMode="decimal"
                maxLength={8}
                defaultValue={
                  rule
                    ? (rule[k] / 100).toLocaleString(tr ? "tr-TR" : "en-US", { useGrouping: false })
                    : ""
                }
              />
            </label>
          ))}
          <button
            type="submit"
            disabled={busy || restricted || data.termPaused || !data.profileEligible}
          >
            {rule
              ? tr
                ? "İzni güncelle"
                : "Update consent"
              : tr
                ? "Otomatik yüklemeye izin ver"
                : "Authorize auto-recharge"}
          </button>
        </form>
      )}
      {error.length > 0 && (
        <p role="alert" id="auto-error">
          {tr
            ? "Ondalık ayırıcı virgüldür. 0–10.000 USD eşik, 5–200 USD yükleme ve vergi dahil tutarı karşılayan en fazla 10.000 USD limit girin."
            : "Use a decimal point. Enter a threshold of 0–10,000 USD, an amount of 5–200 USD and a cap covering the total with tax up to 10,000 USD."}
        </p>
      )}
      {rule && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(
              { kind: "recharge", rule: null },
              tr ? "Otomatik yükleme kapatıldı." : "Auto-recharge disabled.",
            )
          }
        >
          {tr ? "Otomatik yüklemeyi kapat" : "Disable auto-recharge"}
        </button>
      )}
    </section>
  );
}
export function BillingControls(props: Actions & { owner: string; plan: string }) {
  const { tr, data, busy, run, restricted } = props;
  const [pending, show] = useState<{ command: ConsentCommand; message: string }>();
  const ask: Ask = (command, message) => show({ command, message });
  const confirm = async () => {
    if (!pending || restricted || busy) return;
    await run(pending.command, pending.message);
    show(undefined);
  };
  const hosted = !!data.primary && data.hosted?.includes(data.primary);
  const done = tr ? "Ödeme yöntemleri güncellendi." : "Payment methods updated.";
  return (
    <>
      {data.renewal && (
        <section className="row between">
          <b>
            {data.retryUntil
              ? tr
                ? "Yenileme için son tarih"
                : "Retry until"
              : tr
                ? "Tahmini yenileme"
                : "Estimated renewal"}
          </b>
          {when(data.retryUntil ?? data.renewal, tr)}
        </section>
      )}
      <Profile {...props} ask={ask} />
      <section className="panel stack" data-return-id="billing-methods">
        <div className="row between">
          <h2 id="billing-methods" tabIndex={-1}>
            {tr ? "Ödeme yöntemleri" : "Payment methods"}
          </h2>
          <button
            type="button"
            disabled={busy || restricted || !data.canAddMethod}
            onClick={() => void run({ kind: "save" }, done)}
          >
            {tr ? "Deneme yöntemi ekle" : "Add test method"}
          </button>
        </div>
        <p>
          {tr
            ? "Varsayılan yöntem yenileme ve otomatik yükleme için kullanılır. Yedek yöntem yalnızca yenileme reddedilirse denenebilir."
            : "The default covers renewals and authorized auto-recharges. A backup may be used only after a declined renewal."}
        </p>
        <small>
          {tr
            ? "Bu denemede otomatik yenileme tahsilatı kapalıdır. Yedek yöntem bakiye yüklemez."
            : "Automatic renewal collection is off in this test. A backup cannot fund a top-up."}
        </small>
        {!data.canAddMethod && (
          <small>
            {tr ? "Eklenebilecek başka deneme yöntemi yok." : "No more test methods available."}
          </small>
        )}
        {!!data.hosted?.length && data.recharge && (
          <small>
            {tr
              ? "Ödeme sayfasını varsayılan yapmak için önce otomatik yüklemeyi kapatın."
              : "Disable auto-recharge before switching to hosted checkout."}
          </small>
        )}
        <ul>
          {data.methods.map((id) => {
            const primary = id === data.primary;
            return (
              <li className="row between" key={id}>
                <div>
                  {method(id, tr, data.hosted)}
                  <small>
                    {primary
                      ? tr
                        ? "Varsayılan"
                        : "Default"
                      : id === data.backup
                        ? tr
                          ? "Yenileme yedeği"
                          : "Renewal backup"
                        : ""}
                  </small>
                </div>
                <div className="row">
                  {!primary && (
                    <>
                      <button
                        type="button"
                        disabled={
                          busy || restricted || !!(data.hosted?.includes(id) && data.recharge)
                        }
                        aria-description={method(id, tr, data.hosted)}
                        onClick={() => ask({ kind: "default", method: id }, done)}
                      >
                        {tr ? "Varsayılan yap" : "Make default"}
                      </button>
                      {!data.hosted?.includes(id) && (
                        <button
                          type="button"
                          disabled={busy || (restricted && id !== data.backup)}
                          aria-description={method(id, tr, data.hosted)}
                          onClick={() =>
                            id === data.backup
                              ? void run({ kind: "backup", method: null }, done)
                              : ask({ kind: "backup", method: id }, done)
                          }
                        >
                          {id === data.backup
                            ? tr
                              ? "Yedek iznini kaldır"
                              : "Revoke backup"
                            : tr
                              ? "Yenileme yedeği yap"
                              : "Authorize renewal backup"}
                        </button>
                      )}
                    </>
                  )}
                  {(!primary ||
                    (data.methods.length === 1 &&
                      !data.renewal &&
                      !data.recharge &&
                      data.inFlight?.item.kind !== "subscription")) && (
                    <button
                      type="button"
                      disabled={busy || restricted}
                      aria-description={method(id, tr, data.hosted)}
                      onClick={() => void run({ kind: "remove", method: id }, done)}
                    >
                      {tr ? "Kaldır" : "Remove"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {hosted && !data.recharge ? (
        <p id="billing-auto" tabIndex={-1}>
          {tr
            ? "Otomatik yükleme için kayıtlı bir yöntem seçin."
            : "Select a saved method for auto-recharge."}
        </p>
      ) : (
        <Automatic {...props} ask={ask} />
      )}
      {pending && (
        <Sheet
          returnId={
            pending.command.kind === "recharge"
              ? "billing-auto"
              : pending.command.kind === "profile"
                ? "billing-profile"
                : "billing-methods"
          }
          title={tr ? "Değişikliği incele" : "Review changes"}
          tr={tr}
          busy={busy}
          close={() => show(undefined)}
        >
          <p>
            {props.owner} · {props.plan}
          </p>
          <Changes data={data} tr={tr} command={pending.command} />
          <small>
            {tr ? "Değişiklik kaydedildiğinde geçerli olur." : "Changes take effect when saved."}
          </small>
          {data.recharge &&
            data.armed &&
            (pending.command.kind === "default" ||
              (pending.command.kind === "recharge" &&
                pending.command.rule?.threshold === data.recharge.threshold)) && (
              <p>
                {tr
                  ? "Bakiyeniz eşiğe veya altına zaten düştüyse, kaydettikten hemen sonra varsayılan yöntemden şu tutar alınabilir"
                  : "If your balance has already reached or fallen below the threshold, your default method may be charged immediately after saving"}{" "}
                ·{" "}
                <b>
                  {usd(
                    charge(
                      {
                        kind: "automatic",
                        cents: (pending.command.kind === "recharge" && pending.command.rule
                          ? pending.command.rule
                          : data.recharge
                        ).cents,
                      },
                      data.taxBps,
                    ).total,
                    tr,
                  )}
                </b>
              </p>
            )}
          <button
            type="button"
            className="primary"
            disabled={busy || restricted}
            onClick={() => void confirm()}
          >
            {tr ? "Değişikliği onayla" : "Confirm changes"}
          </button>
        </Sheet>
      )}
    </>
  );
}
