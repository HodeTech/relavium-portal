import { workspaceError } from "@portal/contracts/access";
import { annualSavings, type Subscription, subscription } from "@portal/contracts/checkout";
import {
  type Manage,
  type ManageReply,
  manage,
  manageReply,
  type PlanRelease,
  type PlanTerms,
  planNotice,
  planTerms,
  type StaffView,
  type TermsReview,
  termsAt,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { mayLeave } from "@portal/ui/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { reasonLabel } from "./management-reason.ts";
import "./management.css";

type Submission = { item: Manage; review: TermsReview | undefined };
function permitted(user: StaffView, item: Manage) {
  if (user.actor !== item.actor) return false;
  const row = user.resources.find((r) => r.id === item.resource);
  if (!row) return false;
  switch (item.task.kind) {
    case "draft":
    case "approve":
      return (
        user.planResource === row.id &&
        row.permissions.includes("plan.edit") &&
        (item.task.kind === "draft" || user.owner)
      );
    case "suspend":
    case "restore":
      return user.accounts?.includes(row.id) && row.permissions.includes("suspension");
    case "propose":
    case "cancel":
      return user.accounts?.includes(row.id) && row.permissions.includes("subscription.edit");
    default:
      return false;
  }
}

// Expiry hides submitted commands until the operator authenticates again.
// Only an explicit retry may submit the original command a second time.
export function useDecisions(user: StaffView | null | undefined) {
  const [submitted, setSubmitted] = useState<Submission[]>([]);
  const actor = user?.actor;
  const clear = useCallback(() => setSubmitted([]), []);
  useLayoutEffect(() => {
    if (actor) setSubmitted((items) => items.filter(({ item }) => item.actor === actor));
  }, [actor]);
  const items = user ? submitted.filter(({ item }) => permitted(user, item)) : [];
  function remember(item: Manage, unresolved: boolean, review?: TermsReview) {
    setSubmitted((prior) => {
      const others = prior.filter((p) => p.item.decisionId !== item.decisionId);
      return unresolved ? [...others, { item, review }] : others;
    });
  }
  return { items, remember, clear };
}
type Props = Readonly<{
  target: string;
  decisions: ReturnType<typeof useDecisions>;
  reviewVersion: number;
  user: StaffView;
  tr: boolean;
  busy: boolean;
  why: Manage["reason"] | undefined;
  refresh: (command: Manage, message: string, read: boolean) => Promise<unknown>;
}>;
type Task = Manage["task"];
type Review = Readonly<{ tr: boolean; stage: (task: Task) => void }>;
type Read = Extract<Task, { kind: "subscription" | "terms" | "access" }>;
type Account = Extract<ManageReply, { kind: "subscription" }>;
type Plan = Subscription["plan"];
const plans = subscription.shape.plan.options;
function when(at: number, tr: boolean) {
  return `${new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    fractionalSecondDigits: at % 1000 ? 3 : undefined,
    timeZone: "UTC",
  }).format(at)} UTC`;
}
function itemText(item: Subscription, tr: boolean) {
  return (
    item.plan +
    " · " +
    (item.months === 12 ? localize(tr, "Annual", "Yıllık") : localize(tr, "Monthly", "Aylık"))
  );
}
function PlanOptions() {
  return plans.map((p) => <option key={p}>{p}</option>);
}

function priceReview(tr: boolean) {
  return localize(
    tr,
    "The customer reviews the current price before confirming.",
    "Müşteri onay vermeden önce güncel fiyatı inceler.",
  );
}
function blockedReason(view: Account, tr: boolean) {
  if (!view.active)
    return localize(
      tr,
      "Restore access before changing this subscription.",
      "Aboneliği değiştirmeden önce erişimi geri yükleyin.",
    );
  if (view.cancelled) return localize(tr, "Renewal cancelled.", "Yenileme iptal edildi.");
  return localize(
    tr,
    "Review term dates, payment authority and open payments or refund claims before making changes.",
    "Değişiklik yapmadan önce dönem tarihlerini, ödeme yetkisini ve açık ödeme veya iade taleplerini inceleyin.",
  );
}
function SubscriptionReview({ view, tr, stage }: Readonly<{ view: Account }> & Review) {
  const { member, billing, item, end, next, proposal } = view;
  const [plan, setPlan] = useState(item?.plan ?? "Plus");
  const [months, setMonths] = useState(item?.months ?? 1);
  const proposed: Subscription = { kind: "subscription", plan, months };
  const unchanged = [item, next, proposal].some((p) => p?.plan === plan && p.months === months);
  if (!item || !end) return <p>{localize(tr, "No paid subscription.", "Ücretli abonelik yok.")}</p>;
  return (
    <>
      <p>
        {itemText(item, tr)} · {when(end, tr)}
      </p>
      {next && (
        <p>
          {localize(tr, "Next term", "Sonraki dönem")} · {itemText(next, tr)}
        </p>
      )}
      {proposal && (
        <p>
          {localize(tr, "Awaiting customer consent", "Müşteri onayı bekleniyor")} ·{" "}
          {itemText(proposal, tr)}
        </p>
      )}
      {view.blocked ? (
        <p>{blockedReason(view, tr)}</p>
      ) : (
        <>
          <form
            className="stack"
            data-unsaved={plan !== item.plan || months !== item.months}
            onSubmit={(e) => {
              e.preventDefault();
              if (unchanged) return;
              stage({
                kind: "propose",
                member,
                billing,
                item: proposed,
              });
            }}
          >
            <label>
              {localize(tr, "Suggested plan", "Önerilen plan")}
              <select name="plan" value={plan} onChange={(e) => setPlan(e.target.value as Plan)}>
                <PlanOptions />
              </select>
            </label>
            <label>
              {localize(tr, "Billing cycle", "Ödeme dönemi")}
              <select
                name="months"
                value={months}
                onChange={(e) => setMonths(e.target.value === "12" ? 12 : 1)}
              >
                <option value="1">{localize(tr, "Monthly", "Aylık")}</option>
                <option value="12">{localize(tr, "Annual", "Yıllık")}</option>
              </select>
            </label>
            <p>{priceReview(tr)}</p>
            {unchanged && (
              <small>
                {localize(
                  tr,
                  "Choose a different plan or cycle.",
                  "Farklı bir plan veya dönem seçin.",
                )}
              </small>
            )}
            <button type="submit" disabled={unchanged}>
              {localize(tr, "Review suggestion", "Öneriyi incele")}
            </button>
          </form>
          <button type="button" onClick={() => stage({ kind: "cancel", member, billing })}>
            {localize(tr, "Review cancellation", "İptali incele")}
          </button>
        </>
      )}
    </>
  );
}

function price(cents: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    currency: "USD",
    style: "currency",
    currencyDisplay: "code",
  }).format(cents / 100);
}
function savingsText(terms: Pick<PlanTerms, "monthly" | "annual">, tr: boolean) {
  const { saved, percent } = annualSavings(terms);
  if (saved === 0) return localize(tr, "No annual discount", "Yıllık indirim yok");
  const fmt = new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const reduction = percent < 0.01 ? `<${fmt.format(0.0001)}` : fmt.format(percent / 100);
  return `${price(saved, tr)} · ${reduction}`;
}
function summary(t: PlanTerms, tr: boolean, before?: PlanTerms) {
  const fmt = new Intl.NumberFormat(tr ? "tr" : "en", { style: "percent" });
  const percent = (n: number | null) =>
    n === null ? localize(tr, "No cap", "Sınır yok") : fmt.format(n / 100);
  const labels = {
    monthly: localize(tr, "Monthly price", "Aylık fiyat"),
    annual: localize(tr, "Annual price", "Yıllık fiyat"),
    week: localize(tr, "Weekly share of month", "Aylık hakkın haftalık payı"),
    short: localize(tr, "5-hour share of week", "Haftalık hakkın 5 saatlik payı"),
    normal: localize(tr, "Concurrent requests", "Eşzamanlı istek"),
    peak: localize(tr, "Peak requests", "Yoğun kullanımda eşzamanlı istek"),
  };
  function format(key: keyof PlanTerms) {
    if (key === "monthly" || key === "annual") return price(t[key], tr);
    if (key === "week" || key === "short") return percent(t[key]);
    return t[key].toLocaleString(tr ? "tr-TR" : "en-US");
  }
  return (
    <dl className="term-grid">
      {(Object.keys(labels) as (keyof PlanTerms)[]).map((key) => (
        <div key={key}>
          <dt>{labels[key]}</dt>
          <dd>
            {before && before[key] !== t[key] && (
              <small className="changed-term">{localize(tr, "Changed", "Değişti")}</small>
            )}
            {format(key)}
          </dd>
        </div>
      ))}
      <div className="term-savings">
        <dt>{localize(tr, "Annual savings", "Yıllık tasarruf")}</dt>
        <dd>{savingsText(t, tr)}</dd>
      </div>
    </dl>
  );
}
function Revision({
  release,
  title,
  tr,
  before,
}: Readonly<{
  release: PlanRelease | Extract<Task, { kind: "draft" }>;
  title: string;
  tr: boolean;
  before?: PlanTerms;
}>) {
  return (
    <article className="term-card">
      <h3>
        {title} · {release.plan}
        {"number" in release && release.number > 0 && <> · #{release.number}</>}
      </h3>
      <small>
        {release.effective > 0
          ? when(release.effective, tr)
          : localize(tr, "Initial terms", "İlk koşullar")}
      </small>
      {summary(release.terms, tr, before)}
    </article>
  );
}
function input(d: FormData, key: string) {
  const value = d.get(key);
  return typeof value === "string" ? value : "";
}
function cents(d: FormData, key: string) {
  const text = input(d, key);
  return /^\d{1,6}([.,]\d{1,2})?$/.test(text)
    ? Math.round(Number(text.replace(",", ".")) * 100)
    : 0;
}
function validateTerms(d: FormData, asOf: number, tr: boolean) {
  const amount = (key: string) => cents(d, key);
  const monthly = amount("monthly");
  const annual = amount("annual");
  function optionalShare(key: string) {
    const value = input(d, key);
    return value === "" ? null : /^\d{1,3}$/.test(value) ? Number(value) : Number.NaN;
  }
  const week = optionalShare("week");
  const short = optionalShare("short");
  const normal = Number(d.get("normal"));
  const peak = Number(d.get("peak"));
  const effective = Date.parse(`${input(d, "effective")}Z`);
  const terms = planTerms.safeParse({ monthly, annual, week, short, normal, peak });
  const errors: Record<string, string> = {};
  const within = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  if (!within(monthly, 1_000_000))
    errors.monthly = localize(
      tr,
      "Enter USD 0.01 to 10,000.00 with at most two decimals.",
      "En çok iki ondalık basamakla 0,01 ile 10.000,00 USD arasında tutar girin.",
    );
  if (!within(annual, 12_000_000) || (monthly > 0 && (annual < monthly || annual > 12 * monthly))) {
    errors.annual = errors.monthly
      ? localize(
          tr,
          "Enter a positive annual price with at most two decimals.",
          "En çok iki ondalık basamakla pozitif yıllık fiyat girin.",
        )
      : localize(
          tr,
          `Annual price must be between ${price(monthly, tr)} and ${price(12 * monthly, tr)}.`,
          `Yıllık fiyat ${price(monthly, tr)} ile ${price(12 * monthly, tr)} arasında olmalı.`,
        );
  }
  const percent = localize(
    tr,
    "Use a whole percentage from 1 to 100.",
    "1 ile 100 arasında tam sayı girin.",
  );
  if (week !== null && !within(week, 100)) errors.week = percent;
  if (short !== null && week === null)
    errors.week = localize(
      tr,
      "Specify a weekly limit before setting a five-hour limit.",
      "Beş saatlik sınır için haftalık sınır belirleyin.",
    );
  if (short !== null && !within(short, 100)) errors.short = percent;
  if (monthly === 1 && week === 1 && short === 1)
    errors.short = localize(
      tr,
      "Increase the share. This five-hour allowance rounds down to zero.",
      "Payı artırın. Bu değerle beş saatlik kullanım hakkı sıfıra yuvarlanıyor.",
    );
  const capacity = localize(
    tr,
    "Use a whole number from 1 to 1,000.",
    "1 ile 1.000 arasında tam sayı girin.",
  );
  if (!within(normal, 1000)) errors.normal = capacity;
  if (!within(peak, 1000)) errors.peak = capacity;
  else if (peak < normal)
    errors.peak = localize(
      tr,
      `Use at least ${normal} to match normal capacity.`,
      `Normal kapasite için en az ${normal} girin.`,
    );
  if (!Number.isFinite(effective) || effective <= asOf)
    errors.effective = localize(
      tr,
      `Choose a start after ${when(asOf, tr)}.`,
      `${when(asOf, tr)} sonrasını seçin.`,
    );
  return { errors, terms: terms.data, effective };
}

function Draft({ view, tr, stage }: Readonly<{ view: TermsReview }> & Review) {
  const [checked, setChecked] = useState<FormData>();
  const errors = checked ? validateTerms(checked, view.asOf, tr).errors : {};
  const [edits, setEdits] = useState<FormData>();
  const scheduled =
    view.draft && view.draft.effective > view.asOf
      ? new Date(view.draft.effective).toISOString().slice(0, -1)
      : "";
  const start = edits ? input(edits, "effective") : scheduled;
  const decimal = new Intl.NumberFormat(tr ? "tr" : "en", {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const t = view.draft?.terms ?? termsAt(view, view.asOf).terms;
  const monthly = edits ? cents(edits, "monthly") : t.monthly;
  const annual = edits ? cents(edits, "annual") : t.annual;
  const validPrices =
    monthly > 0 && monthly <= 1_000_000 && annual >= monthly && annual <= monthly * 12;
  const labels = {
    monthly: localize(tr, "Monthly USD", "Aylık USD"),
    annual: localize(tr, "Annual USD", "Yıllık USD"),
    week: localize(tr, "Week (% of month)", "Hafta (ayın %’si)"),
    short: localize(tr, "5 hours (% of week)", "5 saat (haftanın %’si)"),
    normal: localize(tr, "Normal concurrency", "Standart eşzamanlı istek sınırı"),
    peak: localize(tr, "Peak concurrency", "Yoğun kullanımda eşzamanlı istek sınırı"),
    effective: localize(tr, "Effective from (UTC)", "Geçerlilik başlangıcı (UTC)"),
  };
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const invalid = keys.filter((key) => errors[key]);
  const field = (key: keyof typeof labels) => {
    const money = key === "monthly" || key === "annual";
    const period = key === "week" || key === "short";
    return (
      <div>
        <label htmlFor={`terms-${key}`}>{labels[key]}</label>
        <input
          id={`terms-${key}`}
          name={key}
          required={!period}
          aria-invalid={!!errors[key]}
          aria-describedby={errors[key] ? `invalid-${key}` : undefined}
          {...(key === "effective"
            ? { type: "datetime-local", step: "0.001", defaultValue: scheduled }
            : money
              ? { defaultValue: decimal.format(t[key] / 100), inputMode: "decimal" as const }
              : period
                ? { type: "text", inputMode: "numeric" as const, defaultValue: t[key] ?? "" }
                : {
                    type: "number",
                    defaultValue: t[key],
                    min: 1,
                    max: 1000,
                  })}
        />
        {errors[key] && (
          <small className="field-error" id={`invalid-${key}`}>
            {errors[key]}
          </small>
        )}
      </div>
    );
  };
  return (
    <form
      className="plan-draft"
      data-unsaved={!!edits}
      noValidate
      onChange={(e) => {
        const data = new FormData(e.currentTarget);
        setEdits(data);
        if (checked) setChecked(data);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const { terms, effective, errors: issues } = validateTerms(data, view.asOf, tr);
        const first = keys.find((key) => issues[key]);
        setChecked(first ? data : undefined);
        if (first) e.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
        else if (terms)
          stage({ kind: "draft", plan: view.plan, expected: view.expected, effective, terms });
      }}
    >
      <h3>
        {view.draft
          ? localize(tr, "Edit draft", "Taslağı düzenle")
          : localize(tr, "Draft new terms", "Yeni koşul taslağı")}{" "}
        · {view.plan}
      </h3>
      {invalid.length > 0 && (
        <div role="alert" className="error">
          {localize(tr, "Check these fields", "Şu alanları kontrol edin")} ·{" "}
          {invalid.map((key) => (
            <a
              key={key}
              href={`#terms-${key}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(`terms-${key}`)?.focus();
              }}
            >
              {labels[key]}
            </a>
          ))}
        </div>
      )}
      <fieldset>
        <legend>{localize(tr, "List prices", "Liste fiyatları")}</legend>
        <p>
          {localize(
            tr,
            "Before tax, up to two decimal places. Enter the full annual payment.",
            "Vergi hariç fiyatları en fazla iki ondalık basamakla girin. Yıllık alana peşin alınacak toplam tutarı yazın.",
          )}
        </p>
        <div className="term-fields">
          {field("monthly")}
          {field("annual")}
        </div>
        <output className="annual-preview" htmlFor="terms-monthly terms-annual" aria-atomic="true">
          {validPrices ? (
            <>
              <span>
                {localize(tr, "12 monthly payments", "12 aylık ödeme")} · {price(monthly * 12, tr)}
              </span>
              <strong>
                {localize(tr, "Annual savings", "Yıllık tasarruf")} ·{" "}
                {savingsText({ monthly, annual }, tr)}
              </strong>
            </>
          ) : (
            localize(
              tr,
              "Check both prices to see savings.",
              "Tasarrufu görmek için iki fiyatı kontrol edin.",
            )
          )}
        </output>
      </fieldset>
      <fieldset>
        <legend>{localize(tr, "Usage limits", "Kullanım sınırları")}</legend>
        <p>
          {localize(
            tr,
            "Enter 1–100% or leave blank for no cap. A 5-hour cap requires a weekly cap.",
            "%1–100 arasında bir oran girin. Sınır yoksa boş bırakın. 5 saatlik sınır için haftalık sınır gerekir.",
          )}
        </p>
        <div className="term-fields">
          {field("week")}
          {field("short")}
        </div>
      </fieldset>
      <fieldset>
        <legend>{localize(tr, "Concurrent requests", "Eşzamanlı istekler")}</legend>
        <p>
          {localize(
            tr,
            "Enter whole numbers from 1 to 1,000. Peak must be at least the normal limit.",
            "1–1.000 arasında tam sayı girin. Yoğun kullanım sınırı standart sınırdan düşük olamaz.",
          )}
        </p>
        <div className="term-fields">
          {field("normal")}
          {field("peak")}
        </div>
      </fieldset>
      <fieldset>
        <legend>{localize(tr, "Activation", "Etkinleştirme")}</legend>
        <p>
          {localize(tr, "Server time", "Sunucu saati")} · {when(view.asOf, tr)}
        </p>
        {field("effective")}
        {start && <small className="utc-value">{start.replace("T", " ")} UTC</small>}
      </fieldset>
      <button className="primary" type="submit">
        {localize(tr, "Review draft", "Taslağı incele")}
      </button>
    </form>
  );
}
function Terms({
  view,
  tr,
  stage,
  owner,
}: Readonly<{ view: TermsReview; owner: boolean }> & Review) {
  const future = view.scheduled ?? view.draft;
  const active = termsAt(view, view.asOf);
  const expired = view.draft && view.draft.effective <= view.asOf;
  return (
    <>
      <div className="term-fields">
        <Revision release={active} title={localize(tr, "Active", "Etkin")} tr={tr} />
        {future && (
          <Revision
            release={future}
            before={active.terms}
            title={
              view.draft ? localize(tr, "Draft", "Taslak") : localize(tr, "Scheduled", "Planlandı")
            }
            tr={tr}
          />
        )}
      </div>
      {future && (
        <p>
          {localize(tr, "Affected accounts", "Etkilenen hesaplar")} · {view.affected}
        </p>
      )}
      {view.scheduled && (
        <p className="term-guidance">
          {localize(
            tr,
            "This revision is approved. Refresh after its start time to see it as active or draft the next change.",
            "Bu sürüm onaylandı. Etkinleştirme saatinden sonra koşulları tekrar yükleyerek güncel sürümü görebilir veya yeni bir taslak hazırlayabilirsiniz.",
          )}
        </p>
      )}
      {expired && (
        <p className="warn">
          {localize(
            tr,
            "The draft start time has passed. Update it before approval.",
            "Taslağın başlangıç zamanı geçmiş. Onaydan önce yeni bir zaman seçin.",
          )}
        </p>
      )}
      {view.draft && owner && !expired && (
        <button
          className="primary"
          type="button"
          onClick={() => stage({ kind: "approve", plan: view.plan, expected: view.expected })}
        >
          {localize(tr, "Review activation", "Etkinleştirmeyi incele")}
        </button>
      )}
      {!view.scheduled && (
        <Draft key={`${view.plan}-${view.expected}`} view={view} tr={tr} stage={stage} />
      )}
    </>
  );
}
function consequence(task: Task, tr: boolean) {
  switch (task.kind) {
    case "cancel":
      return localize(
        tr,
        "Stop renewal and reminders. Paid access continues to the term end.",
        "Yenilemeyi ve hatırlatmaları durdurun. Ücretli erişim dönem sonuna kadar sürer.",
      );
    case "propose":
      return (
        itemText(task.item, tr) +
        " · " +
        priceReview(tr) +
        " · " +
        localize(
          tr,
          "The current renewal stays in place until the customer confirms the change.",
          "Müşteri değişikliği onaylayana kadar mevcut yenileme geçerlidir.",
        )
      );
    case "suspend":
      return localize(
        tr,
        "Sign out all devices and suspend access. This preserves payment history and revokes automatic billing authority.",
        "Tüm cihazlardan çıkış yapıp erişimi askıya alın. Ödeme geçmişi korunur, otomatik tahsilat yetkisi kaldırılır.",
      );
    case "restore":
      return localize(
        tr,
        "Restore sign-in. Sessions and automatic billing stay disabled. Extra Usage and Free paid fallback settings are retained.",
        "Girişi yeniden açın. Önceki oturumlar ve otomatik tahsilat kapalı kalır. Ek kullanım ve Free ücretli yedek ayarları korunur.",
      );
    case "draft":
      return (
        task.plan +
        " · " +
        when(task.effective, tr) +
        " · " +
        localize(
          tr,
          "Replace any unapproved draft. No activation yet.",
          "Varsa onaysız taslak değiştirilir. Henüz etkinleştirilmez.",
        )
      );
    case "approve":
      return localize(
        tr,
        "Schedule this revision and capture notices locally. Preserve paid rights and submitted prices. Require fresh renewal consent.",
        "Bu sürümü planlayıp bildirimleri yerel olarak kaydedin. Ödenmiş haklar ve iletilmiş fiyatlar korunur. Yenileme için tekrar onay gerekir.",
      );
    case "subscription":
    case "terms":
    case "access":
      return null;
    default:
      return task satisfies never;
  }
}
function Confirmation({
  task,
  view,
  tr,
}: Readonly<{ task: Task; view: ManageReply | undefined; tr: boolean }>) {
  if (view?.kind !== "terms" || (task.kind !== "approve" && task.kind !== "draft")) return null;
  const future = task.kind === "approve" ? view.draft : task;
  if (!future) return null;
  return (
    <>
      <div className="term-fields">
        <Revision
          release={termsAt(view, view.asOf)}
          title={localize(tr, "Active", "Etkin")}
          tr={tr}
        />
        <Revision
          release={future}
          before={termsAt(view, view.asOf).terms}
          title={localize(tr, "Proposed", "Önerilen")}
          tr={tr}
        />
      </div>
      {task.kind === "approve" && view.draft && (
        <>
          <p>
            {localize(tr, "Affected accounts at review", "İnceleme anında etkilenen hesaplar")} ·{" "}
            {view.affected}
          </p>
          <b>{localize(tr, "Local notice preview", "Yerel bildirim önizlemesi")}</b>
          <p>{planNotice(view.draft, tr ? "tr" : "en")}</p>
        </>
      )}
    </>
  );
}
function Panel({
  resource,
  decisions,
  tr,
  why,
  user,
  refresh,
  busy,
}: Props & Readonly<{ resource: StaffView["resources"][number] }>) {
  const [view, setView] = useState<ManageReply>();
  const [draft, setDraft] = useState<Manage>();
  const submitted = decisions.items.find(({ item }) => item.resource === resource.id);
  const pending = submitted?.item ?? draft;
  const origin = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLFieldSetElement>(null);
  const [retry, setRetry] = useState<Read>();
  const [plan, setPlan] = useState<Plan>("Plus");
  const [error, setError] = useState(false);
  const uncertain = !!submitted;
  const receipt = useRef<HTMLOutputElement>(null);
  const prompt = useRef<HTMLParagraphElement>(null);
  const canPlan = user.planResource === resource.id;
  useLayoutEffect(() => {
    if (pending) prompt.current?.focus();
    else if (origin.current) {
      if (origin.current.isConnected) origin.current.focus();
      origin.current = null;
    }
  }, [pending]);
  useLayoutEffect(() => {
    if (view?.kind === "recorded") receipt.current?.focus();
  }, [view]);
  function create(task: Task) {
    return manage.parse({
      action: "manage",
      resource: resource.id,
      task,
      actor: user.actor,
      revision: user.revision,
      reason: why,
      decisionId: crypto.randomUUID(),
    });
  }
  function stage(task: Task) {
    if (busy || !why || pending) return;
    setError(false);
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDraft(create(task));
  }
  function canReplaceReview() {
    return !panelRef.current || mayLeave(tr, panelRef.current);
  }
  async function invoke(item: Manage) {
    // Activation and cancellation can replace a separate, unfinished suggestion.
    if (
      !submitted &&
      (item.task.kind === "approve" || item.task.kind === "cancel") &&
      !canReplaceReview()
    )
      return;
    setRetry(undefined);
    if (pending && !submitted)
      decisions.remember(item, true, view?.kind === "terms" ? view : undefined);
    const result = await refresh(item, "", false);
    const data = manageReply.safeParse(result);
    if (!data.success || data.data.kind !== (pending ? "recorded" : item.task.kind)) {
      const reason = workspaceError.safeParse(result).data?.error;
      // A retry can lose access to an existing receipt. Only a definitive
      // conflict retires that submitted identity without a positive receipt.
      const terminal =
        reason === "conflict" || (!submitted && (reason === "denied" || reason === "invalid"));
      if (pending && !terminal) {
        prompt.current?.focus();
        return;
      }
      const task = item.task;
      if (
        !pending &&
        (task.kind === "terms" || task.kind === "subscription" || task.kind === "access")
      )
        setRetry(task);
      setError(true);
      setView(undefined);
    } else {
      setError(false);
      setView(data.data);
    }
    if (pending) decisions.remember(item, false);
    setDraft(undefined);
  }
  const inspect = (task: Read) => {
    if (!why || busy || pending || !canReplaceReview()) return;
    setView(undefined);
    void invoke(create(task));
  };
  const held = view?.kind === "access" && view.held;
  return (
    <>
      {!submitted && (
        <fieldset
          ref={panelRef}
          disabled={busy || !why || !!pending}
          hidden={canPlan && !!pending}
          className={canPlan ? "plan-panel" : "stack"}
        >
          <legend>{resource.label}</legend>
          {canPlan ? (
            <div className="plan-selection">
              <label>
                {localize(tr, "Plan to review", "İncelenecek plan")}
                <select
                  value={plan}
                  onChange={(e) => {
                    if (!canReplaceReview()) return;
                    setRetry(undefined);
                    setError(false);
                    setPlan(e.target.value as Plan);
                    setView(undefined);
                  }}
                >
                  <PlanOptions />
                </select>
              </label>
              <button type="button" onClick={() => inspect({ kind: "terms", plan })}>
                {localize(tr, "Compare terms", "Koşulları karşılaştır")}
              </button>
            </div>
          ) : (
            <div className="row">
              {resource.permissions.includes("suspension") && (
                <button type="button" onClick={() => inspect({ kind: "access" })}>
                  {localize(tr, "Review account access", "Hesap erişimini incele")}
                </button>
              )}
              {resource.permissions.includes("subscription.edit") && (
                <button type="button" onClick={() => inspect({ kind: "subscription" })}>
                  {localize(tr, "Review subscription", "Aboneliği incele")}
                </button>
              )}
            </div>
          )}
          {view?.kind === "subscription" && (
            <SubscriptionReview
              key={`${view.member}-${view.billing}`}
              view={view}
              tr={tr}
              stage={stage}
            />
          )}
          {view?.kind === "access" && (
            <>
              <p>
                {view.active
                  ? localize(tr, "Access active", "Erişim açık")
                  : localize(tr, "Access inactive", "Erişim kapalı")}
              </p>
              {(view.active || held) && (
                <button
                  type="button"
                  onClick={() => stage({ kind: held ? "restore" : "suspend", member: view.member })}
                >
                  {held
                    ? localize(tr, "Restore access", "Erişimi aç")
                    : localize(tr, "Suspend access", "Erişimi askıya al")}
                </button>
              )}
            </>
          )}
          {view?.kind === "terms" && <Terms view={view} tr={tr} stage={stage} owner={user.owner} />}
        </fieldset>
      )}
      {pending && (
        <div className="stack" data-unsaved={!uncertain}>
          <p ref={prompt} tabIndex={-1}>
            {resource.label} · <code>{resource.id}</code> · {consequence(pending.task, tr)}
          </p>
          <Confirmation task={pending.task} view={submitted?.review ?? view} tr={tr} />
          {uncertain && !busy && (
            <p role="alert">
              {localize(tr, "Unconfirmed action", "Doğrulanmamış işlem")} ·{" "}
              <code>{pending.decisionId}</code> · {reasonLabel(pending.reason, tr)}
              <br />
              {pending.revision !== user.revision
                ? localize(
                    tr,
                    "Permissions changed. Recover with the original reason and revision. Only an existing decision can be confirmed. Otherwise start a fresh review after the refusal.",
                    "Yetkiler değişti. İlk gerekçe ve sürümle yalnızca kayıtlı bir kararı doğrulayabilirsiniz. İşlem reddedilirse yeni bir inceleme başlatın.",
                  )
                : localize(
                    tr,
                    "Retrying may apply this change now. Select the original reason to retry the same action.",
                    "Yeniden denerseniz bu değişiklik şimdi uygulanabilir. Aynı işlemi yeniden denemek için ilk gerekçeyi seçin.",
                  )}
            </p>
          )}
          <div className="row">
            {!uncertain && (
              <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>
                {localize(tr, "Go back", "Geri dön")}
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={busy || pending.reason !== why}
              onClick={() => void invoke(pending)}
            >
              {uncertain
                ? pending.revision === user.revision
                  ? localize(tr, "Retry original action", "İlk işlemi yeniden dene")
                  : localize(tr, "Recover original decision", "İlk kararın kaydını doğrula")
                : localize(tr, "Confirm action", "İşlemi onayla")}
            </button>
          </div>
        </div>
      )}
      {retry && (
        <>
          <p role="alert">
            {localize(
              tr,
              "Could not load this review. Check access and try again.",
              "İnceleme yüklenemedi. Yetkileri kontrol edip tekrar deneyin.",
            )}
          </p>
          <button type="button" disabled={busy || !why} onClick={() => inspect(retry)}>
            {localize(tr, "Retry review", "İncelemeyi yeniden yükle")}
          </button>
        </>
      )}
      {error && !retry && (
        <p role="alert">
          {localize(
            tr,
            "Action refused. Review current terms, access and pending changes.",
            "İşlem reddedildi. Güncel koşulları, erişimi ve bekleyen değişiklikleri inceleyin.",
          )}
        </p>
      )}
      {view?.kind === "recorded" && (
        <output ref={receipt} tabIndex={-1}>
          {localize(
            tr,
            "Action recorded. Review the latest state before continuing.",
            "İşlem kaydedildi. Devam etmeden önce güncel durumu inceleyin.",
          )}{" "}
          #{view.number}
        </output>
      )}
    </>
  );
}
export function Management(props: Props) {
  const { user, tr, target } = props;
  const accounts = new Set(user.accounts);
  const rows = user.resources.filter(
    (row) =>
      (row.id === user.planResource && row.permissions.includes("plan.edit")) ||
      (accounts.has(row.id) &&
        (row.permissions.includes("suspension") || row.permissions.includes("subscription.edit"))),
  );
  const resource = rows.find((r) => r.id === target);
  const canPlan = !!resource && resource.id === user.planResource;
  const other = props.decisions.items.filter(({ item }) => item.resource !== target);
  if (!resource && !other.length) return null;
  return (
    <section className="panel stack manage">
      <h2>
        {canPlan
          ? localize(tr, "Prices and limits", "Fiyatlar ve sınırlar")
          : localize(tr, "Account and plan changes", "Hesap ve plan değişiklikleri")}
      </h2>
      {canPlan && (
        <p className="term-guidance">
          {user.owner
            ? localize(
                tr,
                "Compare the current plan with a draft. Your approval schedules the change for all new purchases from the chosen time.",
                "Güncel planı taslakla karşılaştırın. Onayladığınız değişiklik seçilen tarihten itibaren tüm yeni satın alımlarda geçerli olur.",
              )
            : localize(
                tr,
                "You can draft changes for all new purchases. Only the platform owner can approve activation.",
                "Tüm yeni satın alımlar için taslak hazırlayabilirsiniz. Etkinleştirmeyi yalnızca platform sahibi onaylayabilir.",
              )}
        </p>
      )}
      {other.map(({ item }) => (
        <p key={item.decisionId} role="status">
          {localize(
            tr,
            "Unconfirmed action. Select the original target to review it.",
            "Doğrulanmamış işlem var. İncelemek için ilk hedefi seçin.",
          )}{" "}
          {rows.find((r) => r.id === item.resource)?.label} · <code>{item.resource}</code> ·{" "}
          {consequence(item.task, tr)}
        </p>
      ))}
      {resource && !props.why && (
        <small>
          {localize(
            tr,
            "Select a reason above to review changes.",
            "Değişiklikleri incelemek için yukarıdan bir gerekçe seçin.",
          )}
        </small>
      )}
      {resource && (
        <Panel
          key={[
            resource.id,
            resource.permissions.toSorted().join(","),
            user.actor,
            user.owner,
            user.revision,
            props.why,
            props.reviewVersion,
          ].join("/")}
          {...props}
          resource={resource}
        />
      )}
    </section>
  );
}
