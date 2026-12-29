import { type Desk, freshnessMs, picks as priorities } from "@portal/contracts/catalog";
import { localize } from "@portal/ui/localize";
import { useEffect, useState } from "react";
import type { DeskProps } from "./catalog.tsx";

type Report = NonNullable<Desk["publication"]>;
const descriptions: Record<string, string> = {
  paid: "Paid plans",
  portal: "Customer Portal",
  cli: "CLI",
  gateway: "Gateway",
  detail: "Model details",
  catalog: "Catalog",
  families: "Model families",
  search: "Search",
  count: "Model count",
  stale: "Out of date",
  missing: "Not checked",
  unpublished: "No active release",
  unexpected: "Unexpected fields",
  stream: "Streaming unsupported",
  definition: "Definition mismatch",
  excluded: "Data restriction",
  quota: "Insufficient quota",
  qualified: "Eligible",
  expired: "Expired",
  locality: "Region or data class",
  commercial: "Commercial rights missing",
  pricing: "Pricing unavailable",
  training: "Training terms",
  cache: "Cache measurement",
  accounting: "Usage accounting",
  retention: "Retention policy",
  subprocessors: "Subprocessors",
  approved: "Approval required",
  residency: "Data residency",
  features: "Required features",
  disclosure: "Disclosure",
  pilot: "Pilot eligibility",
  metered: "Metering",
  dpa: "Data processing agreement",
  alternate: "Alternate only",
  scheduled: "Scheduled",
  ambiguous: "Multiple primary routes",
};
const comparisons: Record<string, string> = {
  paid: "Ücretli planlar",
  unexpected: "Beklenmeyen alanlar",
  missing: "Ölçüm yok",
  stale: "Güncel değil",
  catalog: "Katalog",
  portal: "Portal",
  cli: "CLI",
  gateway: "Ağ geçidi",
  detail: "Ayrıntı",
  search: "Arama",
  families: "Aileler",
  count: "Sayı",
  unpublished: "Yayın yok",
};
const reasons: Record<string, string> = {
  alternate: "Yalnızca alternatif",
  scheduled: "Planlandı",
  ambiguous: "Birden çok birincil dağıtım",
  stream: "Akış desteklenmiyor",
  definition: "Teknik tanım uyuşmuyor",
  excluded: "Veri kısıtı",
  quota: "Kota",
  qualified: "Uygun",
  expired: "Süresi dolmuş",
  missing: "Kanıt bekliyor",
  locality: "Bölge",
  commercial: "Ticari hak yok",
  pricing: "Fiyat",
  training: "Eğitim şartı",
  cache: "Önbellek",
  accounting: "Kullanım muhasebesi",
  retention: "Saklama",
  subprocessors: "Alt işleyenler",
  approved: "Onay",
  residency: "Veri konumu",
  features: "Özellikler",
  disclosure: "Bilgilendirme",
  pilot: "Pilot kapsamı",
  metered: "Ölçüm",
  dpa: "Veri işleme sözleşmesi",
};
type Props = DeskProps & Readonly<{ report: Report }>;
export function Publication({ data, elapsed, busy, tr, send, report: r }: Props) {
  const [expired, setExpired] = useState<Report>();
  const lifetime = Math.min(data.checked + freshnessMs, r.validUntil) - r.observedAt;
  useEffect(() => {
    const remaining = lifetime - elapsed();
    if (remaining <= 0 || remaining > freshnessMs) return;
    const timer = setTimeout(() => setExpired(r), remaining);
    return () => clearTimeout(timer);
  }, [elapsed, lifetime, r]);
  const current = r.fresh && expired !== r && elapsed() < lifetime;
  const describe = (key: string) =>
    (tr ? comparisons : descriptions)[key] ?? localize(tr, "Check required", "Kontrol gerekli");
  const eligible = r.eligible.length === 1 ? "eligible model" : "eligible models";
  const match = localize(tr, "Match", "Uyumlu");
  const ready = current && !r.waiting && data.status !== "pending" && data.status !== "rejected";
  return (
    <>
      <div className="publication-state">
        <strong>
          {localize(tr, "Active release", "Etkin yayın")} · {r.release || "—"}
        </strong>
        {data.publish && (
          <span>
            {localize(tr, "Staged changes", "Hazırlanan değişiklikler")} ·{" "}
            {r.staged
              ? current && r.canPromote && ready
                ? localize(tr, "Ready for activation", "Etkinleştirmeye hazır")
                : localize(tr, "On hold", "Beklemede")
              : localize(tr, "None", "Yok")}
          </span>
        )}
      </div>
      <h2>
        {localize(tr, "Private release", "Özel yayın")} · {r.release || "—"}
      </h2>
      <p>
        {localize(tr, "Policy revision", "Politika sürümü")} {r.policy} · {r.eligible.length}{" "}
        {tr ? "uygun model" : eligible}
      </p>
      {!current && (
        <p role="alert" className="warn">
          {localize(
            tr,
            "Refresh this view for current checks.",
            "Güncel kontroller için görünümü yenileyin.",
          )}
        </p>
      )}
      {!data.publish && (
        <p>
          {localize(
            tr,
            "Publishing and access changes require publish permission.",
            "Yayın ve erişim yönetimi için yayınlama yetkisi gerekir.",
          )}
        </p>
      )}
      <p className={r.mismatch.length ? "warn" : undefined}>
        <output>
          {localize(tr, "Reader comparison", "Okuyucu kontrolü")} ·{" "}
          {r.compared
            ? new Date(r.compared).toLocaleString(localize(tr, "en-US", "tr-TR"), {
                timeZone: "UTC",
                dateStyle: "medium",
                timeStyle: "long",
              })
            : "—"}{" "}
          · {r.mismatch.length ? r.mismatch.map(describe).join(", ") : match}
        </output>
      </p>
      {r.waiting && (
        <p>
          <output>
            {localize(
              tr,
              "Display correction awaiting verification.",
              "Ad düzeltmesi doğrulama bekliyor.",
            )}
          </output>
        </p>
      )}
      {data.publish && r.staged && (
        <>
          <p>
            <output>
              {localize(tr, "Staged comparison", "Yayın öncesi kontrol")} ·{" "}
              {r.preflight.length ? r.preflight.map(describe).join(", ") : match}
            </output>
          </p>
          {(!r.canPromote || !current) && (
            <p role="alert" className="warn">
              {localize(
                tr,
                "Release on hold. Refresh missing or stale checks and resolve any differences.",
                "Yayın beklemede. Eksik veya eski kontrolleri yenileyin ve varsa uyuşmazlıkları giderin.",
              )}
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => send({ kind: "discard" })}>
            {localize(tr, "Discard stage", "Taslağı kaldır")}
          </button>
        </>
      )}
      {r.rolledBack && (
        <p>
          {localize(
            tr,
            "Previous choices restored as a new release.",
            "Önceki seçimler yeni bir sürüm olarak geri yüklendi.",
          )}
        </p>
      )}
      <Deployments tr={tr} report={r} />
      {data.publish && ready && <Editor data={data} busy={busy} tr={tr} send={send} report={r} />}
    </>
  );
}

function Deployments({ tr, report: r }: Pick<Props, "tr" | "report">) {
  const route = tr ? ["Alternatif", "Birincil"] : ["Alternate", "Primary"];
  const format = (time: number) =>
    new Date(time).toLocaleString(tr ? "tr-TR" : "en-US", {
      dateStyle: "medium",
      timeStyle: "long",
      timeZone: "UTC",
    });
  const [model, setModel] = useState("");
  const [reason, setReason] = useState("");
  const label = (key: string) =>
    (tr ? reasons : descriptions)[key] ?? localize(tr, "Check required", "Kontrol gerekli");
  const entries = r.entries.filter(
    (e) => (!model || model === e.model) && (!reason || reason === e.reason),
  );

  return (
    <details>
      <summary>
        {localize(tr, "Deployment reviews", "Dağıtım incelemeleri")} ({r.entries.length})
      </summary>
      <div className="catalog-columns">
        <label>
          {localize(tr, "Deployment model", "Dağıtım modeli")}
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">{localize(tr, "All models", "Tüm modeller")}</option>
            {[...new Set(r.entries.map((e) => e.model))].map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
        <label>
          {localize(tr, "Deployment status", "Dağıtım durumu")}
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">{localize(tr, "All results", "Tüm sonuçlar")}</option>
            {[...new Set(r.entries.map((e) => e.reason))].map((key) => (
              <option key={key} value={key}>
                {label(key)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <output>
        {entries.length} / {r.entries.length}
      </output>
      {(model || reason) && (
        <button
          type="button"
          onClick={() => {
            setModel("");
            setReason("");
          }}
        >
          {localize(tr, "Clear deployment filters", "Dağıtım filtrelerini temizle")}
        </button>
      )}
      {entries.map((e) => (
        <div key={`${e.family}:${e.model}:${e.deployment}`} className="catalog-change">
          <strong>
            {e.family} · {e.model}
          </strong>{" "}
          ·{" "}
          {(tr ? reasons : descriptions)[e.reason] ??
            localize(tr, "Check required", "Kontrol gerekli")}
          <p>
            {localize(tr, "Developer", "Geliştirici")} {e.developer} ·{" "}
            {localize(tr, "Host", "Barındırma")} {e.host} · {e.deployment}
          </p>
          {e.evidence && (
            <p>
              {e.evidence.region.toUpperCase()} · {localize(tr, "Evidence", "Kanıt")}{" "}
              {e.evidence.proof} · {localize(tr, "Price revision", "Fiyat sürümü")}{" "}
              {e.evidence.rate ?? "—"} · {route[Number(e.evidence.primary)]}{" "}
              {e.evidence.economical && "· Free"}
            </p>
          )}
          <small>
            {e.owner} · {format(e.at)} · {localize(tr, "Retest", "Tekrar inceleme")}{" "}
            {format(e.retest)}
          </small>
        </div>
      ))}
    </details>
  );
}
function Editor({ data, busy, tr, send, report: r }: Omit<Props, "elapsed">) {
  const original = r.staged ?? r.selected;
  const [chosen, setChosen] = useState(() =>
    r.economical.filter((id) => !original || original.included.includes(id)),
  );
  const included = chosen.filter((id) => r.economical.includes(id));
  const [picks, setPicks] = useState({
    free: original?.free ?? ["", "", ""],
    paid: original?.paid ?? ["", "", ""],
  });
  const names = (id: string) => data.models.find((m) => m.id === id)?.name ?? id;
  const identify = (id: string) => `${names(id)} (${id})`;
  const developers = new Set(
    data.models.filter((m) => included.includes(m.id)).map((m) => m.developer),
  ).size;
  const variant = (id: string) => data.models.find((m) => m.id === id)?.variant;
  function issue(group: "free" | "paid", i: number) {
    const choices = picks[group];
    const value = choices[i];
    const list = group === "free" ? included : r.eligible;
    if (!value || !list.includes(value) || !variant(value))
      return localize(tr, "Choose an eligible model.", "Uygun bir model seçin.");
    if (choices.slice(0, i).some((id) => variant(id) === variant(value)))
      return localize(
        tr,
        "This model is already selected in this group.",
        "Bu model aynı grupta zaten seçili.",
      );
    return undefined;
  }
  const valid =
    developers >= 2 &&
    (["free", "paid"] as const).every((group) => priorities.every((_, i) => !issue(group, i)));
  const initial = r.economical.filter((id) => !original || original.included.includes(id));
  const dirty =
    initial.length !== included.length ||
    initial.some((id) => !included.includes(id)) ||
    (["free", "paid"] as const).some((group) =>
      picks[group].some((id, i) => id !== (original?.[group][i] ?? "")),
    );
  const paid = localize(tr, "Paid", "Ücretli");
  const allPaid = localize(tr, "All paid plans", "Tüm ücretli planlar");
  const labels = tr
    ? { speed: "Hız", everyday: "Günlük işler", complex: "Karmaşık işler" }
    : { speed: "Speed", everyday: "Everyday", complex: "Complex work" };
  const tasks = priorities.map((key) => labels[key]);
  return (
    <>
      {r.staged && (
        <fieldset>
          <legend>{localize(tr, "Release review", "Yayın öncesi kontrol")}</legend>
          <p>
            {localize(tr, "Current paid inventory", "Mevcut ücretli modeller")} ·{" "}
            {r.activePaid.map(identify).join(", ") || "—"}
          </p>
          <p>
            {localize(tr, "Staged paid inventory", "Hazırlanan ücretli modeller")} ·{" "}
            {r.stagedPaid.map(identify).join(", ")}
          </p>
          <p>
            Free · {r.selected?.included.map(identify).join(", ") || "—"} →{" "}
            {r.staged.included.map(identify).join(", ")}
          </p>
          {(["free", "paid"] as const).map((group) => (
            <div key={group}>
              <strong>{group === "free" ? "Free" : paid}</strong>
              {tasks.map((label, i) => {
                const old = r.selected?.[group][i],
                  next = r.staged?.[group][i];
                return (
                  <p key={label}>
                    {label} · {old ? identify(old) : "—"} → {next && identify(next)}
                  </p>
                );
              })}
            </div>
          ))}
          <button
            className="primary"
            type="button"
            disabled={busy || !r.canPromote}
            onClick={() => send({ kind: "promote" })}
          >
            {localize(tr, "Activate private release", "Özel sürümü etkinleştir")}
          </button>
        </fieldset>
      )}
      <details data-unsaved={dirty}>
        <summary>{localize(tr, "Edit recommendations", "Önerileri düzenle")}</summary>
        <fieldset disabled={busy}>
          <legend>Free · {localize(tr, "Included", "Dahil olanlar")}</legend>
          {r.economical.map((id) => (
            <label key={id} className="permission">
              <input
                type="checkbox"
                checked={included.includes(id)}
                onChange={() =>
                  setChosen(
                    included.includes(id) ? included.filter((i) => i !== id) : [...included, id],
                  )
                }
              />
              {names(id)}
            </label>
          ))}
        </fieldset>
        <div className="catalog-columns">
          {(["free", "paid"] as const).map((key) => (
            <fieldset key={key} disabled={busy}>
              <legend>{key === "free" ? "Free" : allPaid}</legend>
              {tasks.map((task, i) => {
                const list = key === "free" ? included : r.eligible;
                const id = picks[key][i] ?? "";
                const problem = issue(key, i);
                const description = `choice-${key}-${i}`;
                return (
                  <label key={task}>
                    {task}
                    <select
                      aria-invalid={!!problem}
                      aria-describedby={description}
                      value={list.includes(id) ? id : ""}
                      onChange={(e) =>
                        setPicks({
                          ...picks,
                          [key]: picks[key].map((prior, k) => (k === i ? e.target.value : prior)),
                        })
                      }
                    >
                      <option value="">{localize(tr, "Choose a model", "Model seçin")}</option>
                      {list.map((m) => (
                        <option key={m} value={m}>
                          {names(m)}
                        </option>
                      ))}
                    </select>
                    <small id={description} className={problem ? "warn" : undefined}>
                      {problem ?? identify(id)}
                    </small>
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
        {developers < 2 && (
          <p role="alert">
            {localize(
              tr,
              "Include at least two developers in Free.",
              "Free için en az iki geliştirici seçin.",
            )}
          </p>
        )}
        <button
          type="button"
          disabled={!valid || busy}
          onClick={() => send({ kind: "stage", selection: { ...picks, included } })}
        >
          {localize(tr, "Stage release", "Yayını hazırla")}
        </button>
      </details>
      {r.restore && (
        <>
          <p>
            {localize(
              tr,
              "Stage previous choices for review under current restrictions before activating.",
              "Önceki seçimler etkinleştirilmeden önce güncel kısıtlarla yeniden kontrol edilir.",
            )}
          </p>
          <button type="button" disabled={busy} onClick={() => send({ kind: "restore" })}>
            {localize(tr, "Stage previous choices", "Önceki seçimleri hazırla")}
          </button>
        </>
      )}
    </>
  );
}
