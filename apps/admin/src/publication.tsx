import type { Desk } from "@portal/contracts/catalog";
import { useState } from "react";
import type { DeskProps } from "./catalog.tsx";

type Report = NonNullable<Desk["publication"]>;
const comparisons: Record<string, string> = {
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
  accounting: "Ölçüm",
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
  const [included, setIncluded] = useState(() =>
    r.economical.filter((id) => !original || original.included.includes(id)),
  );
  const [picks, setPicks] = useState({
    free: original?.free ?? ["", "", ""],
    paid: original?.paid ?? ["", "", ""],
  });
  const ready = r.fresh && data.status !== "pending" && data.status !== "rejected";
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
        {tr ? "Politika" : "Policy"} {r.policy} · {r.eligible.length}{" "}
        {tr ? "uygun model" : "eligible models"} · {tr ? "Bekleyen inceleme" : "Pending review"}{" "}
        {Number(data.status === "pending")}
      </p>
      {!r.fresh && <p className="warn">{tr ? "Kaynak güncel değil" : "Source is stale"}</p>}
      <p>
        {tr ? "Okuyucu kontrolü" : "Reader comparison"} ·{" "}
        {r.compared ? new Date(r.compared).toLocaleString(tr ? "tr-TR" : "en-US") : "—"} ·{" "}
        {r.mismatch.length
          ? r.mismatch.map((k) => (tr ? (comparisons[k] ?? k) : k)).join(", ")
          : tr
            ? "Uyumlu"
            : "Match"}
      </p>
      {r.waiting && (
        <p role="status">
          {tr ? "Ad düzeltmesi doğrulama bekliyor." : "Display correction awaiting verification."}
        </p>
      )}
      {r.staged && !r.canPromote && (
        <p className="warn">
          {tr
            ? "Yayın durduruldu. Uyuşmazlıkları giderin ve sürümü yeniden hazırlayın."
            : "Release on hold. Resolve discrepancies and stage again."}
        </p>
      )}
      {r.rolledBack && (
        <p>
          {tr
            ? "Önceki seçimler yeni sürümle geri alındı."
            : "Previous choices restored as a new release."}
        </p>
      )}
      <details>
        <summary>
          {tr ? "Dağıtım incelemeleri" : "Deployment reviews"} ({r.entries.length})
        </summary>
        {r.entries.map((e) => (
          <div key={e.family + e.deployment} className="catalog-change">
            <strong>
              {e.family} · {e.model}
            </strong>{" "}
            · {tr ? (reasons[e.reason] ?? e.reason) : e.reason}
            <p>
              {tr ? "Geliştirici" : "Developer"} {e.developer} · {tr ? "Barındırma" : "Host"}{" "}
              {e.host} · {e.deployment}
            </p>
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
            <button type="button" disabled={busy} onClick={() => send({ kind: "restore" })}>
              {tr ? "Önceki seçimleri hazırla" : "Stage previous choices"}
            </button>
          )}
        </>
      )}
    </>
  );
}
