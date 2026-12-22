import { type Desk, freshnessMs } from "@portal/contracts/catalog";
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
export function Publication({ data, busy, tr, send, report: r }: DeskProps & { report: Report }) {
  const original = r.staged ?? r.selected;
  const [chosen, setIncluded] = useState(() =>
    r.economical.filter((id) => !original || original.included.includes(id)),
  );
  const included = chosen.filter((id) => r.economical.includes(id));
  const [picks, setPicks] = useState({
    free: original?.free ?? ["", "", ""],
    paid: original?.paid ?? ["", "", ""],
  });
  const [tick, setTick] = useState(0);
  const now = Math.max(tick, Date.now());
  const deadline = Math.min(data.checked + freshnessMs, r.validUntil);
  useEffect(() => {
    const remaining = deadline - Date.now();
    if (remaining <= 0 || remaining > freshnessMs) return;
    const timer = setTimeout(() => setTick(deadline), remaining);
    return () => clearTimeout(timer);
  }, [deadline]);
  const current = r.fresh && data.checked <= now && now < deadline;
  const describe = (key: string) =>
    (tr ? comparisons : descriptions)[key] ?? (tr ? "Kontrol gerekli" : "Check required");
  const ready = current && !r.waiting && data.status !== "pending" && data.status !== "rejected";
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
  const format = (time: number) => new Date(time).toLocaleDateString(tr ? "tr-TR" : "en-US");
  return (
    <>
      <h2>
        {tr ? "Özel yayın" : "Private release"} · {r.release || "—"}
      </h2>
      <p>
        {tr ? "Politika sürümü" : "Policy revision"} {r.policy} · {r.eligible.length}{" "}
        {tr ? "uygun model" : r.eligible.length === 1 ? "eligible model" : "eligible models"}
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
      <p role="status" className={r.mismatch.length ? "warn" : undefined}>
        {tr ? "Okuyucu kontrolü" : "Reader comparison"} ·{" "}
        {r.compared ? new Date(r.compared).toLocaleString(tr ? "tr-TR" : "en-US") : "—"} ·{" "}
        {r.mismatch.length ? r.mismatch.map(describe).join(", ") : tr ? "Uyumlu" : "Match"}
      </p>
      {r.waiting && (
        <p role="status">
          {tr ? "Ad düzeltmesi doğrulama bekliyor." : "Display correction awaiting verification."}
        </p>
      )}
      {r.staged && (
        <>
          <p role="status">
            {tr ? "Yayın öncesi kontrol" : "Staged comparison"} ·{" "}
            {r.preflight.length ? r.preflight.map(describe).join(", ") : tr ? "Uyumlu" : "Match"}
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
      <details>
        <summary>
          {tr ? "Dağıtım incelemeleri" : "Deployment reviews"} ({r.entries.length})
        </summary>
        {r.entries.map((e) => (
          <div key={`${e.family}:${e.model}:${e.deployment}`} className="catalog-change">
            <strong>
              {e.family} · {e.model}
            </strong>{" "}
            ·{" "}
            {(tr ? reasons : descriptions)[e.reason] ?? (tr ? "Kontrol gerekli" : "Check required")}
            <p>
              {tr ? "Geliştirici" : "Developer"} {e.developer} · {tr ? "Barındırma" : "Host"}{" "}
              {e.host} · {e.deployment}
            </p>
            {e.evidence && (
              <p>
                {e.evidence.region.toUpperCase()} · {tr ? "Kanıt" : "Evidence"} {e.evidence.proof} ·{" "}
                {tr ? "Fiyat sürümü" : "Price revision"} {e.evidence.rate ?? "—"} ·{" "}
                {e.evidence.primary
                  ? tr
                    ? "Birincil"
                    : "Primary"
                  : tr
                    ? "Alternatif"
                    : "Alternate"}{" "}
                {e.evidence.economical && "· Free"}
              </p>
            )}
            <small>
              {e.owner} · {format(e.at)} · {tr ? "Tekrar inceleme" : "Retest"} {format(e.retest)}
            </small>
          </div>
        ))}
      </details>
      {data.publish && ready && (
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
                  <strong>{group === "free" ? "Free" : tr ? "Ücretli" : "Paid"}</strong>
                  {(tr
                    ? ["Hız", "Günlük işler", "Karmaşık işler"]
                    : ["Speed", "Everyday", "Complex work"]
                  ).map((label, i) => {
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
                      setIncluded(
                        included.includes(id)
                          ? included.filter((i) => i !== id)
                          : [...included, id],
                      )
                    }
                  />
                  {names(id)}
                </label>
              ))}
            </fieldset>
            {(["free", "paid"] as const).map((key) => (
              <fieldset key={key} disabled={busy}>
                <legend>
                  {key === "free" ? "Free" : tr ? "Tüm ücretli planlar" : "All paid plans"}
                </legend>
                {(tr
                  ? ["Hız", "Günlük işler", "Karmaşık işler"]
                  : ["Speed", "Everyday", "Complex work"]
                ).map((task, i) => {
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
      )}
    </>
  );
}
