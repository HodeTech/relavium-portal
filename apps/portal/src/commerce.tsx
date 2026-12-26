import type { AccountView, Language } from "@portal/contracts/access";
import {
  type Billing,
  billing,
  countries,
  currency,
  prices,
  shortcuts,
} from "@portal/contracts/checkout";
import { viewTimer } from "@portal/ui/private";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type Actions,
  type Command,
  cents,
  country,
  Price,
  planTerms,
  usd,
} from "./checkout-ui.tsx";
import { money } from "./limits.tsx";
import { BillingControls, Document, History, itemName, Review } from "./payments.tsx";
import type { Area, Workspace } from "./portal.tsx";
import "./commerce.css";

type Props = Readonly<{
  user: AccountView;
  state: Workspace;
  area: "plans" | "billing";
  link: string;
  navigate: (id: Area) => void;
  preferences: (lang: Language, code: string) => void;
}>;
function changeKey(current: Billing) {
  return [
    current.revision,
    current.taxBps,
    current.primary,
    current.profileEligible,
    current.termPaused,
    current.reason === "tax" || current.reason === "reapprove" ? current.reason : "",
    current.committed,
    current.pending,
    current.period,
  ].join("/");
}
function paymentNote(result: Billing["history"][number], tr: boolean) {
  const status = result.status;
  if (status === "review") return tr ? "Ödeme incelemede." : "Payment under review.";
  if (result.refunded) return tr ? "Ödeme iade edildi." : "Payment refunded.";
  const note =
    status === "paid"
      ? tr
        ? "Ödeme onaylandı."
        : "Payment confirmed."
      : status === "declined"
        ? tr
          ? "Ödeme reddedildi. Tutar alınmadı. Ödeme yönteminizi kontrol edin."
          : "Payment declined. No charge. Check your payment method."
        : status === "cancelled"
          ? tr
            ? "Ödeme iptal edildi. Tutar alınmadı."
            : "Payment cancelled. No charge."
          : "";
  return note ? `${note} · ${usd(result.total, tr)}` : "";
}
function Shortcuts({ tr }: { tr: boolean }) {
  const labels = {
    fund: tr ? "Bakiye" : "Balance",
    profile: tr ? "Profil" : "Profile",
    methods: tr ? "Yöntemler" : "Methods",
    auto: tr ? "Otomatik yükleme" : "Recharge",
    history: tr ? "Geçmiş" : "History",
  };
  return (
    <nav
      className="row shortcuts"
      aria-label={tr ? "Faturalandırma bölümleri" : "Billing sections"}
    >
      {Object.entries(labels).map(([id, label]) => (
        <button
          key={id}
          className="text-button"
          aria-controls={`billing-${id}`}
          type="button"
          onClick={() => {
            const title = document.getElementById(`billing-${id}`);
            title?.focus({ preventScroll: true });
            title?.scrollIntoView({ block: "start" });
          }}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
function Plans({ data, tr, busy, run, blocked }: Actions & { blocked: boolean }) {
  const [annual, setAnnual] = useState(false);
  return (
    <section className="panel stack">
      <div className="row between">
        <h2>{tr ? "Bireysel planlar" : "Individual plans"}</h2>
        <div className="row">
          {[false, true].map((y) => (
            <button
              type="button"
              key={String(y)}
              aria-pressed={y === annual}
              onClick={() => setAnnual(y)}
            >
              {y ? (tr ? "Yıllık" : "Annual") : tr ? "Aylık" : "Monthly"}
            </button>
          ))}
        </div>
      </div>
      <p>
        {tr
          ? "Tüm ücretli planlarda aynı modeller sunulur. Kullanım sınırları tüm cihazlarınızda ortaktır. Yoğun kullanım kapasiteye bağlıdır. Fiyatlara vergi dahil değildir."
          : "All paid plans include the same models. Usage limits are shared across devices. Burst capacity depends on availability. Prices exclude tax."}
      </p>
      {annual && (
        <p>
          {tr
            ? "10 aylık tutarı peşin ödeyin. Kullanım hakkı 12 ay boyunca her ay yenilenir."
            : "Pay for 10 months upfront. Allowances refresh each month for 12 months."}
        </p>
      )}
      <div>
        {(Object.keys(prices) as (keyof typeof prices)[]).map((plan) => {
          const value = prices[plan] * (annual ? 10 : 1);
          return (
            <div className="checkout-row" key={plan}>
              <div>
                <h3>{plan}</h3>
                <small>{planTerms(plan, tr)}</small>
              </div>
              <div>
                <Price data={data} tr={tr} value={value} />
                <small>{annual ? (tr ? "Yıllık" : "Per year") : tr ? "Aylık" : "Per month"}</small>
              </div>
              <button
                type="button"
                disabled={blocked || busy}
                onClick={() =>
                  void run({
                    kind: "preview",
                    item: { kind: "subscription", plan, months: annual ? 12 : 1 },
                  })
                }
              >
                {tr ? `${plan} planını incele` : `Review ${plan}`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
function Funding({ data, tr, busy, run, blocked }: Actions & { blocked: boolean }) {
  const [amount, set] = useState("10");
  const value = cents(amount, tr);
  const valid = value >= 500 && value <= 20000;
  return (
    <section className="panel stack">
      <h2 id="billing-fund" tabIndex={-1}>
        {tr ? "Bakiye yükle" : "Add funds"}
      </h2>
      <p>
        {tr
          ? "Vergi hariç bakiye, Free planında da kalır. Yükleme, Ek Kullanımı veya otomatik yüklemeyi açmaz."
          : "Amounts exclude tax. Funds stay available on Free. Adding funds leaves Extra Usage and auto-recharge unchanged."}
      </p>
      <div className="row options">
        {shortcuts.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            onClick={() => set(String(n / 100))}
          >
            {usd(n, tr)}
            {n === 1000 && <small>{tr ? "Önerilen" : "Suggested"}</small>}
          </button>
        ))}
      </div>
      <div className="row between">
        <label>
          {tr ? "Yükleme tutarı" : "Top-up amount"} (5–200 USD)
          <input
            inputMode="decimal"
            maxLength={6}
            value={amount}
            onChange={(e) => set(e.target.value)}
            aria-invalid={!valid}
            aria-describedby={!valid ? "amount-error" : undefined}
          />
        </label>
        {valid ? (
          <Price data={data} tr={tr} value={value} />
        ) : (
          <span role="alert" id="amount-error">
            {tr
              ? "5 ile 200 USD arasında bir tutar girin. Ondalık ayırıcı virgüldür."
              : "Enter 5 to 200 USD. Use a decimal point."}
          </span>
        )}
        <button
          type="button"
          className="primary"
          disabled={blocked || busy || !valid}
          onClick={() => void run({ kind: "preview", item: { kind: "manual", cents: value } })}
        >
          {tr ? "Yüklemeyi incele" : "Review top-up"}
        </button>
      </div>
    </section>
  );
}
export function Commerce({ user, state, area, navigate, preferences, link }: Props) {
  const { refresh, busy, lang } = state,
    tr = lang === "tr";
  const { scope, revision } = user;
  const [data, set] = useState<Billing>();
  const [loaded, setLoaded] = useState(false);
  const [dismissed, dismiss] = useState(false);
  const [failure, fail] = useState<"document" | "refresh" | "command">();
  const timerStart = useRef<() => number>(() => 0);
  const reviewRevision = useRef(revision);
  const poll = useRef(false);
  const request = useCallback(
    async (command: Command, expected: number, message = "") => {
      const result = await refresh(
        {
          action: "checkout",
          scope,
          revision,
          expected,
          version: "checkout-1",
          operation: crypto.randomUUID(),
          command,
        },
        message,
        false,
      );
      const parsed = billing.safeParse(result);
      if (!parsed.success || parsed.data.scope !== scope) return;
      return parsed.data;
    },
    [scope, revision, refresh],
  );
  const sequence = user.usage?.sequence;
  const [invalidated, invalidate] = useState(false);
  const [submitted, observe] = useState<string>();
  const [checked, markChecked] = useState(false);
  const pendingOrder = data?.inFlight?.order;
  useEffect(() => {
    if (pendingOrder) observe(pendingOrder);
  }, [pendingOrder]);
  const result = data?.history.find((r) => r.order === submitted);
  const outcome = result && paymentNote(result, tr);
  const stale = !!data && sequence !== data.sequence;
  useEffect(() => {
    if (!stale || busy || state.checking) return;
    let timer: number | undefined;
    let cancelled = false;
    async function update() {
      const ok = await refresh(undefined, "", true, true);
      if (!cancelled && ok === false) timer = window.setTimeout(update, 15000);
    }
    void update();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stale, busy, state.checking, refresh]);
  const initialLink = useRef(link);
  useEffect(() => {
    const update = () => invalidate(true);
    window.addEventListener("private-checkout", update);
    document.addEventListener("visibilitychange", update);
    const now = Date.now();
    const bounds = [data?.reset, data?.retryUntil, data?.renewal].filter(
      (at): at is number => !!at && at > now,
    );
    const delay = Math.min(...bounds.map((at) => at - now + 100), data?.inFlight ? 15000 : 300000);
    const timer = window.setTimeout(() => {
      poll.current = !!data?.inFlight;
      update();
    }, delay);
    return () => {
      window.removeEventListener("private-checkout", update);
      document.removeEventListener("visibilitychange", update);
      clearTimeout(timer);
    };
  }, [data]);
  useLayoutEffect(() => {
    if (sequence && revision) invalidate(true);
  }, [sequence, revision]);
  const [changed, setChanged] = useState(false);
  const verify = user.sharing === "verify";

  const clearLocator = useCallback(() => {
    if (location.hash.startsWith("#receipt="))
      history.replaceState(null, "", `${location.pathname}${location.search}#billing`);
  }, []);
  useEffect(() => {
    if (!invalidated || busy || state.checking || document.hidden) return;
    invalidate(false);
    const id = initialLink.current.startsWith("#receipt=") ? initialLink.current.slice(9) : null;
    initialLink.current = "";
    const command: Command =
      id !== null
        ? { kind: "document", order: id }
        : poll.current && data?.inFlight
          ? { kind: "status" }
          : { kind: "read" };
    poll.current = false;
    if (id !== null) clearLocator();
    void request(command, data?.revision ?? 1).then((next) => {
      if (!next) {
        fail(command.kind === "document" ? "document" : "refresh");
        dismiss(true);
        setLoaded(true);
        if (command.kind !== "read") invalidate(true);
        return;
      }
      const same =
        data &&
        changeKey(next) === changeKey(data) &&
        !next.dispute &&
        reviewRevision.current === revision;
      if (data && !same) setChanged(true);
      reviewRevision.current = revision;
      if (failure === "refresh") fail(undefined);
      set(same && id === null ? { ...next, preview: data.preview, document: data.document } : next);
      setLoaded(true);
    });
  }, [invalidated, busy, state.checking, request, data, revision, clearLocator, failure]);
  const origin = useRef<HTMLElement | null>(null);

  function close() {
    dismiss(true);
    clearLocator();
    requestAnimationFrame(() => {
      (origin.current?.isConnected
        ? origin.current
        : document.querySelector<HTMLElement>("main h1")
      )?.focus();
    });
  }
  async function run(command: Command, message = "") {
    setChanged(false);
    markChecked(false);
    fail(undefined);
    if (command.kind === "preview") {
      timerStart.current = viewTimer();
      reviewRevision.current = revision;
    }
    if (command.kind === "confirm") observe(command.order);
    if (command.kind !== "status" && command.kind !== "read" && command.kind !== "confirm")
      observe(undefined);
    if (
      (command.kind === "preview" || command.kind === "document") &&
      document.activeElement instanceof HTMLElement &&
      !document.activeElement.closest("dialog")
    )
      origin.current = document.activeElement;
    const next = await request(command, data?.revision ?? 1, message);
    if (next) {
      set(next);
      markChecked(command.kind === "status" && next.inFlight?.status === "pending");
      dismiss(false);
      if (command.kind === "status" || command.kind === "confirm") {
        await refresh(undefined, "", true, true);
      }
    } else {
      fail(command.kind === "document" ? "document" : "command");
      dismiss(true);
      setLoaded(true);
      invalidate(true);
    }
    return next;
  }
  if (!data)
    return loaded && !busy ? (
      <button type="button" onClick={() => void run({ kind: "status" })}>
        {tr ? "Ödeme durumunu kontrol et" : "Check payment status"}
      </button>
    ) : null;
  const restricted = verify || stale || failure === "refresh" || invalidated;
  const props = { data, tr, busy, run, restricted };
  const mismatch = !!data.profile && !data.profileEligible;
  const missing = !data.primary || !data.profile;
  const blocked = restricted || mismatch || missing || !!data.inFlight || data.dispute;
  const plans = area === "plans";
  return (
    <div className="commerce stack">
      <div className="row between">
        <span className="simulation">
          {tr ? "Deneme ödemesi · Gerçek tahsilat yapılmaz" : "Test checkout · No real charge"}
        </span>
        <label>
          {tr ? "Gösterim para birimi" : "Display currency"}{" "}
          <select
            disabled={busy || invalidated}
            value={user.followCountry ? "" : user.currency}
            onChange={(e) => preferences(lang, e.target.value)}
          >
            <option value="">
              {tr ? "Fatura ülkesine göre" : "By billing country"}
              {data.profile && ` (${country(data.profile.country, tr)})`} ·{" "}
              {data.profile ? countries[data.profile.country] : user.currency}
            </option>
            {currency.options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      {failure && (
        <div role="alert">
          {failure === "document"
            ? tr
              ? "Belge açılamadı. Bağlantıyı ve hesap erişiminizi kontrol edin."
              : "Could not open the document. Check the link and account access."
            : failure === "refresh"
              ? tr
                ? "Son bilgiler gösteriliyor. Güncel durum alınamadı."
                : "Showing the last details. The latest status is unavailable."
              : tr
                ? "İşlem sonucu doğrulanamadı. Tekrar denemeden önce durumu kontrol edin."
                : "The result was not confirmed. Check the status before trying again."}
          <button type="button" disabled={busy} onClick={() => void run({ kind: "status" })}>
            {tr ? "Durumu yenile" : "Refresh status"}
          </button>
        </div>
      )}
      {verify && (
        <p role="status">
          {tr
            ? "Ödeme ayarlarını değiştirmek için önce hesabınızı doğrulayın. Mevcut izinleri kaldırabilirsiniz."
            : "Verify your account before changing billing settings. You can still revoke existing permissions."}
        </p>
      )}
      {mismatch && (
        <p role="alert">
          {tr
            ? "Alıcı bilgileri ödeme hizmetiyle eşleşmiyor. Doğrulanmış fatura profilini geri yükleyin."
            : "Recipient details differ from the payment provider. Restore your verified billing profile."}
          {plans && (
            <button type="button" onClick={() => navigate("billing")}>
              {tr ? "Profili kontrol et" : "Check profile"}
            </button>
          )}
        </p>
      )}
      {changed && (
        <p role="status">
          {tr
            ? "Ödeme bilgileri değişti. Devam etmeden önce tekrar inceleyin."
            : "Billing details changed. Review them again before continuing."}
        </p>
      )}
      {stale && (
        <div className="row" role="status">
          <p>{tr ? "Plan ve bakiye güncelleniyor." : "Refreshing plan and balance."}</p>
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            {tr ? "Hesabı yenile" : "Refresh account"}
          </button>
        </div>
      )}
      {outcome && (
        <p
          role={result.status === "declined" || result.status === "cancelled" ? "alert" : "status"}
        >
          {outcome}
        </p>
      )}
      {data.dispute && (
        <div role="alert">
          {tr
            ? "Çelişen ödeme bilgileri inceleniyor. Yeni tahsilatlar durduruldu."
            : "Conflicting payment records are under review. New charges are paused."}
        </div>
      )}
      {data.termPaused && (
        <p role="status">
          {tr
            ? "Aboneliğiniz incelenirken yeni planlar ve otomatik yükleme bekletilir. Manuel yükleme yapabilirsiniz."
            : "Plan purchases and auto-recharge are paused during your subscription review. Manual top-ups remain available."}
        </p>
      )}
      <div role="status" aria-atomic="true">
        {data.inFlight && (
          <p>
            {checked
              ? tr
                ? "Ödeme hâlâ beklemede."
                : "Payment still pending."
              : paymentNote(data.inFlight, tr) ||
                (tr ? "Ödeme bekleniyor." : "Awaiting confirmation.")}{" "}
            {usd(data.inFlight.total, tr)} ·{" "}
            {tr
              ? "Sonuç kesinleşene kadar tekrar ödeme yapmayın."
              : "Wait for confirmation before making another payment."}
          </p>
        )}
      </div>
      {data.inFlight && (
        <section className="panel stack">
          <h2>
            {data.inFlight.status === "review"
              ? tr
                ? "Ödeme incelemede"
                : "Payment under review"
              : tr
                ? "Ödeme kontrol ediliyor"
                : "Payment pending"}
          </h2>
          <small>
            {itemName(data.inFlight.item, tr)} ·{" "}
            <time dateTime={new Date(data.inFlight.created).toISOString()}>
              {new Date(data.inFlight.created).toLocaleString(tr ? "tr-TR" : "en-US", {
                dateStyle: "medium",
                timeStyle: "long",
              })}
            </time>
          </small>
          {data.continuation && !restricted && !busy && !data.dispute && (
            <a href={data.continuation} rel="noreferrer noopener" referrerPolicy="no-referrer">
              {tr ? "Deneme ödemesine devam et" : "Continue to test checkout"}
            </a>
          )}
          <button type="button" disabled={busy} onClick={() => void run({ kind: "status" })}>
            {tr ? "Ödeme durumunu kontrol et" : "Check payment status"}
          </button>
        </section>
      )}
      {missing && (
        <p>
          {tr
            ? "Önce fatura profilinizi kaydedin ve bir deneme ödeme yöntemi ekleyin."
            : "Save your billing profile and add a test method to continue."}{" "}
          {plans && (
            <button type="button" onClick={() => navigate("billing")}>
              {tr ? "Faturalandırmaya git" : "Set up billing"}
            </button>
          )}
        </p>
      )}
      {plans ? (
        <>
          <div className="row between">
            <b>
              {tr ? "Mevcut plan" : "Current plan"} · {user.plan}
            </b>
            <button type="button" onClick={() => navigate("billing")}>
              {tr ? "Ödemeleri yönet" : "Manage billing"}
            </button>
          </div>
          {user.plan !== "Free" && (
            <p>
              {tr
                ? "Etkin aboneliğiniz var. Bu denemede plan değişikliği kapalı."
                : "You have a subscription. Plan changes are unavailable in this rehearsal."}
            </p>
          )}
          {data.retryUntil && (
            <p>
              {tr
                ? "Yenilemeniz beklerken yeni plan seçilemez."
                : "Plan purchases are paused during a renewal retry."}
            </p>
          )}
          <Plans
            {...props}
            blocked={blocked || user.plan !== "Free" || data.termPaused || !!data.retryUntil}
          />
        </>
      ) : (
        <>
          <div className="row between">
            <div>
              <small>
                {tr ? "Kullanılabilir satın alınmış bakiye" : "Available purchased funds"}
              </small>
              <h2>
                {stale || !user.usage
                  ? tr
                    ? "Güncelleniyor…"
                    : "Refreshing…"
                  : money(user.usage.balances.purchased, tr)}
              </h2>
            </div>
            <button type="button" onClick={() => navigate("plans")}>
              {tr ? "Planları incele" : "Explore plans"}
            </button>
          </div>
          <Shortcuts tr={tr} />
          <Funding {...props} blocked={blocked} />
          <BillingControls
            {...props}
            key={`${changeKey(data)}/${revision}/${verify}/${failure === "refresh"}`}
            owner={user.email}
            plan={user.plan}
          />

          <History {...props} />
        </>
      )}
      {!dismissed &&
        !verify &&
        !stale &&
        !data.dispute &&
        data.preview &&
        reviewRevision.current === revision && (
          <Review
            key={data.preview.id}
            {...props}
            close={close}
            owner={user.email}
            planName={user.plan}
            quote={data.preview}
            elapsed={timerStart.current}
          />
        )}
      {!dismissed && data.document && (
        <Document
          {...props}
          recheck={() => {
            close();
            fail("document");
            void refresh().then(() => invalidate(true));
          }}
          revision={revision}
          close={close}
          doc={data.document}
        />
      )}
    </div>
  );
}
