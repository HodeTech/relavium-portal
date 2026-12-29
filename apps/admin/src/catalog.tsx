import type { Decision, Desk, Technical } from "@portal/contracts/catalog";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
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
  const date = (at: number) =>
    new Date(at).toLocaleString(tr ? "tr-TR" : "en-US", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "long",
    });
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
      <div className="catalog-restrictions">
        <h3>{localize(tr, "Active restrictions", "Geçerli kısıtlamalar")}</h3>
        {!data.withdrawn.length && !data.suspended.length && (
          <p>
            {localize(
              tr,
              "No withdrawals or suspensions.",
              "Geri çekilen veya askıya alınan model yok.",
            )}
          </p>
        )}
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
        <details>
          <summary>{localize(tr, "Effective ceilings", "Geçerli üst sınırlar")}</summary>{" "}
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
        </details>
      </div>
      <h3>{localize(tr, "Technical source", "Teknik kaynak")}</h3>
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
        <Access
          key={`${data.resource}/${data.version}`}
          data={data}
          tr={tr}
          busy={busy}
          send={send}
        />
      )}
    </div>
  );
}

function Access({ data, tr, busy, send }: Omit<DeskProps, "elapsed">) {
  const [selected, setSelected] = useState<{ id: string; suspended: boolean }>();
  const origin = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const t = (en: string, local: string) => localize(tr, en, local);
  const rows = data.models.filter((m) => !data.withdrawn.includes(m.id));
  const active = rows.find(
    (m) => m.id === selected?.id && data.suspended.includes(m.id) === selected.suspended,
  );
  useLayoutEffect(() => {
    if (active) cancel.current?.focus();
    else origin.current?.focus();
  }, [active]);
  return (
    <details
      className="model-access"
      onToggle={(e) => {
        if (!e.currentTarget.open) setSelected(undefined);
      }}
    >
      <summary>{t("Manage model access", "Model erişimini yönet")}</summary>
      <p>
        {t(
          "Changes apply immediately and are separate from release approval.",
          "Değişiklikler hemen uygulanır ve yayın onayından bağımsızdır.",
        )}
      </p>
      {rows.map((model) => {
        const suspended = data.suspended.includes(model.id);
        const action = suspended ? t("Resume", "Askıyı kaldır") : t("Suspend", "Askıya al");
        return (
          <div key={model.id} className="catalog-change">
            <div className="actions">
              <span>
                {model.name} · {model.id}
              </span>
              <button
                type="button"
                disabled={busy}
                aria-expanded={active === model}
                aria-label={`${action} ${model.name}`}
                onClick={(e) => {
                  origin.current = e.currentTarget;
                  setSelected({ id: model.id, suspended });
                }}
              >
                {action}
              </button>
            </div>
            {active === model && (
              <div data-unsaved="true">
                <p id="change-effect">
                  <strong>
                    {action} · {model.name} · {model.id}
                  </strong>
                  <br />
                  {suspended
                    ? t(
                        "Remove the suspension now. The release, eligibility and safety checks still apply.",
                        "Askı şimdi kalkar. Yayın, uygunluk ve güvenlik kontrolleri sürer.",
                      )
                    : t(
                        "Block new Managed requests for this model now. Other models stay unchanged.",
                        "Bu model için yeni Managed isteklerini şimdi engelleyin. Diğer modeller değişmez.",
                      )}
                </p>
                <div className="actions">
                  <button
                    type="button"
                    ref={cancel}
                    aria-describedby="change-effect"
                    disabled={busy}
                    onClick={() => setSelected(undefined)}
                  >
                    {t("Cancel access change", "Erişim değişikliğinden vazgeç")}
                  </button>
                  <button
                    className="primary"
                    type="button"
                    disabled={busy}
                    onClick={() => send({ kind: suspended ? "resume" : "suspend", id: model.id })}
                  >
                    {suspended
                      ? t("Confirm resumption", "Askıyı kaldırmayı onayla")
                      : t("Confirm suspension", "Askıya almayı onayla")}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </details>
  );
}
