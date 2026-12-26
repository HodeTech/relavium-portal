import type { Decision, Desk, Technical } from "@portal/contracts/catalog";
import { localize } from "@portal/ui/localize";
import { Publication } from "./publication.tsx";
import "./catalog.css";

const labels = {
  id: ["ID", "Kimlik"],
  family: ["Family", "Aile"],
  developer: ["Developer", "Geliştirici"],
  name: ["Name", "Ad"],
  variant: ["Variant", "Varyant"],
  context: ["Context", "Bağlam"],
  output: ["Output", "Çıktı"],
  tools: ["Tools", "Araçlar"],
  reasoning: ["Reasoning", "Akıl yürütme"],
  cache: ["Caching", "Önbellek"],
  media: ["Media", "Medya"],
  stream: ["Streaming", "Akış"],
  withdrawn: ["Withdrawn", "Geri çekildi"],
  evidence: ["Evidence", "Kanıt"],
  addition: ["New model", "Yeni model"],
  restriction: ["Stricter limits", "Daha sıkı sınırlar"],
  behavior: ["Technical change", "Teknik değişiklik"],
  display: ["Display", "Görünüm"],
  withdrawal: ["Withdrawal", "Geri çekme"],
  pending: ["Needs review", "İnceleme bekliyor"],
  automatic: ["Display updated", "Görünüm güncellendi"],
  approved: ["Approved", "Onaylandı"],
  rejected: ["Rejected", "Reddedildi"],
};
function Diff({
  before,
  after,
  tr,
}: Readonly<{ before: Technical | null; after: Technical | null; tr: boolean }>) {
  const format = (v: string | number | boolean | undefined) => {
    if (typeof v === "number") return v.toLocaleString(tr ? "tr-TR" : "en-US");
    if (v === true) return localize(tr, "Yes", "Evet");
    if (v === false) return localize(tr, "No", "Hayır");
    return v ?? "—";
  };
  return (
    <dl>
      {Object.keys({ ...before, ...after }).map((key) => {
        const field = key as keyof Technical;
        if (before?.[field] === after?.[field]) return null;
        return (
          <div key={key}>
            <dt>{labels[field][tr ? 1 : 0]}</dt>
            <dd>
              {format(before?.[field])} → <strong>{format(after?.[field])}</strong>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
export type DeskProps = Readonly<{
  data: Desk;
  elapsed: () => number;
  tr: boolean;
  busy: boolean;
  send: (decision: Decision) => void;
}>;
export function Catalog({
  data,
  elapsed,
  tr,
  busy,
  send,
  scope,
  needsReason,
}: DeskProps & { scope: string; needsReason: boolean }) {
  const index = tr ? 1 : 0;
  const date = (at: number) => new Date(at).toLocaleString(tr ? "tr-TR" : "en-US");
  return (
    <div className="catalog-desk">
      <h2>{localize(tr, "Model review", "Model incelemesi")}</h2>
      <p>
        <strong>
          {localize(tr, "Action scope", "İşlem kapsamı")} · {scope}
        </strong>{" "}
        · {data.resource}
      </p>
      {needsReason && (
        <p>
          {localize(
            tr,
            "Select a reason above to enable actions.",
            "İşlem yapmak için yukarıdan bir gerekçe seçin.",
          )}
        </p>
      )}
      <p>
        {localize(tr, "Private rehearsal · Source", "Özel deneme · Kaynak")} {data.source} ·{" "}
        {labels[data.status][index]}
      </p>
      <p>
        {localize(tr, "Last approved revision", "Son onaylanan sürüm")} {data.approved || "—"} ·{" "}
        {localize(tr, "Last action", "Son işlem")} {date(data.effective)}
      </p>
      <p>
        {localize(tr, "Last checked", "Son kontrol")} {date(data.checked)} ·{" "}
        {localize(tr, "Total missed notifications", "Toplam kaçırılan bildirim")} {data.missed}
      </p>
      {data.withdrawn.length > 0 && (
        <p className="warn">
          {localize(tr, "Withdrawn", "Geri çekilenler")} · {data.withdrawn.join(", ")}
        </p>
      )}
      {data.suspended.length > 0 && (
        <p className="warn">
          {localize(tr, "Suspended", "Askıya alınanlar")} · {data.suspended.join(", ")}
        </p>
      )}
      {data.recheck && (
        <p className="warn">
          {localize(
            tr,
            "Review conditions changed. Review the same technical revision again.",
            "İnceleme koşulları değişti. Aynı teknik sürümü yeniden inceleyin.",
          )}
        </p>
      )}
      {data.recheck &&
        data.models.map((m) => (
          <details key={m.id}>
            <summary>
              {m.name} · {m.id}
            </summary>
            <Diff before={null} after={m} tr={tr} />
          </details>
        ))}
      {data.changes.map((change) => (
        <div key={change.id} className="catalog-change">
          <strong>
            {change.after?.name ?? change.before?.name} · {change.id}
          </strong>{" "}
          · {labels[change.kind][index]}
          <Diff before={change.before} after={change.after} tr={tr} />
        </div>
      ))}
      {data.limits
        .filter((m) => !data.withdrawn.includes(m.id) && !data.suspended.includes(m.id))
        .map((limit) => (
          <p key={limit.id}>
            <small>
              {data.models.find((m) => m.id === limit.id)?.name ?? limit.name} ·{" "}
              {localize(
                tr,
                "Safety ceiling (context / output)",
                "Güvenli üst sınır (bağlam / çıktı)",
              )}{" "}
              · {limit.context.toLocaleString(tr ? "tr-TR" : "en-US")} /{" "}
              {limit.output.toLocaleString(tr ? "tr-TR" : "en-US")}
            </small>
          </p>
        ))}
      {data.review && data.status === "pending" && (
        <>
          <p>
            {localize(
              tr,
              "Lower limits and withdrawals apply immediately. Approval covers only this version.",
              "Azaltılan sınırlar ve geri çekmeler hemen uygulanır. Onay yalnızca bu sürümü kapsar.",
            )}
          </p>
          <div className="actions">
            <button
              className="primary"
              type="button"
              disabled={busy}
              onClick={() => send({ kind: "approve" })}
            >
              {tr ? `${data.source}. sürümü onayla` : `Approve revision ${data.source}`}
            </button>
            <button type="button" disabled={busy} onClick={() => send({ kind: "reject" })}>
              {localize(tr, "Reject", "Reddet")}
            </button>
          </div>
        </>
      )}
      {data.publication && (
        <Publication
          key={data.version}
          elapsed={elapsed}
          data={data}
          busy={busy}
          send={send}
          tr={tr}
          report={data.publication}
        />
      )}
      {data.publish && (
        <details>
          <summary>{localize(tr, "Manage model access", "Model erişimini yönet")}</summary>
          {data.models
            .filter((m) => !data.withdrawn.includes(m.id))
            .map((model) => {
              const suspended = data.suspended.includes(model.id);
              const action = (suspended ? ["Resume", "Askıyı kaldır"] : ["Suspend", "Askıya al"])[
                index
              ];
              return (
                <div className="actions" key={model.id}>
                  <span>{model.name}</span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${action} ${model.name}`}
                    onClick={() => send({ kind: suspended ? "resume" : "suspend", id: model.id })}
                  >
                    {action}
                  </button>
                </div>
              );
            })}
        </details>
      )}
    </div>
  );
}
