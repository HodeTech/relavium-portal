import { workspaceError } from "@portal/contracts/access";
import { prices, type Subscription } from "@portal/contracts/checkout";
import {
  type Manage,
  type ManageReply,
  manage,
  manageReply,
  type PlanRelease,
  type PlanTerms,
  planTerms,
  type StaffView,
  type TermsReview,
  termsAt,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
import "./management.css";

// Keep only submitted actions across panel changes. Each check replays the
// original intent, including its reason and access revision, under live authority.
export function useDecisions() {
  const [items, setItems] = useState<Manage[]>([]);
  function remember(item: Manage, unresolved: boolean) {
    setItems((prior) => {
      const others = prior.filter((p) => p.decisionId !== item.decisionId);
      return unresolved ? [...others, item] : others;
    });
  }
  return { items, remember };
}
type Props = Readonly<{
  decisions: ReturnType<typeof useDecisions>;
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
const plans = Object.keys(prices) as Plan[];
function when(at: number, tr: boolean) {
  return `${new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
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

function SubscriptionReview({ view, tr, stage }: Readonly<{ view: Account }> & Review) {
  const { member, billing, item, end, next, proposal } = view;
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
        <p>
          {view.cancelled
            ? localize(tr, "Renewal cancelled.", "Yenileme iptal edildi.")
            : localize(
                tr,
                "Check access, term dates and pending payments first.",
                "Önce erişimi, dönem tarihlerini ve bekleyen ödemeleri inceleyin.",
              )}
        </p>
      ) : (
        <>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              stage({
                kind: "propose",
                member,
                billing,
                item: {
                  kind: "subscription",
                  plan: d.get("plan") as Plan,
                  months: d.get("months") === "12" ? 12 : 1,
                },
              });
            }}
          >
            <label>
              {localize(tr, "Suggested plan", "Önerilen plan")}
              <select name="plan" defaultValue={item.plan}>
                <PlanOptions />
              </select>
            </label>
            <label>
              {localize(tr, "Billing cycle", "Ödeme dönemi")}
              <select name="months" defaultValue={item.months}>
                <option value="1">{localize(tr, "Monthly", "Aylık")}</option>
                <option value="12">{localize(tr, "Annual", "Yıllık")}</option>
              </select>
            </label>
            <button type="submit">{localize(tr, "Review suggestion", "Öneriyi incele")}</button>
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
function summary(t: PlanTerms, tr: boolean) {
  const percent = (n: number | null) => (n === null ? "—" : `${String(n)}%`);
  return (
    <dl className="term-grid">
      <dt>{localize(tr, "Month / year", "Ay / yıl")}</dt>
      <dd>
        {price(t.monthly, tr)} / {price(t.annual, tr)}
      </dd>
      <dt>{localize(tr, "Week / 5 hours", "Hafta / 5 saat")}</dt>
      <dd>
        {percent(t.week)} / {percent(t.short)}
      </dd>
      <dt>{localize(tr, "Normal / peak", "Normal / yoğun")}</dt>
      <dd>
        {t.normal} / {t.peak}
      </dd>
    </dl>
  );
}
function Revision({
  release,
  title,
  tr,
}: Readonly<{ release: PlanRelease; title: string; tr: boolean }>) {
  return (
    <article>
      <b>
        {title} · {release.plan} · #{release.number}
      </b>
      {release.effective > 0 && <p>{when(release.effective, tr)}</p>}
      {summary(release.terms, tr)}
    </article>
  );
}
function cents(d: FormData, key: string) {
  const text = String(d.get(key));
  return /^\d{1,6}([.,]\d{1,2})?$/.test(text)
    ? Math.round(Number(text.replace(",", ".")) * 100)
    : 0;
}
function Draft({ view, tr, stage }: Readonly<{ view: TermsReview }> & Review) {
  const [invalid, setInvalid] = useState(false);
  const t = view.draft?.terms ?? termsAt(view, view.asOf).terms;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const terms = planTerms.safeParse({
          monthly: cents(d, "monthly"),
          annual: cents(d, "annual"),
          week: d.get("week") ? Number(d.get("week")) : null,
          short: d.get("short") ? Number(d.get("short")) : null,
          normal: Number(d.get("normal")),
          peak: Number(d.get("peak")),
        });
        const effective = Date.parse(`${String(d.get("effective"))}Z`);
        if (!terms.success || !(effective > view.asOf)) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        stage({
          kind: "draft",
          plan: view.plan,
          expected: view.expected,
          effective,
          terms: terms.data,
        });
      }}
    >
      <b>{localize(tr, "Draft new terms", "Yeni koşul taslağı")}</b>
      <div className="term-fields">
        <label>
          {localize(tr, "Monthly USD", "Aylık USD")}
          <input
            name="monthly"
            inputMode="decimal"
            defaultValue={(t.monthly / 100).toFixed(2)}
            required
          />
        </label>
        <label>
          {localize(tr, "Annual USD", "Yıllık USD")}
          <input
            name="annual"
            inputMode="decimal"
            defaultValue={(t.annual / 100).toFixed(2)}
            required
          />
        </label>
        <label>
          {localize(tr, "Week (% of month)", "Hafta (ayın %’si)")}
          <input name="week" type="number" min="1" max="100" defaultValue={t.week ?? ""} />
        </label>
        <label>
          {localize(tr, "5 hours (% of week)", "5 saat (haftanın %’si)")}
          <input name="short" type="number" min="1" max="100" defaultValue={t.short ?? ""} />
        </label>
        <label>
          {localize(tr, "Normal concurrency", "Normal eşzamanlılık")}
          <input name="normal" type="number" min="1" max="1000" required defaultValue={t.normal} />
        </label>
        <label>
          {localize(tr, "Peak concurrency", "Yoğun eşzamanlılık")}
          <input name="peak" type="number" min="1" max="1000" required defaultValue={t.peak} />
        </label>
      </div>
      <small>
        {localize(
          tr,
          "Leave a window empty to omit it. A five-hour limit needs a weekly limit.",
          "Uygulanmayan dönemleri boş bırakın. Beş saatlik sınır için haftalık sınır gerekir.",
        )}
      </small>
      <label>
        {localize(tr, "Effective from (UTC)", "Geçerlilik başlangıcı (UTC)")}
        <input name="effective" type="datetime-local" required />
      </label>
      {invalid && (
        <p role="alert">
          {localize(
            tr,
            "Check prices, window shares, peak capacity and the future start time.",
            "Fiyatları, dönem oranlarını, yoğun kapasiteyi ve gelecekteki başlangıç saatini kontrol edin.",
          )}
        </p>
      )}
      <button type="submit">{localize(tr, "Review draft", "Taslağı incele")}</button>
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
  return (
    <>
      <div className="term-fields">
        <Revision
          release={termsAt(view, view.asOf)}
          title={localize(tr, "Active", "Etkin")}
          tr={tr}
        />
        {future && (
          <Revision
            release={future}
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
      {view.draft && owner && (
        <button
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
  }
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
  const submitted = decisions.items.find((item) => item.resource === resource.id);
  const pending = submitted ?? draft;
  const [plan, setPlan] = useState<Plan>("Plus");
  const [error, setError] = useState(false);
  const uncertain = !!submitted;
  const prompt = useRef<HTMLParagraphElement>(null);
  const canPlan = user.planResource === resource.id;
  useLayoutEffect(() => {
    if (pending) prompt.current?.focus();
  }, [pending]);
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
    setDraft(create(task));
  }
  async function invoke(item: Manage) {
    if (pending && !submitted) decisions.remember(item, true);
    const result = await refresh(item, "", false);
    const data = manageReply.safeParse(result);
    if (!data.success) {
      const reason = workspaceError.safeParse(result).data?.error;
      if (pending && !["denied", "invalid", "conflict"].includes(reason ?? "")) return;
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
    if (why && !busy && !pending) void invoke(create(task));
  };
  const held = view?.kind === "access" && view.held;
  return (
    <>
      <fieldset disabled={busy || !why || !!pending} className="stack">
        <legend>{resource.label}</legend>
        {canPlan ? (
          <>
            <label>
              {localize(tr, "Plan to review", "İncelenecek plan")}
              <select
                value={plan}
                onChange={(e) => {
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
          </>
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
      {pending && (
        <div className="stack">
          <p ref={prompt} tabIndex={-1}>
            {resource.label} · {consequence(pending.task, tr)}
          </p>
          {pending.task.kind === "draft" && summary(pending.task.terms, tr)}
          {uncertain && !busy && (
            <p role="alert">
              {pending.reason === why
                ? localize(
                    tr,
                    "No confirmation received. Check the same action.",
                    "Onay alınamadı. Aynı işlemi kontrol edin.",
                  )
                : localize(
                    tr,
                    "Select the original reason to check this action.",
                    "Bu işlemi kontrol etmek için ilk gerekçeyi seçin.",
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
              disabled={busy || pending.reason !== why}
              onClick={() => void invoke(pending)}
            >
              {uncertain
                ? localize(tr, "Check action", "İşlemi kontrol et")
                : localize(tr, "Confirm action", "İşlemi onayla")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert">
          {localize(
            tr,
            "Action refused. Review current terms, access and pending changes.",
            "İşlem reddedildi. Güncel koşulları, erişimi ve bekleyen değişiklikleri inceleyin.",
          )}
        </p>
      )}
      {view?.kind === "recorded" && (
        <p role="status">
          {localize(
            tr,
            "Action recorded. Review the latest state before continuing.",
            "İşlem kaydedildi. Devam etmeden önce güncel durumu inceleyin.",
          )}{" "}
          #{view.number}
        </p>
      )}
    </>
  );
}
export function Management(props: Props) {
  const { user, tr, busy } = props;
  const [selection, setSelection] = useState("");
  const accounts = new Set(user.accounts);
  const rows = user.resources.filter(
    (row) =>
      row.id === user.planResource ||
      (accounts.has(row.id) &&
        (row.permissions.includes("suspension") || row.permissions.includes("subscription.edit"))),
  );
  if (!rows.length) return null;
  const resource = rows.find((r) => r.id === selection);
  return (
    <section className="panel stack manage">
      <h2>{localize(tr, "Account and plan changes", "Hesap ve plan değişiklikleri")}</h2>
      <label>
        {localize(tr, "Change target", "İşlem hedefi")}
        <select
          value={resource?.id ?? ""}
          onChange={(e) => setSelection(e.target.value)}
          disabled={busy}
        >
          <option value="">
            {localize(tr, "Select an account or plan", "Bir hesap veya plan seçin")}
          </option>
          {rows.map((r) => (
            <option value={r.id} key={r.id}>
              {r.id === user.planResource
                ? localize(tr, "Plan terms · simulation", "Plan koşulları · simülasyon")
                : r.label}
            </option>
          ))}
        </select>
      </label>
      {resource && (
        <Panel
          key={[resource.id, user.actor, user.revision, props.why].join("/")}
          {...props}
          resource={resource}
        />
      )}
    </section>
  );
}
