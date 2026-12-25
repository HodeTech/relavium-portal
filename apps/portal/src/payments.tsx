import { type Billing, charge, profile, type Quote, recharge } from "@portal/contracts/checkout";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type Actions, cents, Price, usd } from "./checkout-ui.tsx";

function when(ms: number, tr: boolean) {
  return `${new Date(ms).toLocaleString(tr ? "tr-TR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  })} UTC`;
}
function name(item: Quote["item"], tr: boolean) {
  if (item.kind === "manual") return tr ? "Bakiye yükleme" : "Balance top-up";
  if (item.kind === "automatic") return tr ? "Otomatik yükleme" : "Auto-recharge";
  const period = item.months === 12 ? (tr ? "Yıllık" : "Annual") : tr ? "Aylık" : "Monthly";
  return `${item.plan} · ${period}`;
}
function method(id: string, tr: boolean, hosted?: string[]) {
  if (hosted?.includes(id)) return tr ? "Güvenli ödeme sayfası" : "Hosted checkout";
  return `${tr ? "Deneme" : "Test"} · ${id.slice(0, 6).toUpperCase()}`;
}
function recipient(q: Quote, tr: boolean) {
  const kind =
    q.profile.kind === "business" ? (tr ? "İşletme" : "Business") : tr ? "Kişisel" : "Personal";
  return [q.profile.recipient, kind, q.profile.country].join(" · ");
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
}: Dialog & Readonly<{ title: string; children: ReactNode; tr: boolean; busy: boolean }>) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      className="payment-sheet"
      ref={ref}
      aria-labelledby="payment-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="stack">
        <div className="row between">
          <h2 id="payment-heading">{title}</h2>
          <button type="button" onClick={close} disabled={busy}>
            {tr ? "Kapat" : "Close"}
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Review({
  quote: q,
  owner,
  planName,
  tr,
  busy,
  data,
  run,
  close,
}: Actions & Dialog & { quote: Quote; owner: string; planName: string }) {
  const [expired, set] = useState(() => Date.now() >= q.expires);
  useLayoutEffect(() => {
    const timer = setTimeout(() => set(true), Math.max(0, q.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [q.expires]);
  const plan = q.item.kind === "subscription";
  return (
    <Sheet tr={tr} title={tr ? "Ödemeyi incele" : "Review payment"} busy={busy} close={close}>
      <div>
        <h3>{name(q.item, tr)}</h3>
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
      {plan ? (
        <p>
          {tr
            ? "Ödeme doğrulanınca plan başlar. İptal edene kadar aynı fiyat ve dönemle yenilenir. Kullanım hakları aylıktır."
            : "Your plan starts after payment verification and renews at this price and cadence until cancelled. Allowances refresh monthly."}
        </p>
      ) : (
        <p>
          {tr
            ? "Tek seferlik yükleme. Harcama izinleriniz değişmez."
            : "One-time payment. Spending permissions stay unchanged."}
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
          disabled={busy}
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
    [tr ? "İşlem" : "Item", name(q.item, tr)],
    ...breakdown(q, tr),
  ] as const;
}
export function Document({
  doc,
  revision,
  tr,
  busy,
  run,
  close,
  data,
}: Actions & Dialog & { doc: Issued; revision: number }) {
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
    <Sheet close={close} title={title} busy={busy} tr={tr}>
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
    <section className="panel stack">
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
        <div>
          {data.history.map((r) => (
            <div className="checkout-row" key={r.order}>
              <div>
                <b>{name(r.item, tr)}</b>
                <small>{when(r.captured ?? r.created, tr)}</small>
              </div>
              <div>
                {usd(r.total, tr)}
                <small>{r.refunded ? (tr ? "İade edildi" : "Refunded") : states[r.status]}</small>
              </div>
              {r.captured && (
                <button
                  type="button"
                  disabled={busy}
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
            </div>
          ))}
        </div>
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
function Profile({ tr, busy, data, run }: Actions) {
  const [error, set] = useState(false);
  return (
    <section className="panel stack">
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
            void run(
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
        <button type="submit" disabled={busy}>
          {tr ? "Profili kaydet" : "Save profile"}
        </button>
      </form>
      {error && <p role="alert">{tr ? "Geçerli bir ad girin." : "Enter a valid name."}</p>}
    </section>
  );
}
function Automatic({ tr, busy, data, run }: Actions) {
  const [error, set] = useState(false);
  const rule = data.recharge;
  const [amount, setAmount] = useState(rule?.cents ?? 0);
  const gross =
    amount >= 500 && amount <= 20000
      ? charge({ kind: "automatic", cents: amount }, data.taxBps).total
      : 0;
  const reasons = {
    allowed: tr ? "Açık" : "Enabled",
    pending: tr ? "Ödeme bekliyor" : "Payment pending",
    method: tr ? "Yöntem gerekli" : "Method required",
    tax: tr ? "Vergi değişti. İzni yenileyin." : "Tax changed. Review consent.",
    cap: tr ? "Limit yetersiz" : "Cap reached",
    retry: tr ? "Yenileme bekleniyor" : "Renewal pending",
    paused: tr ? "Duraklatıldı" : "Paused",
    disabled: tr ? "Kapalı" : "Off",
  };
  return (
    <section className="panel stack">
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
        <p aria-live="polite">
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
              Object.fromEntries(Array.from(fields, ([k, v]) => [k, cents(String(v))])),
            );
            if (!result.success || result.data.cap < gross) {
              set(true);
              return;
            }
            set(false);
            void run(
              { kind: "recharge", rule: result.data, taxBps: data.taxBps },
              tr ? "Yükleme izni kaydedildi." : "Recharge authorized.",
            );
          }}
        >
          {(
            [
              ["threshold", tr ? "Eşik" : "Threshold"],
              ["cents", tr ? "Yükleme" : "Amount"],
              ["cap", tr ? "Aylık limit" : "Monthly cap"],
            ] as const
          ).map(([k, title]) => (
            <label key={k}>
              {title} (USD)
              <input
                required
                name={k}
                onChange={k === "cents" ? (e) => setAmount(cents(e.target.value)) : undefined}
                inputMode="decimal"
                maxLength={8}
                defaultValue={rule ? rule[k] / 100 : ""}
              />
            </label>
          ))}
          <button type="submit" disabled={busy}>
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
      {error && (
        <p role="alert">
          {tr
            ? "0–10.000 USD eşik, 5–200 USD yükleme ve vergi dahil tutarı karşılayan en fazla 10.000 USD limit girin."
            : "Use a threshold of 0–10,000 USD, an amount of 5–200 USD and a cap covering the total with tax up to 10,000 USD."}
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
export function BillingControls(props: Actions) {
  const { tr, data, busy, run } = props;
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
                ? "Sonraki yenileme"
                : "Next renewal"}
          </b>
          {when(data.retryUntil ?? data.renewal, tr)}
        </section>
      )}
      <Profile {...props} key={JSON.stringify(data.profile)} />
      <section className="panel stack">
        <div className="row between">
          <h2 id="billing-methods" tabIndex={-1}>
            {tr ? "Ödeme yöntemleri" : "Payment methods"}
          </h2>
          <button
            type="button"
            disabled={busy || data.methods.length >= 8}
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
        {!!data.hosted?.length && data.recharge && (
          <small>
            {tr
              ? "Ödeme sayfasını varsayılan yapmak için önce otomatik yüklemeyi kapatın."
              : "Disable auto-recharge before switching to hosted checkout."}
          </small>
        )}
        {data.methods.map((id) => {
          const primary = id === data.primary;
          return (
            <div className="row between" key={id}>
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
                      disabled={busy || !!(data.hosted?.includes(id) && data.recharge)}
                      onClick={() => void run({ kind: "default", method: id }, done)}
                    >
                      {tr ? "Varsayılan yap" : "Make default"}
                    </button>
                    {!data.hosted?.includes(id) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run({ kind: "backup", method: id === data.backup ? null : id }, done)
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
                    disabled={busy}
                    onClick={() => void run({ kind: "remove", method: id }, done)}
                  >
                    {tr ? "Kaldır" : "Remove"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
      {hosted && !data.recharge ? (
        <p>
          {tr
            ? "Otomatik yükleme için kayıtlı bir yöntem seçin."
            : "Select a saved method for auto-recharge."}
        </p>
      ) : (
        <Automatic {...props} key={JSON.stringify(data.recharge)} />
      )}
    </>
  );
}
