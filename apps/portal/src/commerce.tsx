import type { AccountView, Language } from "@portal/contracts/access";
import {
  type Billing,
  billing,
  concurrency,
  countries,
  currency,
  prices,
  shortcuts,
} from "@portal/contracts/checkout";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Actions, type Command, cents, Price, usd } from "./checkout-ui.tsx";
import { BillingControls, Document, History, Review } from "./payments.tsx";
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
function paymentNote(result: Billing["history"][number], tr: boolean) {
  const status = result?.status;
  const note =
    status === "paid"
      ? tr
        ? "Ödeme onaylandı."
        : "Payment confirmed."
      : status === "declined"
        ? tr
          ? "Ödeme reddedildi. Ödeme yönteminizi kontrol edin."
          : "Payment declined. Check your payment method."
        : status === "cancelled"
          ? tr
            ? "Ödeme iptal edildi."
            : "Payment cancelled."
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
          ? "Tüm ücretli planlarda aynı modeller sunulur. Paralel isteklerde ikinci sayı, kapasite varsa ulaşılabilen üst sınırdır."
          : "All paid plans include the same models. The second concurrency number is the burst limit when capacity allows."}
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
                <small>
                  {tr ? "Paralel istek" : "Concurrent calls"} · {concurrency[plan].join(" / ")}
                </small>
              </div>
              <Price data={data} tr={tr} value={value} />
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
  const value = cents(amount);
  const valid = value >= 500 && value <= 20000;
  return (
    <section className="panel stack">
      <h2 id="billing-fund" tabIndex={-1}>
        {tr ? "Bakiye yükle" : "Add funds"}
      </h2>
      <p>
        {tr
          ? "Bakiye Free planında da kalır. Yükleme, Ek Kullanımı veya otomatik yüklemeyi açmaz."
          : "Funds stay available on Free. Adding funds leaves Extra Usage and auto-recharge unchanged."}
      </p>
      <div className="row options">
        {shortcuts.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            onClick={() => set(String(n / 100))}
          >
            ${n / 100}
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
          />
        </label>
        {valid ? (
          <Price data={data} tr={tr} value={value} />
        ) : (
          <span role="alert">
            {tr ? "5 ile 200 USD arasında bir tutar girin." : "Enter 5 to 200 USD."}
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
    const timer = window.setTimeout(update, delay);
    return () => {
      window.removeEventListener("private-checkout", update);
      document.removeEventListener("visibilitychange", update);
      clearTimeout(timer);
    };
  }, [data]);
  useEffect(() => {
    if (sequence && revision) invalidate(true);
  }, [sequence, revision]);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!invalidated || busy || state.checking || document.hidden) return;
    invalidate(false);
    const id = initialLink.current.startsWith("#receipt=") ? initialLink.current.slice(9) : null;
    initialLink.current = "";
    const command: Command = id ? { kind: "document", order: id } : { kind: "read" };
    void request(command, 1).then((next) => {
      const same =
        data &&
        next &&
        next.revision === data.revision &&
        next.taxBps === data.taxBps &&
        !next.dispute;
      if (!same && !dismissed && (data?.preview || data?.document)) setChanged(true);
      set(same && !id ? { ...next, preview: data.preview, document: data.document } : next);
      setLoaded(true);
    });
  }, [invalidated, busy, state.checking, request, data, dismissed]);
  const origin = useRef<HTMLElement | null>(null);

  function close() {
    dismiss(true);
    requestAnimationFrame(() => {
      (origin.current?.isConnected
        ? origin.current
        : document.querySelector<HTMLElement>("main h1")
      )?.focus();
    });
  }
  async function run(command: Command, message = "") {
    setChanged(false);
    if (command.kind === "confirm") observe(command.order);
    if (command.kind === "preview") observe(undefined);
    if (
      (command.kind === "preview" || command.kind === "document") &&
      document.activeElement instanceof HTMLElement &&
      !document.activeElement.closest("dialog")
    )
      origin.current = document.activeElement;
    const next = await request(command, data?.revision ?? 1, message);
    if (next) {
      set(next);
      dismiss(false);
      if (command.kind === "status" || command.kind === "confirm") {
        await refresh();
      }
    } else {
      set(undefined);
      setLoaded(true);
    }
    return next;
  }
  if (!data)
    return loaded && !busy ? (
      <button type="button" onClick={() => void run({ kind: "status" })}>
        {tr ? "Ödeme durumunu kontrol et" : "Check payment status"}
      </button>
    ) : null;
  const props = { data, tr, busy, run };
  const missing = !data.primary || !data.profile;
  const blocked = stale || missing || !!data.inFlight || data.dispute;
  const plans = area === "plans";
  return (
    <div className="commerce stack">
      <div className="row between">
        <span className="simulation">
          {tr ? "Deneme ödemesi · Gerçek tahsilat yapılmaz" : "Test checkout · No real charge"}
        </span>
        <label>
          {tr ? "Tahmini tutar" : "Display estimate"}{" "}
          <select
            disabled={busy}
            value={user.followCountry ? "" : user.currency}
            onChange={(e) => preferences(lang, e.target.value)}
          >
            <option value="">
              {tr ? "Ülkeye göre" : "By country"} ·{" "}
              {data.profile ? countries[data.profile.country] : "USD"}
            </option>
            {currency.options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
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
      {outcome && <p role="status">{outcome}</p>}
      {data.dispute && (
        <div role="alert">
          {tr
            ? "Çelişen ödeme bilgileri inceleniyor. Yeni tahsilatlar durduruldu."
            : "Conflicting payment records are under review. New charges are paused."}
        </div>
      )}
      {data.inFlight && (
        <section className="panel stack" aria-live="polite">
          <h2>{tr ? "Ödeme kontrol ediliyor" : "Payment pending"}</h2>
          <p>
            {usd(data.inFlight.total, tr)} ·{" "}
            {tr
              ? "Sonuç kesinleşene kadar tekrar ödeme yapmayın."
              : "Wait for confirmation before making another payment."}
          </p>
          {data.continuation && !stale && !busy && (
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
          <Plans {...props} blocked={blocked || user.plan !== "Free" || !!data.retryUntil} />
        </>
      ) : (
        <>
          <div className="row between">
            <div>
              <small>
                {tr ? "Kullanılabilir satın alınmış bakiye" : "Available purchased funds"}
              </small>
              <h2>{stale ? "…" : usd((user.usage?.balances.purchased ?? 0) / 100000, tr)}</h2>
            </div>
            <button type="button" onClick={() => navigate("plans")}>
              {tr ? "Planları incele" : "Explore plans"}
            </button>
          </div>
          <Shortcuts tr={tr} />
          {!missing && <Funding {...props} blocked={blocked} />}
          <BillingControls {...props} />
          {missing && <Funding {...props} blocked={blocked} />}
          <History {...props} />
        </>
      )}
      {!dismissed && data.preview && (
        <Review
          {...props}
          close={close}
          owner={user.email}
          planName={user.plan}
          quote={data.preview}
        />
      )}
      {!dismissed && data.document && (
        <Document {...props} revision={revision} close={close} doc={data.document} />
      )}
    </div>
  );
}
