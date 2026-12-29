import { type Billing, charge, profile, type Quote, recharge } from "@portal/contracts/checkout";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import {
  type Actions,
  type Command,
  cents,
  country,
  localize,
  localizedAmount,
  Price,
  planTerms,
  refundStatus,
  usd,
} from "./checkout-ui.tsx";

export function when(ms: number, tr: boolean) {
  return new Date(ms).toLocaleString(tr ? "tr-TR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "long",
  });
}
export function itemName(item: Quote["item"], tr: boolean) {
  if (item.kind === "manual") return tr ? "Bakiye yükleme" : "Balance top-up";
  if (item.kind === "automatic") return tr ? "Otomatik yükleme" : "Auto-recharge";
  const period =
    item.months === 12 ? localize(tr, "Annual", "Yıllık") : localize(tr, "Monthly", "Aylık");
  return `${item.plan} · ${period}`;
}
export function retryDates(end: number, deadline: number, tr: boolean) {
  return `${localize(tr, "Paid term ended", "Ücretli dönem sona erdi")} · ${when(end, tr)}. ${localize(tr, "Retry until", "Yenileme için son tarih")} · ${when(deadline, tr)}`;
}

// A service interval can exist without a renewal instruction (e.g. hosted checkout).
export function renewalInfo(
  data: Billing,
  tr: boolean,
  unverified = false,
  verificationHold = false,
) {
  const sub = data.subscription;
  const end = sub?.end ?? data.renewal;
  const accessEnd = end ? `${localize(tr, "Access ends", "Erişim sonu")} · ${when(end, tr)}` : "";
  function status(text: string) {
    return { text, charge: undefined };
  }
  if (unverified)
    return status(localize(tr, "Renewal status unverified", "Yenileme durumu doğrulanamadı"));
  if (data.termPaused)
    return status(
      localize(tr, "Paid term paused for review", "Ücretli dönem inceleme için duraklatıldı"),
    );
  if (sub?.cancelled)
    return status(`${localize(tr, "Renewal cancelled", "Yenileme iptal edildi")}. ${accessEnd}`);
  if (!sub || data.lifecycle === false)
    return status(
      end
        ? `${accessEnd}. ${localize(tr, "Automatic renewal is off.", "Otomatik yenileme kapalı.")}`
        : localize(tr, "No scheduled renewal", "Planlanmış yenileme yok"),
    );
  const dates = data.retryUntil ? retryDates(sub.end, data.retryUntil, tr) : accessEnd;
  // The order summary does not distinguish a renewal from an upgrade.
  // A submitted subscription payment can outlive its retry window.
  if (data.inFlight?.item.kind === "subscription") {
    const pending = localize(
      tr,
      "Subscription payment unresolved. Check payment status.",
      "Abonelik ödemesi sonuçlanmadı. Ödeme durumunu kontrol edin.",
    );
    return status(data.retryUntil ? `${pending} ${dates}` : pending);
  }
  if (data.pendingCase?.state === "filed" && data.pendingCase.item.kind === "subscription")
    return status(
      `${localize(tr, "Renewal on hold during refund review", "İade incelemesi sırasında yenileme beklemede")}. ${dates}`,
    );
  if (verificationHold)
    return status(
      `${localize(tr, "Renewal on hold until account verification", "Hesap doğrulanana kadar yenileme beklemede")}. ${dates}`,
    );
  if (!sub.active || !data.primary || !data.profileEligible || data.dispute || !data.renewal)
    return status(
      `${localize(tr, "Renewal on hold", "Yenileme beklemede")}${sub.next ? ` · ${itemName(sub.next, tr)}` : ""}. ${dates}`,
    );
  const item = sub.next ?? sub.item;
  return {
    text: data.retryUntil
      ? dates
      : `${localize(tr, "Next renewal", "Sonraki yenileme")} · ${when(sub.end, tr)}`,
    charge: { item, total: charge(item, data.taxBps, undefined, data.catalog[item.plan]).total },
  };
}
export function renewalText(
  data: Billing,
  tr: boolean,
  unverified = false,
  verificationHold = false,
) {
  const info = renewalInfo(data, tr, unverified, verificationHold);
  return info.charge
    ? `${info.text} · ${itemName(info.charge.item, tr)} · ${usd(info.charge.total, tr)}`
    : info.text;
}
function method(id: string, tr: boolean, hosted?: string[]) {
  if (hosted?.includes(id))
    return `${tr ? "Güvenli ödeme sayfası" : "Hosted checkout"} · ${id.slice(-6).toUpperCase()}`;
  return `${tr ? "Deneme" : "Test"} · ${id.slice(-6).toUpperCase()}`;
}
function profileLabel(p: Billing["profile"], tr: boolean) {
  if (!p) return tr ? "Yok" : "None";
  const kind =
    p.kind === "business"
      ? localize(tr, "Business", "İşletme")
      : localize(tr, "Personal", "Kişisel");
  return [p.recipient, kind, country(p.country, tr)].join(" · ");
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
function discountRows(q: Quote, tr: boolean) {
  const discount = q.benefits?.find((x) => x.kind === "discount");
  if (!discount) return [];
  return [
    [
      tr ? "Liste fiyatı" : "List price",
      usd(charge(q.item, 0, undefined, q.release).principal, tr),
    ],
    [tr ? "İlk ay indirimi" : "First-month discount", usd(-discount.cents, tr)],
  ] as const;
}
export function PreviewNotice({ tr }: Readonly<{ tr: boolean }>) {
  return (
    <small>
      {localize(
        tr,
        "Checking a code does not reserve an offer. We check availability again when you confirm.",
        "Kodu kontrol etmek kampanyayı sizin için ayırmaz. Onay verdiğinizde kampanyanın hâlâ geçerli olup olmadığını tekrar kontrol ederiz.",
      )}
    </small>
  );
}
function grantRows(q: Quote, tr: boolean) {
  const grant = q.benefits?.find((x) => x.kind === "grant");
  if (!grant) return [];
  const unit = grant.days === 1 ? "day" : "days";
  const validity = tr
    ? `Ödemeden düşülmez. Eklendiği andan itibaren ${grant.days} gün geçerlidir. Süre sonunda kullanılmayan kısım silinir.`
    : `Does not reduce the payment. Valid for ${grant.days} ${unit} from issue. Unused credit expires at the end of this period.`;
  return [
    [
      tr ? "Ödeme sonrası kullanım kredisi" : "Usage credit after payment",
      `${usd(grant.cents, tr)} · ${validity}`,
    ],
  ] as const;
}
type Dialog = Readonly<{ close: () => void }>;
export function Sheet({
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
    return () => {
      dialog?.close();
      if (returnId)
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) document.getElementById(returnId)?.focus();
        });
    };
  }, [returnId]);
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
      <div className="payment-layout">
        <div className="row between payment-heading">
          <h2 id={id}>{title}</h2>
          <button type="button" onClick={close} disabled={busy}>
            {tr ? "Kapat" : "Close"}
          </button>
        </div>
        <output>{busy && (tr ? "İşlem kontrol ediliyor…" : "Checking the result…")}</output>
        <div aria-busy={busy} className="stack payment-body">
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
  unverified,
  feedback,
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
  const [expired, setExpired] = useState(() => elapsed() >= lifetime);
  useLayoutEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, lifetime - elapsed()));
    return () => clearTimeout(timer);
  }, [elapsed, lifetime]);

  return (
    <Sheet
      tr={tr}
      title={localize(tr, "Review payment", "Ödemeyi incele")}
      busy={busy}
      close={close}
    >
      <div>
        <h3>{itemName(q.item, tr)}</h3>
        <p>
          {owner} · {planName}
        </p>
        <p>{profileLabel(q.profile, tr)}</p>
        <small>{method(q.method, tr, data.hosted)}</small>
      </div>
      <div>
        <Credit q={q} tr={tr} data={data} />
        {[...discountRows(q, tr), ...breakdown(q, tr).slice(0, 2)].map(([k, v]) => (
          <div className="row between" key={k}>
            <span>{k}</span>
            {v}
          </div>
        ))}
        <div className="row between sum">
          <b>{localize(tr, "Due today", "Bugün ödenecek")}</b>
          <Price tr={tr} data={data} value={q.total} />
        </div>
      </div>
      <p>
        {localize(tr, "Today’s USD total includes tax.", "Bugünkü USD toplamına vergi dahildir.")}
      </p>
      {grantRows(q, tr).map(([label, value]) => (
        <div key={label}>
          <b>{label}</b>
          <p>{value}</p>
        </div>
      ))}
      {q.benefits && <PreviewNotice tr={tr} />}
      {q.item.kind === "subscription" ? (
        <>
          <small className="plan-terms">{planTerms(q.item.plan, tr, q.release?.terms)}</small>
          <p>
            {q.item.months === 12
              ? localize(
                  tr,
                  "Pay the annual price upfront. Allowances refresh each month for 12 months.",
                  "Yıllık tutar peşin ödenir. Haklar 12 ay boyunca her ay yenilenir.",
                )
              : localize(tr, "Allowances refresh monthly.", "Kullanım hakkı aylıktır.")}
          </p>
          <p>
            {!q.cycle
              ? localize(
                  tr,
                  "The plan starts on payment verification. Estimated access end if activated now",
                  "Ödeme doğrulanınca plan başlar. Bugün başlarsa tahmini erişim sonu",
                )
              : q.cycle.kind === "change"
                ? localize(
                    tr,
                    "After verification, the term starts from the payment date. Estimated renewal if paid now",
                    "Doğrulama sonrası dönem ödeme tarihinden başlar. Şimdi ödenirse tahmini yenileme",
                  )
                : localize(
                    tr,
                    "The plan starts on payment verification. Estimated renewal if activated now",
                    "Ödeme doğrulanınca plan başlar. Bugün başlarsa tahmini yenileme",
                  )}{" "}
            · {when(renewalTime(q, q.item.months), tr)}
            {q.cycle && (
              <>
                {" "}
                · {usd(charge(q.item, q.taxBps, undefined, q.release).total, tr)}{" "}
                {q.item.months === 12
                  ? localize(tr, "annually", "yıllık")
                  : localize(tr, "monthly", "aylık")}
              </>
            )}
          </p>
          <small>
            {!q.cycle
              ? localize(
                  tr,
                  "Automatic renewals are off for this test merchant.",
                  "Bu test satıcısında otomatik yenileme kapalıdır.",
                )
              : localize(
                  tr,
                  "Cancellation takes effect at term end. The first purchase and renewals may qualify for a partial refund within 7 days. Test renewals use your default payment method.",
                  "İptal dönem sonunda geçerli olur. İlk ödeme ve yenilemelerden sonra 7 gün içinde kısmi iade istenebilir. Deneme yenilemelerinde varsayılan ödeme yönteminiz kullanılır.",
                )}
          </small>
        </>
      ) : (
        <p>
          {localize(
            tr,
            "One-time top-up. Funds exclude tax, never expire and cannot be transferred. Spending permissions stay unchanged. Unused top-ups may qualify for a refund within 7 days.",
            "Tek seferlik yükleme. Vergi bakiyeye eklenmez. Bakiye bu hesapta süresiz kalır ve devredilemez. Harcama izinleriniz değişmez. Kullanılmamış yüklemeler için ilk 7 günde iade istenebilir.",
          )}{" "}
          {data.lifecycle
            ? localize(
                tr,
                "Use payment history to request a refund.",
                "Ödeme geçmişinden iade isteyebilirsiniz.",
              )
            : localize(
                tr,
                "Refund requests are unavailable in this test.",
                "Bu denemede iade başvurusu kapalıdır.",
              )}
        </p>
      )}
      <small>
        {localize(
          tr,
          "Test checkout · No real charge",
          "Deneme ödemesi · Gerçek tahsilat yapılmaz",
        )}{" "}
        · {localize(tr, "Quote expires", "Teklif sonu")} · {when(q.expires, tr)}
      </small>
      {unverified && (
        <p role="alert">
          {localize(
            tr,
            "Payment details unverified. Close this review and refresh before confirming.",
            "Ödeme bilgileri doğrulanamadı. Onaylamadan önce bu incelemeyi kapatıp bilgileri yenileyin.",
          )}
        </p>
      )}
      {restricted && feedback && <p role="alert">{feedback}</p>}
      {expired ? (
        <p role="alert">
          {localize(
            tr,
            "Quote expired. Close and review again.",
            "Teklifin süresi doldu. Kapatıp tekrar inceleyin.",
          )}
        </p>
      ) : (
        <div className="payment-decision">
          <strong id="payment-selection">
            {itemName(q.item, tr)} ·{" "}
            {localize(tr, "Pay now including tax", "Şimdi ödenecek, vergi dahil")}
          </strong>
          <button
            type="button"
            className="primary"
            aria-describedby="payment-selection"
            disabled={busy || restricted}
            onClick={() => {
              if (elapsed() >= lifetime) setExpired(true);
              else void run({ kind: "confirm", order: q.id, consent: "pay-usd" });
            }}
          >
            {localize(tr, "Confirm test payment", "Deneme ödemesini onayla")} · {usd(q.total, tr)}
          </button>
        </div>
      )}
    </Sheet>
  );
}
type Issued = NonNullable<Billing["document"]>;
function rows({ quote: q, captured }: Issued, tr: boolean) {
  return [
    [tr ? "Belge" : "Document", q.id],
    [tr ? "Ödeme tarihi" : "Paid", when(captured, tr)],
    [tr ? "Alıcı" : "Recipient", profileLabel(q.profile, tr)],
    [tr ? "İşlem" : "Item", itemName(q.item, tr)],
    ...(q.cycle?.kind === "change"
      ? [
          [
            tr ? "Liste fiyatı" : "List price",
            usd(charge(q.item, 0, undefined, q.release).principal, tr),
          ],
          [tr ? "Aktarılan değer" : "Transfer credit", usd(-q.cycle.credit, tr)],
        ]
      : []),
    ...discountRows(q, tr),
    ...breakdown(q, tr),
    ...grantRows(q, tr),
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
      ? localize(tr, "Test invoice", "Deneme faturası")
      : localize(tr, "Test receipt", "Deneme makbuzu");
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  const ref = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => ref.current?.abort(), []);
  async function download() {
    if (doc.issuerPdf === "available") {
      setDownloading(true);
      setFailed(false);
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
        setFailed(true);
      } finally {
        setDownloading(false);
      }
      return;
    }
    const current = (await run({ kind: "document", order: doc.quote.id }))?.document;
    if (current?.quote.id !== doc.quote.id) {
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
        <output>
          {tr
            ? "Belge inceleme süresince indirilemez."
            : "Document download is on hold during review."}
        </output>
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
function HistoryRows({
  tr,
  data,
  busy,
  run,
  restricted,
}: Pick<Actions, "tr" | "data" | "busy" | "run" | "restricted">) {
  const [kind, setKind] = useState("all");
  const rows = kind === "all" ? data.history : data.history.filter((row) => row.item.kind === kind);
  const states = {
    pending: tr ? "Bekliyor" : "Pending",
    paid: tr ? "Ödendi" : "Paid",
    declined: tr ? "Reddedildi" : "Declined",
    review: tr ? "İncelemede" : "Under review",
    cancelled: tr ? "İptal" : "Cancelled",
  };
  return (
    <>
      {data.history.length > 1 && (
        <div className="row between payment-filter">
          <label>
            {tr ? "Bu sayfada göster" : "Show on this page"}
            <select
              id="billing-history-filter"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="all">{tr ? "Tüm işlemler" : "All payments"}</option>
              <option value="subscription">{tr ? "Abonelikler" : "Subscriptions"}</option>
              <option value="manual">{tr ? "Manuel yüklemeler" : "Manual top-ups"}</option>
              <option value="automatic">{tr ? "Otomatik yüklemeler" : "Automatic top-ups"}</option>
            </select>
          </label>
          <output htmlFor="billing-history-filter">
            {tr ? "Gösterilen" : "Showing"} · {rows.length} / {data.history.length}
          </output>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="history-empty">
          <strong>
            {tr ? "Bu sayfada eşleşen işlem yok." : "No matching payments on this page."}
          </strong>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setKind("all");
              document.getElementById("billing-history-filter")?.focus();
            }}
          >
            {tr ? "Tüm işlemleri göster" : "Show all payments"}
          </button>
        </div>
      ) : (
        <ul>
          {rows.map((r) => (
            <li className="checkout-row" key={r.order}>
              <div className="payment-kind">
                <span className="tile">
                  <Icon
                    name={
                      r.item.kind === "subscription"
                        ? "plans"
                        : r.item.kind === "automatic"
                          ? "refresh"
                          : "wallet"
                    }
                  />
                </span>
                <div>
                  <b>{itemName(r.item, tr)}</b>
                  {(r.claim || (r.captured && r.status !== "review")) && (
                    <span hidden id={`receipt-info-${r.order}`}>
                      {`${itemName(r.item, tr)} · ${when(r.captured ?? r.created, tr)} · ${usd(r.total, tr)} · ${tr ? "Sipariş" : "Order"} ${r.order.slice(-6)}`}
                    </span>
                  )}
                  <small>
                    {!r.captured && localize(tr, "Created · ", "Oluşturuldu · ")}
                    <time dateTime={new Date(r.captured ?? r.created).toISOString()}>
                      {when(r.captured ?? r.created, tr)}
                    </time>
                  </small>
                  <small className="payment-reference">
                    {tr ? "Sipariş" : "Order"} · {r.order.slice(-6)}
                  </small>
                </div>
              </div>
              <div className="payment-state">
                <strong>{usd(r.total, tr)}</strong>
                <small className="payment-result" data-state={r.status}>
                  {states[r.status]}
                  {r.claim &&
                    r.claim.state !== "available" &&
                    !r.refunded &&
                    ` · ${refundStatus(r.claim.state, tr)}`}
                  {r.refunded && (
                    <span>
                      {" "}
                      ·{" "}
                      {r.claim && r.claim.amount < r.total
                        ? localize(tr, "Partial refund", "Kısmi iade")
                        : localize(tr, "Refunded", "İade edildi")}{" "}
                      {usd(r.claim?.amount ?? r.total, tr)}
                    </span>
                  )}
                </small>
              </div>
              <div className="order-actions">
                {r.captured && r.status !== "review" && (
                  <button
                    type="button"
                    disabled={busy}
                    id={`receipt-${r.order}`}
                    aria-describedby={`receipt-info-${r.order}`}
                    onClick={() => void run({ kind: "document", order: r.order })}
                  >
                    <Icon name="receipt" size={16} />
                    {r.item.kind === "subscription"
                      ? localize(tr, "Open invoice", "Faturayı aç")
                      : localize(tr, "Open receipt", "Makbuzu aç")}
                  </button>
                )}
                {r.claim && (
                  <button
                    type="button"
                    id={`return-${r.order}`}
                    aria-describedby={`receipt-info-${r.order}`}
                    disabled={busy || restricted}
                    onClick={() => void run({ kind: "return", order: r.order })}
                  >
                    {r.claim.state === "available"
                      ? localize(tr, "Review refund", "İadeyi incele")
                      : localize(tr, "Refund details", "İade ayrıntıları")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function History({ tr, data, busy, run, restricted }: Actions) {
  return (
    <section className="panel stack surface-card billing-history" data-return-id="billing-history">
      <div className="row between">
        <h2 className="section-heading" id="billing-history" tabIndex={-1}>
          <Icon name="receipt" />
          {tr ? "Ödeme geçmişi" : "Payment history"}
        </h2>
        <button type="button" disabled={busy} onClick={() => void run({ kind: "read" })}>
          <Icon name="refresh" size={16} />
          {tr ? "En yeni işlemler" : "Latest payments"}
        </button>
      </div>
      {data.history.length === 0 ? (
        <div className="history-empty">
          <span className="tile">
            <Icon name="receipt" size={20} />
          </span>
          <strong>{tr ? "Henüz ödeme yok." : "No payments yet."}</strong>
          <small>
            {tr
              ? "Ödeme sonrasında faturalarınızı ve makbuzlarınızı burada bulabilirsiniz."
              : "After a payment, look here for your invoices and receipts."}
          </small>
        </div>
      ) : (
        <HistoryRows
          key={data.history.map((r) => r.order).join("/")}
          data={data}
          tr={tr}
          busy={busy}
          run={run}
          restricted={restricted}
        />
      )}
      {data.next && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run({ kind: "read", before: data.next ?? 1 })}
        >
          {tr ? "Önceki işlemler" : "Older payments"}
          <Icon name="down" size={16} />
        </button>
      )}
    </section>
  );
}
type ConsentCommand = Extract<Command, { kind: "profile" | "backup" | "default" | "recharge" }>;
const consentTarget: Record<ConsentCommand["kind"], string> = {
  profile: "billing-profile",
  recharge: "billing-auto",
  default: "billing-methods",
  backup: "billing-methods",
};
type Ask = (command: ConsentCommand, message: string) => void;
type Controls = Actions & { ask: Ask };
function Changes({
  tr,
  data,
  command,
}: Readonly<{ tr: boolean; data: Billing; command: ConsentCommand }>) {
  const label = (id: string | null) =>
    id ? method(id, tr, data.hosted) : localize(tr, "None", "Yok");
  const comparison = (current: string, next: string) => (
    <dl>
      <div>
        <dt>{localize(tr, "Current", "Şimdi")}</dt>
        <dd>{current}</dd>
      </div>
      <div>
        <dt>{localize(tr, "After confirmation", "Onaydan sonra")}</dt>
        <dd>{next}</dd>
      </div>
    </dl>
  );
  switch (command.kind) {
    case "profile":
      return (
        <>
          {comparison(profileLabel(data.profile, tr), profileLabel(command.profile, tr))}
          <p>
            {localize(
              tr,
              "This recipient applies to future purchases. Earlier documents and account access stay unchanged.",
              "Yeni alıcı sonraki ödemeler için geçerlidir. Eski belgeler ve hesap yetkileri değişmez.",
            )}
          </p>
          {data.subscription && (
            <p>
              {tr
                ? "Profil değişikliğinden sonra yenilemeyi Planlar sayfasında tekrar onaylayın."
                : "After changing your profile, confirm renewal again in Plans."}
            </p>
          )}
          {data.recharge && (
            <p>
              {localize(
                tr,
                "Changing your profile turns off auto-recharge.",
                "Profil değişince otomatik yükleme kapanır.",
              )}
            </p>
          )}
        </>
      );
    case "backup":
      return (
        <>
          {comparison(label(data.backup), label(command.method))}
          <p>
            {localize(
              tr,
              "A backup is for renewals only after a verified default decline. It cannot fund a top-up.",
              "Yedek yalnızca varsayılan yöntem yenilemede reddedilirse kullanılabilir. Bakiye yüklemede kullanılmaz.",
            )}
          </p>
        </>
      );
    case "default":
      return (
        <>
          {comparison(label(data.primary), label(command.method))}
          <p>
            {localize(
              tr,
              "This becomes the default for renewals and authorized auto-recharges. Your recharge preference stays unchanged.",
              "Yeni varsayılan, yenilemeler ve izin verdiğiniz otomatik yüklemeler için geçerli olur. Yükleme izniniz değişmez.",
            )}
          </p>
          {command.method === data.backup && (
            <p>
              {localize(
                tr,
                "This method will no longer be your backup.",
                "Bu yöntem artık yedek olmayacak.",
              )}
            </p>
          )}
        </>
      );
    case "recharge": {
      const r = command.rule;
      if (!r) return null;
      const gross = charge({ kind: "automatic", cents: r.cents }, data.taxBps).total;
      const left = Math.max(0, r.cap - data.committed - data.pending);
      const count = Math.floor(left / gross);
      const unit = count === 1 ? "top-up" : "top-ups";
      const terms = (v: Billing["recharge"]) => {
        if (!v) return localize(tr, "Off", "Kapalı");
        return tr
          ? `Eşik ${usd(v.threshold, tr)} · Yükleme ${usd(v.cents, tr)} · Aylık tavan ${usd(v.cap, tr)}`
          : `Threshold ${usd(v.threshold, tr)} · Top-up ${usd(v.cents, tr)} · Monthly cap ${usd(v.cap, tr)}`;
      };
      return (
        <>
          <p>
            {profileLabel(data.profile, tr)} · {label(data.primary)}
          </p>
          {comparison(terms(data.recharge), terms(r))}
          <p>
            {localize(
              tr,
              "When funds fall to or below the threshold, the default method will be charged including tax",
              "Bakiye eşiğe veya altına düştüğünde varsayılan yöntemden vergi dahil alınacak tutar",
            )}{" "}
            · <b>{usd(gross, tr)}</b>
          </p>
          <p>
            {localize(tr, "Charged this month", "Bu ay tahsil edilen")} · {usd(data.committed, tr)}
            <br />
            {localize(tr, "Pending", "Bekleyen")} · {usd(data.pending, tr)}
            <br />
            {localize(tr, "Available under the new cap", "Yeni tavandan kalan")} · {usd(left, tr)} (
            {tr ? `en fazla ${count} yükleme` : `up to ${count} ${unit}`})
          </p>
          <small>
            {localize(
              tr,
              "Tax changes require fresh consent. Disabling stops new top-ups. Submitted payments may still complete.",
              "Vergi değişirse yeniden izin gerekir. Kapatmak yeni yüklemeleri durdurur. Gönderilmiş işlem tamamlanabilir.",
            )}
          </small>
        </>
      );
    }
  }
}
function Profile({ tr, busy, data, ask, restricted }: Controls) {
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(false);
  return (
    <section className="panel stack surface-card billing-profile" data-return-id="billing-profile">
      <h2 className="section-heading" id="billing-profile" tabIndex={-1}>
        <Icon name="account" />
        {tr ? "Fatura profili" : "Billing profile"}
      </h2>
      <p>
        {tr
          ? "Yalnızca örnek bilgiler girin. İşletme adına fatura alsanız da hesabınız bireysel kalır."
          : "Use sample details only. Business invoicing keeps your account individual."}
      </p>
      <form
        className="checkout-form profile-fields"
        data-unsaved={dirty}
        onChange={(e) => {
          const form = new FormData(e.currentTarget);
          setDirty(
            form.get("kind") !== (data.profile?.kind ?? "personal") ||
              form.get("recipient") !== (data.profile?.recipient ?? "") ||
              form.get("country") !== (data.profile?.country ?? "US"),
          );
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || restricted) return;
          const result = profile.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
          setError(!result.success);
          if (!result.success) {
            e.currentTarget.querySelector<HTMLInputElement>('input[name="recipient"]')?.focus();
            return;
          }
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
            onChange={() => setError(false)}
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
          <Icon name="check" size={16} />
          {tr ? "Profili kaydet" : "Save profile"}
        </button>
      </form>
      {error && (
        <p id="recipient-error" role="alert">
          {tr
            ? "Ad veya şirket adını girin. Harf, rakam, boşluk ve şu işaretleri kullanabilirsiniz . , ' & ( ) -"
            : "Enter a name or business using letters, numbers, spaces or these symbols . , ' & ( ) -"}
        </p>
      )}
    </section>
  );
}
export function rechargeStatus(data: Billing, tr: boolean) {
  const reasons = {
    allowed: data.armed
      ? localize(tr, "Enabled", "Açık")
      : localize(tr, "Waiting for funds above the threshold", "Eşik üstü bakiye bekleniyor"),
    pending: localize(tr, "Payment pending", "Ödeme bekliyor"),
    method: localize(tr, "Method required", "Yöntem gerekli"),
    reapprove: localize(
      tr,
      "Top-up could not start. Review consent.",
      "Yükleme başlatılamadı. İzni yenileyin.",
    ),
    tax: localize(tr, "Tax changed. Review consent.", "Vergi değişti. İzni yenileyin."),
    cap: localize(tr, "Insufficient headroom", "Kalan tavan yetersiz"),
    retry: localize(tr, "Renewal pending", "Yenileme bekleniyor"),
    paused: localize(tr, "Paused", "Duraklatıldı"),
    disabled: localize(tr, "Off", "Kapalı"),
  };
  return reasons[data.reason];
}
function Automatic({ tr, busy, data, run, ask, restricted, unverified }: Controls) {
  const [error, setError] = useState<string[]>([]);
  const rule = data.recharge;
  const locale = tr ? "tr-TR" : "en-US";
  type Field = "threshold" | "cents" | "cap";
  const [drafts, setDrafts] = useState<Partial<Record<Field, { text: string; tr: boolean }>>>({});
  function valueFor(k: Field) {
    const draft = drafts[k];
    if (!draft) return rule ? (rule[k] / 100).toLocaleString(locale, { useGrouping: false }) : "";
    return localizedAmount(draft, tr);
  }
  const amount = cents(valueFor("cents"), tr);
  const gross =
    amount >= 500 && amount <= 20000
      ? charge({ kind: "automatic", cents: amount }, data.taxBps).total
      : 0;
  const fields = [
    ["threshold", localize(tr, "Threshold", "Eşik")],
    ["cents", localize(tr, "Amount", "Yükleme")],
    ["cap", localize(tr, "Monthly cap", "Aylık yükleme tavanı")],
  ] as const;
  function parse(form: HTMLFormElement) {
    const values = new FormData(form);
    const input = Object.fromEntries(
      fields.map(([key]) => [key, cents(String(values.get(key) ?? ""), tr)]),
    );
    const result = recharge.safeParse(input);
    const invalid = result.success
      ? []
      : result.error.issues.map((i) => String(i.path[0] ?? "cap"));
    const value = input.cents ?? -1;
    if (
      value >= 500 &&
      value <= 20000 &&
      (input.cap ?? -1) < charge({ kind: "automatic", cents: value }, data.taxBps).total
    )
      invalid.push("cap");
    return { result, invalid };
  }
  const guidance = {
    threshold: localize(
      tr,
      "Enter 0–10000 USD without grouping.",
      "0–10000 USD girin. Binlik ayırıcı kullanmayın.",
    ),
    cents: localize(tr, "Enter 5–200 USD, for example 5.25.", "5–200 USD girin, örneğin 5,25."),
    cap: gross
      ? tr
        ? `Vergi dahil en az ${usd(gross, tr)}, en fazla 10000 USD girin.`
        : `Enter at least ${usd(gross, tr)} including tax, up to 10000 USD.`
      : localize(
          tr,
          "Cover one charge including tax, up to 10000 USD.",
          "Vergi dahil bir yüklemeyi karşılayan, en fazla 10000 USD girin.",
        ),
  };
  return (
    <section className="panel stack surface-card billing-automatic" data-return-id="billing-auto">
      <div className="row between">
        <h2 className="section-heading" id="billing-auto" tabIndex={-1}>
          <Icon name="refresh" />
          {localize(tr, "Auto-recharge", "Otomatik yükleme")}
        </h2>
        <b
          className="recharge-status"
          data-active={!unverified && data.armed && data.reason === "allowed"}
        >
          {unverified
            ? localize(
                tr,
                "Auto-recharge unverified. Last known amounts",
                "Otomatik yükleme doğrulanamadı. Son bilinen tutarlar",
              )
            : rechargeStatus(data, tr)}
        </b>
      </div>
      <p>
        {localize(
          tr,
          "When purchased funds fall to or below the threshold, charge the default method. Tax counts toward the monthly cap.",
          "Satın aldığınız bakiye eşiğe veya altına düştüğünde varsayılan ödeme yöntemiyle yükleme yapılır. Aylık limite vergi dahildir.",
        )}
      </p>
      {(rule || data.committed > 0 || data.pending > 0) && (
        <div className="auto-usage">
          <dl className="recharge-summary">
            <div>
              <dt>{localize(tr, "This month", "Bu ay")}</dt>
              <dd>{usd(data.committed, tr)}</dd>
            </div>
            <div>
              <dt>{localize(tr, "Pending", "Bekleyen")}</dt>
              <dd>{usd(data.pending, tr)}</dd>
            </div>
            {data.remaining !== null && (
              <div>
                <dt>{localize(tr, "Remaining", "Kalan")}</dt>
                <dd>{usd(data.remaining, tr)}</dd>
              </div>
            )}
          </dl>
          {rule && data.remaining !== null && !unverified && (
            <div className="auto-limit" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (100 * data.committed) / rule.cap)}%` }} />
              <span style={{ width: `${Math.min(100, (100 * data.pending) / rule.cap)}%` }} />
            </div>
          )}
          <div className="row between">
            {rule && (
              <small>
                {localize(tr, "Monthly cap", "Aylık yükleme tavanı")} · {usd(rule.cap, tr)}
              </small>
            )}
            <small>
              {localize(tr, "Cap resets", "Limit yenileme")} · {when(data.reset, tr)}
            </small>
          </div>
        </div>
      )}
      {!unverified && !rule && (!data.primary || !data.profile) && (
        <small className="auto-requirements">
          <Icon name="lock" size={16} />
          {localize(
            tr,
            "Auto-recharge requires a billing profile and a default payment method.",
            "Otomatik yükleme için fatura profili ve varsayılan ödeme yöntemi gerekir.",
          )}
        </small>
      )}
      {!unverified && !!gross && data.primary && (
        <p>
          {method(data.primary, tr)} ·{" "}
          {localize(tr, "Each charge including tax", "Vergi dahil her yükleme")} · {usd(gross, tr)}
        </p>
      )}
      {(rule || (data.primary && data.profile)) && (
        <form
          noValidate
          className="checkout-form recharge-fields"
          data-unsaved={fields.some(([key]) =>
            rule ? cents(valueFor(key), tr) !== rule[key] : valueFor(key) !== "",
          )}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || restricted || data.termPaused || !data.profileEligible) return;
            const { result, invalid } = parse(e.currentTarget);
            setError(invalid);
            if (!result.success || invalid.length) {
              const first = fields.find(([key]) => invalid.includes(key));
              if (first)
                e.currentTarget
                  .querySelector<HTMLInputElement>(`input[name="${first[0]}"]`)
                  ?.focus();
              return;
            }
            ask(
              { kind: "recharge", rule: result.data, taxBps: data.taxBps },
              localize(tr, "Recharge authorized.", "Yükleme izni kaydedildi."),
            );
          }}
        >
          <small id="auto-format">
            {localize(
              tr,
              "Enter 10000 without a thousands separator. Use up to two decimal places.",
              "10000 değerini binlik ayırıcı olmadan yazın. Virgülden sonra en fazla iki basamak girin.",
            )}
          </small>
          {fields.map(([k, title]) => (
            <div key={k}>
              <label htmlFor={`auto-${k}`}>{title} (USD)</label>
              <input
                id={`auto-${k}`}
                required
                name={k}
                aria-invalid={error.includes(k)}
                aria-describedby={`auto-${k}-help auto-format`}
                onChange={(e) => {
                  const text = e.currentTarget.value;
                  setDrafts((prior) => ({ ...prior, [k]: { text, tr } }));
                  if (error.length && e.currentTarget.form) {
                    const { invalid } = parse(e.currentTarget.form);
                    setError(error.filter((key) => invalid.includes(key)));
                  }
                }}
                inputMode="decimal"
                maxLength={8}
                value={valueFor(k)}
              />
              {error.includes(k) ? (
                <p className="amount-issue" id={`auto-${k}-help`} role="alert">
                  {guidance[k]}
                </p>
              ) : (
                <small id={`auto-${k}-help`}>{guidance[k]}</small>
              )}
            </div>
          ))}
          <div className="row recharge-actions">
            <button
              type="submit"
              disabled={busy || restricted || data.termPaused || !data.profileEligible}
            >
              {rule
                ? localize(tr, "Update consent", "İzni güncelle")
                : localize(tr, "Authorize auto-recharge", "Otomatik yüklemeye izin ver")}
            </button>
            {rule && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(
                    { kind: "recharge", rule: null },
                    localize(tr, "Auto-recharge disabled.", "Otomatik yükleme kapatıldı."),
                  )
                }
              >
                {localize(tr, "Disable auto-recharge", "Otomatik yüklemeyi kapat")}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
function PaymentMethods({ data, tr, busy, restricted, run, ask }: Controls) {
  const done = localize(tr, "Payment methods updated.", "Ödeme yöntemleri güncellendi.");
  return (
    <section className="panel stack surface-card billing-methods" data-return-id="billing-methods">
      <div className="row between">
        <h2 className="section-heading" id="billing-methods" tabIndex={-1}>
          <Icon name="billing" />
          {localize(tr, "Payment methods", "Ödeme yöntemleri")}
        </h2>
        <button
          type="button"
          disabled={busy || restricted || !data.canAddMethod}
          onClick={() => void run({ kind: "save" }, done)}
        >
          {localize(tr, "Add test method", "Deneme yöntemi ekle")}
        </button>
      </div>
      <p>
        {localize(
          tr,
          "The default method covers authorized auto-recharges. A backup cannot fund a top-up.",
          "Onayladığınız otomatik yüklemelerde varsayılan yöntem kullanılır. Yedek yöntemle bakiye yüklenmez.",
        )}
      </p>
      {data.lifecycle && (
        <small>
          {localize(
            tr,
            "Authorized renewals use your default method. A backup may be used only after a declined renewal.",
            "Onayladığınız yenilemelerde varsayılan yöntem kullanılır. Yedek yöntem yalnızca yenileme reddedilirse denenebilir.",
          )}
        </small>
      )}
      {!data.canAddMethod && (
        <small>
          {localize(
            tr,
            "No more test methods available.",
            "Eklenebilecek başka deneme yöntemi yok.",
          )}
        </small>
      )}
      {!!data.hosted?.length && data.recharge && (
        <small>
          {localize(
            tr,
            "Disable auto-recharge before switching to hosted checkout.",
            "Ödeme sayfasını varsayılan yapmak için önce otomatik yüklemeyi kapatın.",
          )}
        </small>
      )}
      {data.methods.length === 0 && (
        <div className="no-methods">
          <Icon name="billing" size={24} />
          {localize(tr, "No saved payment methods", "Kayıtlı ödeme yöntemi yok")}
        </div>
      )}
      <ul className="saved-methods">
        {data.methods.map((id) => {
          const primary = id === data.primary;
          return (
            <li key={id}>
              <div className="method-label">
                <Icon name="billing" size={20} />
                <b id={`method-${id}`}>{method(id, tr, data.hosted)}</b>
                <small>
                  {primary && localize(tr, "Default", "Varsayılan")}
                  {!primary &&
                    id === data.backup &&
                    localize(tr, "Renewal backup", "Yenileme yedeği")}
                </small>
              </div>
              <div className="row method-actions">
                {!primary && (
                  <>
                    <button
                      type="button"
                      disabled={
                        busy || restricted || !!(data.hosted?.includes(id) && data.recharge)
                      }
                      aria-describedby={`method-${id}`}
                      onClick={() => ask({ kind: "default", method: id }, done)}
                    >
                      {localize(tr, "Make default", "Varsayılan yap")}
                    </button>
                    {!data.hosted?.includes(id) && (
                      <button
                        type="button"
                        disabled={busy || (restricted && id !== data.backup)}
                        aria-describedby={`method-${id}`}
                        onClick={() =>
                          id === data.backup
                            ? void run({ kind: "backup", method: null }, done)
                            : ask({ kind: "backup", method: id }, done)
                        }
                      >
                        {id === data.backup
                          ? localize(tr, "Revoke backup", "Yedek iznini kaldır")
                          : localize(tr, "Authorize renewal backup", "Yenileme yedeği yap")}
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
                    aria-describedby={`method-${id}`}
                    className="remove-method"
                    onClick={() => void run({ kind: "remove", method: id }, done)}
                  >
                    {localize(tr, "Remove", "Kaldır")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
export function RenewalSummary({
  data,
  tr,
  unverified,
  verificationHold,
}: Pick<Actions, "data" | "tr" | "unverified" | "verificationHold">) {
  return (
    <>
      {!unverified &&
        data.subscription &&
        !data.retryUntil &&
        !data.subscription.active &&
        !data.subscription.cancelled && (
          <p role="alert">
            {tr
              ? "Yenileme duraklatıldı. Planlar sayfasında yeniden onaylayın."
              : "Renewal paused. Confirm again in Plans."}
          </p>
        )}
      <small className="billing-renewal">
        {renewalText(data, tr, unverified, verificationHold)}
      </small>
    </>
  );
}

export function BillingControls(
  props: Actions & { owner: string; plan: string; memberRevision: number },
) {
  const { tr, data, busy, run, restricted } = props;
  // Language and display currency also advance the member revision. Keep
  // unsaved text, but never carry a consent dialog into the new revision.
  const [decision, setPending] = useState<{
    command: ConsentCommand;
    message: string;
    revision: number;
  }>();
  const pending = decision?.revision === props.memberRevision ? decision : undefined;
  const ask: Ask = (command, message) =>
    setPending({ command, message, revision: props.memberRevision });
  const confirm = async () => {
    if (!pending || restricted || busy) return;
    if (await run(pending.command, pending.message)) setPending(undefined);
  };
  const hosted = !!data.primary && data.hosted?.includes(data.primary);
  return (
    <>
      <div className="billing-settings">
        <Profile {...props} ask={ask} />
        <PaymentMethods {...props} ask={ask} />
      </div>
      {hosted && !data.recharge ? (
        <section className="panel stack surface-card">
          <h2 className="section-heading" id="billing-auto" tabIndex={-1}>
            <Icon name="refresh" />
            {localize(tr, "Auto-recharge", "Otomatik yükleme")}
          </h2>
          <p>
            {tr
              ? "Otomatik yükleme için kayıtlı bir yöntem seçin."
              : "Select a saved method for auto-recharge."}
          </p>
        </section>
      ) : (
        <Automatic {...props} ask={ask} />
      )}
      {pending && (
        <Sheet
          returnId={consentTarget[pending.command.kind]}
          title={tr ? "Değişikliği incele" : "Review changes"}
          tr={tr}
          busy={busy}
          close={() => setPending(undefined)}
        >
          <p>
            {props.owner} · {props.plan}
          </p>
          {props.unverified && (
            <p role="alert">
              {localize(
                tr,
                "Last known settings. Close and refresh before confirming.",
                "Son bilinen ayarlar. Onaylamadan önce kapatıp bilgileri yenileyin.",
              )}
            </p>
          )}
          <Changes data={data} tr={tr} command={pending.command} />
          {props.feedback && <p role="alert">{props.feedback}</p>}
          <small>
            {tr ? "Değişiklik kaydedildiğinde geçerli olur." : "Changes take effect when saved."}
          </small>
          {!props.unverified &&
            data.recharge &&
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
function Credit({ q, tr, data }: Readonly<{ q: Quote; tr: boolean; data: Billing }>) {
  if (q.cycle?.kind !== "change") return null;
  const x = q.cycle,
    b = x.basis;
  const unit = b.future === 1 ? "month" : "months";
  const percent = (v: number) =>
    new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
      style: "percent",
      maximumFractionDigits: 2,
    }).format(v);
  return (
    <div className="stack">
      <small>
        {itemName(x.prior, tr)} · {tr ? "Önceki dönem sonu" : "Previous term ends"} ·{" "}
        {when(x.end, tr)}
      </small>
      {x.priorDiscount && (
        <p>
          {tr
            ? `İlk ay indiriminiz ${usd(x.priorDiscount.cents, tr)}. Aktarılacak tutar, indirim sonrası ödediğiniz vergi hariç ${usd(b.value, tr)} üzerinden hesaplanır.`
            : `Your transfer uses the ${usd(b.value, tr)} paid before tax after your first-month discount of ${usd(x.priorDiscount.cents, tr)}.`}
        </p>
      )}
      <p>
        {tr ? "Kalan süre" : "Time left"} {percent(b.seconds / b.duration)} ·{" "}
        {tr ? "Kalan aylık hak" : "Monthly allowance left"} {percent(b.usage / 100000000)}
      </p>
      <small>
        {tr
          ? `Düşük olan oran ve başlamamış ${b.future} tam ay aktarılır.`
          : `Credit uses the smaller share plus ${b.future} full unused ${unit}.`}
      </small>
      <div className="row between">
        <span>{tr ? "Liste fiyatı" : "List price"}</span>
        {usd(charge(q.item, 0, undefined, q.release).principal, tr)}
      </div>
      <div className="row between">
        <strong>{tr ? "Aktarılan değer" : "Transfer credit"}</strong>
        <Price data={data} tr={tr} value={-x.credit} />
      </div>
      <small>
        {tr
          ? "Ödeme başarısız olursa eski planınız devam eder. Başarılı ödeme anında haklar sıfırlanır. Yeni plan önceki yenileme veya iptal talimatının yerini alır. Bu yükseltme iade süresi başlatmaz."
          : "If payment fails you keep your current plan. At payment, allowances reset and this plan replaces any scheduled change or cancellation. Upgrades have no new refund window."}{" "}
        {tr
          ? "Şimdi ödenirse sonraki aylık kullanım hakkı sıfırlaması"
          : "Next monthly reset if paid now"}{" "}
        · {when(renewalTime(q, 1), tr)}
      </small>
    </div>
  );
}
