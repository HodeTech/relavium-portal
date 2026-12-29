import { workspaceError } from "@portal/contracts/access";
import { estimate, estimates } from "@portal/contracts/campaigns";
import {
  type CampaignAction,
  type CampaignEntry,
  type CampaignReply,
  campaignReply,
  expenseKind,
  expenseReference,
  type StaffView,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { mayLeave } from "@portal/ui/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Changes, cents, Draft, formText, Overview, usd } from "./campaign-form.tsx";
import { Report } from "./campaign-report.tsx";
import { reasonLabel } from "./management-reason.ts";
import "./campaign-desk.css";

export type PendingDecision = Readonly<{ action: CampaignAction; liveEdit: boolean }>;
type Props = Readonly<{
  user: StaffView;
  tr: boolean;
  busy: boolean;
  why: CampaignAction["reason"] | undefined;
  pending: PendingDecision | undefined;
  remember: (item: PendingDecision | undefined) => void;
  refresh: (command: CampaignAction, message: string, read: boolean) => Promise<unknown>;
}>;
type Task = CampaignAction["task"];
type Run = (task: Task) => void;
type Listing = Extract<CampaignReply["result"], { kind: "list" }>;
type Row = Listing["items"][number];
type Rights = StaffView["resources"][number]["permissions"];
const states = {
  draft: ["Draft", "Taslak"],
  live: ["Published", "Yayınlandı"],
  closed: ["Closed", "Kapandı"],
};
const expenseLabels = {
  advertising: ["Advertising", "Reklam"],
  sponsorship: ["Sponsorship", "Sponsorluk"],
  partner: ["Partner", "İş ortağı"],
};

function campaignLabel(row: Pick<Row, "code" | "id">, tr: boolean) {
  return row.code ?? `${localize(tr, "Campaign", "Kampanya")} · ${row.id}`;
}

function expenseError(field: string, tr: boolean) {
  if (field === "category")
    return localize(tr, "Choose an expense category.", "Bir gider türü seçin.");
  if (field === "reference")
    return localize(
      tr,
      "Enter a valid UUID or generate one.",
      "Geçerli bir UUID girin veya oluşturun.",
    );
  return localize(
    tr,
    "Enter a positive USD amount up to $21,474,836.47 with up to two decimals.",
    "En çok iki ondalık basamaklı, 21.474.836,47 USD'yi aşmayan pozitif bir tutar girin.",
  );
}

function expenseFields(data: FormData) {
  const kind = expenseKind.safeParse(data.get("category")).data;
  const amount = cents(formText(data, "amount"));
  const reference = expenseReference.safeParse(data.get("reference")).data;
  const missing = [];
  if (!kind) missing.push("category");
  if (amount <= 0 || amount > 2147483647) missing.push("amount");
  if (!reference) missing.push("reference");
  return { kind, amount, reference, missing };
}

function Expense({ row, tr, run }: { readonly row: Row; readonly tr: boolean; readonly run: Run }) {
  const [stage, setStage] = useState<Extract<Task, { kind: "expense" }>>();
  const [invalid, setInvalid] = useState<string[]>([]);
  const [id, setId] = useState("");
  const [dirty, setDirty] = useState(false);
  const category = useRef<HTMLSelectElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => category.current?.focus(), []);
  useLayoutEffect(() => {
    if (stage) confirmation.current?.focus();
  }, [stage]);
  function mark(name: string) {
    return {
      "aria-invalid": invalid.includes(name),
      "aria-describedby": invalid.includes(name) ? `expense-error-${name}` : undefined,
    };
  }
  const t = (en: string, local: string) => localize(tr, en, local);
  return (
    <form
      id="campaign-expense"
      data-unsaved={dirty || !!stage || !!id}
      noValidate
      onChange={(e) => {
        setDirty(true);
        setStage(undefined);
        if (invalid.length) setInvalid(expenseFields(new FormData(e.currentTarget)).missing);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const { kind, amount, reference, missing } = expenseFields(new FormData(e.currentTarget));
        setInvalid(missing);
        if (missing.length || !kind || !reference) {
          e.currentTarget.querySelector<HTMLElement>(`[name="${missing[0]}"]`)?.focus();
          return;
        }
        setStage({
          kind: "expense",
          id: row.id,
          expected: row.revision,
          cents: amount,
          category: kind,
          reference,
        });
      }}
    >
      <h3>
        {t("External expense", "Dış gider")} · {campaignLabel(row, tr)}
      </h3>
      <div className="campaign-fields">
        <label>
          {t("Expense category", "Gider türü")}
          <select name="category" ref={category} {...mark("category")}>
            {expenseKind.options.map((v) => (
              <option key={v} value={v}>
                {expenseLabels[v][tr ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Expense (USD)", "Gider (USD)")}
          <input required name="amount" inputMode="decimal" {...mark("amount")} />
        </label>
        <label>
          {t("Expense reference (UUID)", "Gider referansı (UUID)")}
          <input
            required
            name="reference"
            autoComplete="off"
            value={id}
            onChange={(e) => setId(e.target.value)}
            {...mark("reference")}
          />
        </label>
        <button
          type="button"
          disabled={!!id}
          onClick={() => {
            setStage(undefined);
            setInvalid((prior) => prior.filter((field) => field !== "reference"));
            setId(crypto.randomUUID());
          }}
        >
          {t("Generate reference", "Referans oluştur")}
        </button>
        <button type="submit">{t("Review expense", "Gideri incele")}</button>
      </div>
      <small>
        {t(
          "Keep the reference for your records. If confirmation is missing, check the original action before entering another expense.",
          "Referansı saklayın. Onay gelmezse yeni bir gider girmeden önce ilk işlemi kontrol edin.",
        )}
      </small>
      {invalid.length > 0 && (
        <div role="alert">
          {invalid.map((name) => (
            <p key={name} id={`expense-error-${name}`}>
              {expenseError(name, tr)}
            </p>
          ))}
        </div>
      )}
      {stage && (
        <>
          <p tabIndex={-1} ref={confirmation}>
            <strong>
              {t("Campaign ID", "Kampanya kimliği")} · {stage.id}
            </strong>
            <br />
            <code>{stage.reference}</code> · {expenseLabels[stage.category][tr ? 1 : 0]} ·{" "}
            {usd(stage.cents, tr)} ·{" "}
            {t("Does not spend the promotion budget.", "Promosyon bütçesinden düşülmez.")}
          </p>
          <button type="button" onClick={() => run(stage)}>
            {t("Confirm expense", "Gideri onayla")}
          </button>
        </>
      )}
    </form>
  );
}

function Review({
  entry,
  decisionId,
  tr,
  rights,
  run,
}: {
  readonly entry: CampaignEntry;
  readonly decisionId: string;
  readonly tr: boolean;
  readonly rights: Rights;
  readonly run: Run;
}) {
  const [ack, setAck] = useState(false);
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (closing) confirmation.current?.focus();
  }, [closing]);
  const t = (en: string, local: string) => localize(tr, en, local);
  const projections = estimates(entry.terms, entry.monthlyPrices);
  const invalidCharge = projections.some((e) => e.net <= 0);
  const contribution = estimate(entry.terms, entry.monthlyPrices)?.contribution ?? null;
  const loss = contribution !== null && contribution < 0;
  const target = { id: entry.id, expected: entry.revision };
  const publish = rights.includes("campaign.publish");
  const editable =
    rights.includes("campaign.edit") &&
    entry.state !== "closed" &&
    (publish || entry.state !== "live");
  return (
    <>
      <h3>
        {states[entry.state][tr ? 1 : 0]} · {t("Revision", "Sürüm")} {entry.revision}
      </h3>
      {entry.previous && (
        <Changes
          previous={entry.previous}
          value={entry.terms}
          revision={entry.revision - 1}
          tr={tr}
        />
      )}
      {entry.pausedPlans && (
        <p role="status" className="warn">
          <strong>{entry.pausedPlans.join(", ")}</strong> ·{" "}
          {t(
            "Discount paused because the monthly price changed. Save a new draft, review the current prices and publish again.",
            "Aylık fiyat değiştiği için indirim durduruldu. Yeni taslağı kaydedin, güncel fiyatları inceleyin ve yeniden yayınlayın.",
          )}
        </p>
      )}
      <Overview value={entry.terms} monthly={entry.monthlyPrices} tr={tr} />
      {editing && editable && (
        <Draft entry={entry} tr={tr} save={(terms) => run({ kind: "draft", ...target, terms })} />
      )}
      {closing && publish && entry.state !== "closed" && (
        <div id="campaign-close" data-unsaved="true">
          <p tabIndex={-1} ref={confirmation}>
            {t(
              "Close permanently? Existing promises and credits keep their terms.",
              "Kalıcı olarak kapatılsın mı? Ayrılan haklar ve krediler koşullarını korur.",
            )}
          </p>
          <button type="button" onClick={() => run({ kind: "close", ...target })}>
            {t("Confirm closure", "Kapatmayı onayla")}
          </button>
        </div>
      )}
      {!editing && !closing && entry.state === "draft" && publish && !invalidCharge && (
        <>
          {loss && (
            <label className="permission" data-unsaved={ack}>
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              {t(
                "I acknowledge the estimated loss at full usage",
                "Tam kullanımda tahmini zararı kabul ediyorum",
              )}{" "}
              ·{" "}
              {projections
                .filter((e) => e.contribution < 0)
                .map((e) => `${e.plan} ${usd(e.contribution, tr)}`)
                .join(", ")}
            </label>
          )}
          <button
            className="primary"
            type="button"
            disabled={loss && !ack}
            onClick={() =>
              run({
                kind: "publish",
                ...target,
                review: decisionId,
                contribution,
                acknowledge: ack,
              })
            }
          >
            {t("Publish in simulation", "Simülasyonda yayınla")}
          </button>
        </>
      )}
      <div className="actions">
        {editable && !closing && (
          <button
            type="button"
            aria-expanded={editing}
            aria-controls={editing ? "campaign-draft" : undefined}
            onClick={() => {
              setEditing(!editing);
              setAck(false);
            }}
          >
            {editing
              ? t("Discard edits", "Değişiklikleri iptal et")
              : t("Revise offer", "Teklifi düzenle")}
          </button>
        )}
        {publish && entry.state !== "closed" && !editing && (
          <button
            type="button"
            aria-expanded={closing}
            aria-controls={closing ? "campaign-close" : undefined}
            onClick={() => {
              setClosing(!closing);
              setAck(false);
            }}
          >
            {closing ? t("Keep open", "Açık tut") : t("Close campaign", "Kampanyayı kapat")}
          </button>
        )}
      </div>
    </>
  );
}

function CampaignList({
  list,
  tr,
  rights,
  run,
  expense,
  active,
  selected,
  setSelected,
}: {
  readonly selected: Row[];
  readonly setSelected: (rows: Row[]) => void;
  readonly list: Listing;
  readonly tr: boolean;
  readonly rights: Rights;
  readonly run: Run;
  readonly expense: (row: Row) => void;
  readonly active: Row | undefined;
}) {
  const ids = selected.map((item) => item.id);
  const t = (en: string, local: string) => localize(tr, en, local);
  const canReview = rights.includes("campaign.edit") || rights.includes("campaign.publish");

  const next = list.next;
  return (
    <>
      {list.items.length === 0 && (
        <p role="status">{t("No campaigns found.", "Kampanya bulunamadı.")}</p>
      )}
      <ul className="campaign-list">
        {list.items.map((row) => (
          <li key={row.id}>
            <strong>{campaignLabel(row, tr)}</strong> · {states[row.state][tr ? 1 : 0]} · #
            {row.revision}
            <div className="actions">
              {canReview && (
                <button
                  type="button"
                  data-review={row.id}
                  onClick={() => run({ kind: "review", id: row.id, expected: row.revision })}
                >
                  {t("Review offer", "Teklifi incele")} · {row.code}
                </button>
              )}
              {rights.includes("campaign.expense") && (
                <button
                  type="button"
                  aria-expanded={active === row}
                  aria-controls={active === row ? "campaign-expense" : undefined}
                  onClick={() => expense(row)}
                >
                  {active === row
                    ? t("Cancel expense", "Gideri iptal et")
                    : t("Add expense", "Gider ekle")}{" "}
                  · {campaignLabel(row, tr)}
                </button>
              )}
              {rights.includes("report") && (
                <label className="permission">
                  <input
                    type="checkbox"
                    checked={ids.includes(row.id)}
                    disabled={selected.length >= 20 && !ids.includes(row.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, row]
                          : selected.filter((item) => item.id !== row.id),
                      )
                    }
                  />
                  {t("Report", "Rapor")} · {campaignLabel(row, tr)}
                </label>
              )}
            </div>
            {active === row && rights.includes("campaign.expense") && (
              <Expense row={row} tr={tr} run={run} />
            )}
          </li>
        ))}
      </ul>
      {!!selected.length && (
        <p>
          {t("Selected for reporting (up to 20)", "Rapor seçimi (en fazla 20)")} ·{" "}
          {selected.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(selected.filter((s) => s.id !== item.id))}
            >
              {t("Remove", "Kaldır")} · {campaignLabel(item, tr)}
            </button>
          ))}
          <button type="button" onClick={() => setSelected([])}>
            {t("Clear selection", "Seçimi temizle")}
          </button>
        </p>
      )}
      <div className="actions">
        {rights.includes("report") && (
          <button
            type="button"
            disabled={!selected.length}
            data-report
            onClick={() => run({ kind: "report", ids })}
          >
            {t("Run report", "Raporu hazırla")} · {selected.length}
          </button>
        )}
        {next && (
          <button type="button" onClick={() => run({ kind: "list", after: next })}>
            {t("More campaigns", "Diğer kampanyalar")}
          </button>
        )}
      </div>
    </>
  );
}
function intended(message: CampaignAction, result: CampaignReply["result"]) {
  const task = message.task;
  if (result.kind === "recorded") {
    return (
      ["draft", "publish", "expense", "close"].includes(task.kind) &&
      "id" in task &&
      result.id === task.id &&
      result.revision === task.expected + Number(task.kind !== "expense")
    );
  }
  if (result.kind === "review")
    return (
      task.kind === "review" &&
      result.entry.id === task.id &&
      result.entry.revision === task.expected
    );
  if (result.kind === "report")
    return (
      task.kind === "report" &&
      result.ids.length === task.ids.length &&
      result.ids.every((id, index) => id === task.ids[index])
    );
  return result.kind === task.kind;
}
export function canRetry(
  pending: Props["pending"],
  actor: string,
  resource?: StaffView["resources"][number],
) {
  if (pending?.action.actor !== actor || pending.action.resource !== resource?.id) return false;
  const rights = resource.permissions;
  switch (pending.action.task.kind) {
    case "draft":
      return (
        rights.includes("campaign.edit") &&
        (!pending.liveEdit || rights.includes("campaign.publish"))
      );
    case "expense":
      return rights.includes("campaign.expense");
    case "publish":
    case "close":
      return rights.includes("campaign.publish");
    default:
      return false;
  }
}
function Submitted({ task, tr }: { readonly task: Task; readonly tr: boolean }) {
  if (task.kind === "list" || task.kind === "report" || task.kind === "review") return null;
  const labels = {
    draft: ["Save draft", "Taslağı kaydet"],
    publish: ["Publish", "Yayınla"],
    close: ["Close", "Kapat"],
    expense: ["Record expense", "Gider kaydet"],
  };
  return (
    <p>
      <strong>{labels[task.kind][tr ? 1 : 0]}</strong> · {task.id} · #{task.expected}
      {task.kind === "draft" && (
        <>
          {" "}
          · {task.terms.code} · {usd(task.terms.budget, tr)}
        </>
      )}
      {task.kind === "expense" && (
        <>
          {" "}
          · {usd(task.cents, tr)} · {task.reference}
        </>
      )}
    </p>
  );
}
function actionError(task: Task, reason: string | undefined, uncertain: boolean) {
  if (task.kind === "report" && reason === "cap") return "range";
  if (reason === "denied") return "denied";
  return uncertain ? "unavailable" : "conflict";
}
function deskError(error: string, tr: boolean) {
  const t = (en: string, local: string) => localize(tr, en, local);
  switch (error) {
    case "range":
      return t(
        "Report total exceeds the exact amount limit. Review the campaign records separately.",
        "Toplam, raporun kesin tutar sınırını aşıyor. Kampanya kayıtlarını ayrı ayrı inceleyin.",
      );
    case "denied":
      return t(
        "Permission denied. Review your access.",
        "Bu işlem için yetkiniz yok. Erişiminizi kontrol edin.",
      );
    case "conflict":
      return t(
        "Could not apply. Reload the list and check permissions, terms, current prices and limits.",
        "Uygulanamadı. Listeyi yenileyin, yetkileri, koşulları, güncel fiyatları ve sınırları kontrol edin.",
      );
    default:
      return t("Unavailable. Retry the read.", "Bilgi alınamadı. Okumayı yineleyin.");
  }
}
export function CampaignDesk({ user, tr, busy, why, pending, remember, refresh }: Props) {
  const [selected, setSelected] = useState<Row[]>([]);
  const [pages, setPages] = useState<string[]>([]);
  const [listed, setListed] = useState(false);
  const origin = useRef<string>("");
  const returning = useRef(false);
  const desk = useRef<HTMLElement>(null);
  const [response, setResponse] = useState<CampaignReply>();
  const [draftPrices, setDraftPrices] = useState<Listing["monthlyPrices"]>();
  const [editing, setEditing] = useState(false);
  const [expense, setExpense] = useState<Row>();
  const [error, setError] = useState("");
  const target = useRef<HTMLHeadingElement>(null);
  const resource = user.resources.find((r) => r.id === user.campaignResource);
  const t = (en: string, local: string) => localize(tr, en, local);
  useLayoutEffect(() => {
    if (response?.result.kind === "list" && returning.current) {
      returning.current = false;
      const control = desk.current?.querySelector<HTMLButtonElement>(
        origin.current ? `[data-review='${origin.current}']` : "[data-report]",
      );
      if (control && !control.disabled) {
        control.focus();
        return;
      }
    }
    if (error || response) target.current?.focus();
  }, [error, response]);
  if (!resource && !pending) return null;
  const permitted = canRetry(pending, user.actor, resource);
  // A pending write cannot authorize a second write. Keep separately granted
  // reporting available if the original action can no longer be retried.
  const reportingOnly = !!pending && !permitted && resource?.permissions.includes("report");
  const rights: Rights = reportingOnly ? ["report"] : (resource?.permissions ?? []);
  const retryAllowed = !busy && permitted && why === pending?.action.reason;
  const reset = () => {
    setExpense(undefined);
    setResponse(undefined);
    setEditing(false);
    setError("");
  };
  async function execute(action: CampaignAction, create = false) {
    const reportRead =
      reportingOnly && (action.task.kind === "list" || action.task.kind === "report");
    if (pending && !reportRead && (!retryAllowed || action !== pending.action)) return;
    const writes = ["publish", "draft", "expense", "close"].includes(action.task.kind);
    // Record before dispatch so a late network failure cannot undo a sign-out.
    if (writes && !pending)
      remember({
        action,
        liveEdit:
          action.task.kind === "draft" &&
          response?.result.kind === "review" &&
          response.result.entry.state === "live",
      });
    reset();
    const raw = await refresh(action, "", false);
    const reply = campaignReply.safeParse(raw).data;
    const ok = reply && intended(action, reply.result);
    const reason = workspaceError.safeParse(raw).data?.error;
    // Authority can change before the server reads a prior receipt.
    const unresolvedCheck =
      pending?.action.decisionId === action.decisionId && reason !== "conflict";
    const uncertain =
      !ok && (!reason || reason === "session" || reason === "unavailable" || unresolvedCheck);
    if (writes && !uncertain) remember(undefined);
    if (writes) setSelected([]);
    if (ok && action.task.kind === "list") {
      const after = action.task.after;
      setListed(true);
      setPages((prior) =>
        !after
          ? []
          : prior.includes(after)
            ? prior.slice(0, prior.indexOf(after) + 1)
            : [...prior, after],
      );
    }
    if (ok && reply.result.kind === "list") {
      setDraftPrices(reply.result.monthlyPrices);
      if (create) {
        setEditing(true);
        return;
      }
    }
    if (ok && reply.result.kind === "review") setDraftPrices(reply.result.entry.monthlyPrices);
    if (ok) setResponse(reply);
    else setError(actionError(action.task, reason, uncertain));
  }
  const run = (task: Task, create = false) => {
    if (!why || !resource) return;
    if (
      ["list", "review", "report"].includes(task.kind) &&
      desk.current &&
      !mayLeave(tr, desk.current)
    )
      return;
    if (task.kind === "review") origin.current = task.id;
    if (task.kind === "report") origin.current = "";
    if (task.kind === "list")
      returning.current =
        !!response &&
        ["review", "report"].includes(response.result.kind) &&
        task.after === pages.at(-1);
    const action: CampaignAction = {
      action: "campaign",
      decisionId: crypto.randomUUID(),
      actor: user.actor,
      resource: resource.id,
      revision: user.revision,
      reason: why,
      task,
    };
    void execute(action, create);
  };
  const value = response?.result;
  return (
    <section className="campaign-desk" ref={desk}>
      <h2 tabIndex={-1} ref={target}>
        {t("Campaigns · simulation", "Kampanyalar · simülasyon")}
      </h2>
      <output>{busy ? t("Updating campaigns…", "Kampanyalar güncelleniyor…") : ""}</output>
      {!why && (!pending || reportingOnly) && (
        <small>
          {t("Select a reason above to continue.", "Devam etmek için yukarıdan bir gerekçe seçin.")}
        </small>
      )}
      {pending && (
        <>
          {permitted && (
            <>
              <Submitted task={pending.action.task} tr={tr} />
              <p>
                {t("Original reason", "İlk gerekçe")} · {reasonLabel(pending.action.reason, tr)}
              </p>
              {why !== pending.action.reason && (
                <p>
                  {t(
                    "Select the original reason above to retry.",
                    "Yeniden denemek için yukarıdan ilk gerekçeyi seçin.",
                  )}
                </p>
              )}
            </>
          )}
          {!busy && (
            <p role="alert">
              {!reportingOnly && error === "unavailable"
                ? t(
                    "No confirmation received. Review the original action before retrying.",
                    "Onay alınamadı. Yeniden denemeden önce ilk işlemi inceleyin.",
                  )
                : t(
                    "Unconfirmed action. Review the original action before retrying.",
                    "İşlem doğrulanamadı. Yeniden denemeden önce ilk işlemi inceleyin.",
                  )}
            </p>
          )}
          {permitted && !busy && (
            <p>
              {pending.liveEdit
                ? t(
                    "If the draft was not saved, retrying will save it and pause this live offer.",
                    "Taslak kaydedilmediyse yeniden denediğinizde kaydedilecek ve kampanya yayından kalkacak.",
                  )
                : t(
                    "If the original action was not recorded, retrying will apply it now.",
                    "İlk işlem kaydedilmediyse yeniden denediğinizde uygulanacak.",
                  )}
            </p>
          )}
          {(!permitted || error === "denied") && (
            <p>
              {permitted
                ? t(
                    "The retry was refused. Check your permissions. The outcome is still unknown.",
                    "Yeniden deneme reddedildi. Yetkilerinizi kontrol edin. İşlemin sonucu hâlâ belirsiz.",
                  )
                : t(
                    "Your current permissions do not allow a retry. The outcome is still unknown.",
                    "Mevcut yetkileriniz yeniden denemeye izin vermiyor. İşlemin sonucu hâlâ belirsiz.",
                  )}
            </p>
          )}
          <button
            type="button"
            disabled={!retryAllowed}
            onClick={() => void execute(pending.action)}
          >
            {t("Retry campaign action", "Kampanya işlemini yeniden dene")}
          </button>
        </>
      )}
      {(!pending || reportingOnly) && (
        <>
          {error && <p role="alert">{deskError(error, tr)}</p>}
          <fieldset disabled={busy || !why}>
            <legend>{t("Campaign tools", "Kampanya araçları")}</legend>
            <div className="actions">
              {listed && value?.kind !== "list" && (
                <button type="button" onClick={() => run({ kind: "list", after: pages.at(-1) })}>
                  {t("Return to list", "Listeye dön")} · {pages.length + 1}
                </button>
              )}
              <button type="button" onClick={() => run({ kind: "list" })}>
                {error
                  ? t("Reload list", "Listeyi yenile")
                  : t("List campaigns", "Kampanyaları listele")}
              </button>
              {rights.includes("campaign.edit") && (
                <button
                  type="button"
                  aria-expanded={editing}
                  aria-controls={editing ? "campaign-draft" : undefined}
                  onClick={() => {
                    if (!editing && !draftPrices) return run({ kind: "list" }, true);
                    if (!editing && desk.current && !mayLeave(tr, desk.current)) return;
                    reset();
                    setEditing(!editing);
                  }}
                >
                  {editing
                    ? t("Discard draft", "Taslağı iptal et")
                    : t("Create campaign", "Kampanya oluştur")}
                </button>
              )}
            </div>
            {editing && rights.includes("campaign.edit") && (
              <Draft
                entry={undefined}
                monthly={draftPrices}
                tr={tr}
                save={(terms) =>
                  run({ kind: "draft", terms, expected: 0, id: crypto.randomUUID() })
                }
              />
            )}
            {rights.includes("report") && !editing && (
              <p className="campaign-selection" role="status">
                {t("Selected campaigns", "Seçili kampanyalar")} · {selected.length} / 20
              </p>
            )}
            {value?.kind === "list" && (
              <>
                <div className="actions">
                  <strong>
                    {t("Page", "Sayfa")} {pages.length + 1}
                  </strong>
                  {pages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => run({ kind: "list", after: pages.at(-2) })}
                    >
                      {t("Previous campaigns", "Önceki kampanyalar")}
                    </button>
                  )}
                </div>
                <CampaignList
                  key={response?.decisionId}
                  list={value}
                  selected={selected}
                  setSelected={setSelected}
                  tr={tr}
                  rights={rights}
                  run={run}
                  expense={(row) => {
                    if (expense !== row && desk.current && !mayLeave(tr, desk.current)) return;
                    setExpense(expense === row ? undefined : row);
                  }}
                  active={expense}
                />
              </>
            )}
            {value?.kind === "review" && response && (
              <Review
                key={response.decisionId}
                entry={value.entry}
                decisionId={response.decisionId}
                tr={tr}
                rights={rights}
                run={run}
              />
            )}
            {value?.kind === "report" && (
              <>
                <p>
                  {value.ids
                    .map((id) =>
                      campaignLabel(selected.find((item) => item.id === id) ?? { id }, tr),
                    )
                    .join(", ")}
                </p>
                <Report tr={tr} report={value.report} />
              </>
            )}
            {value?.kind === "recorded" && (
              <p>
                <output>
                  {t("Campaign action recorded.", "Kampanya işlemi kaydedildi.")} · {value.id} · #
                  {value.revision}
                </output>
              </p>
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}
