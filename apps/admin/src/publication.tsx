import { type Desk, freshnessMs, picks as priorities } from "@portal/contracts/catalog";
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
    (tr ? comparisons : descriptions)[key] ?? (tr ? "Kontrol gerekli" : "Check required");
  const eligible = r.eligible.length === 1 ? "eligible model" : "eligible models";
  const match = tr ? "Uyumlu" : "Match";
  const ready = current && !r.waiting && data.status !== "pending" && data.status !== "rejected";
  return (
    <>
      <h2>
        {tr ? "Özel yayın" : "Private release"} · {r.release || "—"}
      </h2>
      <p>
        {tr ? "Politika sürümü" : "Policy revision"} {r.policy} · {r.eligible.length}{" "}
        {tr ? "uygun model" : eligible}
      </p>
      {!current && (
        <p role="alert" className="warn">
          {tr
            ? "Güncel kontroller için görünümü yenileyin."
            : "Refresh this view for current checks."}
        </p>
      )}
      {!data.publish && (
        <p>
          {tr
            ? "Yayın ve erişim yönetimi için yayınlama yetkisi gerekir."
            : "Publishing and access changes require publish permission."}
        </p>
      )}
      <p className={r.mismatch.length ? "warn" : undefined}>
        <output>
          {tr ? "Okuyucu kontrolü" : "Reader comparison"} ·{" "}
          {r.compared ? new Date(r.compared).toLocaleString(tr ? "tr-TR" : "en-US") : "—"} ·{" "}
          {r.mismatch.length ? r.mismatch.map(describe).join(", ") : match}
        </output>
      </p>
      {r.waiting && (
        <p>
          <output>
            {tr ? "Ad düzeltmesi doğrulama bekliyor." : "Display correction awaiting verification."}
          </output>
        </p>
      )}
      {r.staged && (
        <>
          <p>
            <output>
              {tr ? "Yayın öncesi kontrol" : "Staged comparison"} ·{" "}
              {r.preflight.length ? r.preflight.map(describe).join(", ") : match}
            </output>
          </p>
          {(!r.canPromote || !current) && (
            <p role="alert" className="warn">
              {tr
                ? "Yayın beklemede. Eksik veya eski kontrolleri yenileyin ve varsa uyuşmazlıkları giderin."
                : "Release on hold. Refresh missing or stale checks and resolve any differences."}
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => send({ kind: "discard" })}>
            {tr ? "Taslağı kaldır" : "Discard stage"}
          </button>
        </>
      )}
      {r.rolledBack && (
        <p>
          {tr
            ? "Önceki seçimler yeni bir sürüm olarak geri yüklendi."
            : "Previous choices restored as a new release."}
        </p>
      )}
      <Deployments tr={tr} report={r} />
      {data.publish && ready && <Editor data={data} busy={busy} tr={tr} send={send} report={r} />}
    </>
  );
}

function Deployments({ tr, report: r }: Pick<Props, "tr" | "report">) {
  const route = tr ? ["Alternatif", "Birincil"] : ["Alternate", "Primary"];
  const format = (time: number) => new Date(time).toLocaleDateString(tr ? "tr-TR" : "en-US");

  return (
    <details>
      <summary>
        {tr ? "Dağıtım incelemeleri" : "Deployment reviews"} ({r.entries.length})
      </summary>
      {r.entries.map((e) => (
        <div key={`${e.family}:${e.model}:${e.deployment}`} className="catalog-change">
          <strong>
            {e.family} · {e.model}
          </strong>{" "}
          · {(tr ? reasons : descriptions)[e.reason] ?? (tr ? "Kontrol gerekli" : "Check required")}
          <p>
            {tr ? "Geliştirici" : "Developer"} {e.developer} · {tr ? "Barındırma" : "Host"} {e.host}{" "}
            · {e.deployment}
          </p>
          {e.evidence && (
            <p>
              {e.evidence.region.toUpperCase()} · {tr ? "Kanıt" : "Evidence"} {e.evidence.proof} ·{" "}
              {tr ? "Fiyat sürümü" : "Price revision"} {e.evidence.rate ?? "—"} ·{" "}
              {route[Number(e.evidence.primary)]} {e.evidence.economical && "· Free"}
            </p>
          )}
          <small>
            {e.owner} · {format(e.at)} · {tr ? "Tekrar inceleme" : "Retest"} {format(e.retest)}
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
  const valid =
    (["free", "paid"] as const).every((key) => {
      const choices = picks[key];
      const list = key === "free" ? included : r.eligible;
      return (
        choices.every((id) => list.includes(id)) &&
        new Set(choices.map((id) => data.models.find((m) => m.id === id)?.variant)).size === 3
      );
    }) &&
    new Set(data.models.filter((m) => included.includes(m.id)).map((m) => m.developer)).size >= 2;

  const paid = tr ? "Ücretli" : "Paid";
  const allPaid = tr ? "Tüm ücretli planlar" : "All paid plans";
  const labels = tr
    ? { speed: "Hız", everyday: "Günlük işler", complex: "Karmaşık işler" }
    : { speed: "Speed", everyday: "Everyday", complex: "Complex work" };
  const tasks = priorities.map((key) => labels[key]);
  return (
    <>
      {r.staged && (
        <fieldset>
          <legend>{tr ? "Yayın öncesi kontrol" : "Release review"}</legend>
          <p>
            {tr ? "Mevcut ücretli modeller" : "Current paid inventory"} ·{" "}
            {r.activePaid.map(identify).join(", ") || "—"}
          </p>
          <p>
            {tr ? "Hazırlanan ücretli modeller" : "Staged paid inventory"} ·{" "}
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
            {tr ? "Özel sürümü etkinleştir" : "Activate private release"}
          </button>
        </fieldset>
      )}
      <details>
        <summary>{tr ? "Önerileri düzenle" : "Edit recommendations"}</summary>
        <fieldset disabled={busy}>
          <legend>Free · {tr ? "Dahil olanlar" : "Included"}</legend>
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
        {(["free", "paid"] as const).map((key) => (
          <fieldset key={key} disabled={busy}>
            <legend>{key === "free" ? "Free" : allPaid}</legend>
            {tasks.map((task, i) => {
              const list = key === "free" ? included : r.eligible;
              const id = picks[key][i] ?? "";
              return (
                <label key={task}>
                  {task}
                  <select
                    value={list.includes(id) ? id : ""}
                    onChange={(e) =>
                      setPicks({
                        ...picks,
                        [key]: picks[key].map((prior, k) => (k === i ? e.target.value : prior)),
                      })
                    }
                  >
                    <option value="">{tr ? "Model seçin" : "Choose a model"}</option>
                    {list.map((m) => (
                      <option key={m} value={m}>
                        {names(m)}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </fieldset>
        ))}
        {!valid && (
          <p>
            {tr
              ? "Free için en az iki geliştirici ve her grup için üç farklı model seçin."
              : "Include at least two developers in Free and three different models per group."}
          </p>
        )}
        <button
          type="button"
          disabled={!valid || busy}
          onClick={() => send({ kind: "stage", selection: { ...picks, included } })}
        >
          {tr ? "Yayını hazırla" : "Stage release"}
        </button>
      </details>
      {r.restore && (
        <>
          <p>
            {tr
              ? "Önceki seçimler etkinleştirilmeden önce güncel kısıtlarla yeniden kontrol edilir."
              : "Stage previous choices for review under current restrictions before activating."}
          </p>
          <button type="button" disabled={busy} onClick={() => send({ kind: "restore" })}>
            {tr ? "Önceki seçimleri hazırla" : "Stage previous choices"}
          </button>
        </>
      )}
    </>
  );
}
