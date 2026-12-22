import type { AccountInventory } from "@portal/contracts/catalog";
import { useEffect, useState } from "react";
import "./models.css";

const ranks = {
  speed: ["Speed", "Hız"],
  everyday: ["Everyday", "Günlük işler"],
  complex: ["Complex work", "Karmaşık işler"],
};
const capabilities = {
  tools: ["Tools", "Araçlar"],
  reasoning: ["Reasoning", "Akıl yürütme"],
  stream: ["Streaming", "Akış"],
  media: ["Media", "Medya"],
  cache: ["Caching", "Önbellek"],
};
export function Models({
  data,
  tr,
  refresh,
  skip,
  busy,
}: Readonly<{
  data: AccountInventory | undefined;
  tr: boolean;
  refresh: () => Promise<unknown>;
  skip: () => void;
  busy: boolean;
}>) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [included, setIncluded] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (invalid && !busy && !offline) {
      setInvalid(false);
      void refresh();
    }
  }, [invalid, busy, offline, refresh]);
  useEffect(() => {
    const invalidate = () => setInvalid(true);
    function check() {
      if (navigator.onLine && !document.hidden && !busy) void refresh();
    }
    function connectivity() {
      setOffline(!navigator.onLine);
      invalidate();
    }
    window.addEventListener("private-models", invalidate);
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    const timer = setInterval(() => {
      setNow(Date.now());
      check();
    }, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("private-models", invalidate);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, [refresh, busy]);
  const deadline = data ? Math.min(data.validUntil, data.checked + 300000) : 0;
  useEffect(() => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    const id = setTimeout(() => {
      setNow(Date.now());
      setInvalid(true);
    }, remaining);
    return () => clearTimeout(id);
  }, [deadline]);
  const age = data ? Math.max(0, Math.floor((now - data.checked) / 60000)) : 0;
  const fresh = data?.fresh && !offline && !invalid && !busy && Date.now() < deadline && age < 5;
  const index = tr ? 1 : 0;
  const number = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const offers =
    data?.offers.filter(
      (m) =>
        (!included || m.access === "included") &&
        [m.name, m.family, m.developer, m.id].some((s) =>
          s.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    ) ?? [];
  return (
    <section className="model-list">
      <p>
        {tr
          ? "Modelleri keşfedin. Seçimi CLI’da yaparsınız. Burada kullanım başlamaz."
          : "Explore models, then choose in the CLI. Browsing uses no allowance."}
      </p>
      <div className="model-toolbar">
        <small>
          {data && (
            <>
              {tr ? "Sürüm" : "Release"} {data.release} · {age}{" "}
              {tr ? "dk önce kontrol edildi" : "min since check"}
            </>
          )}
        </small>
        <button type="button" disabled={busy || offline} onClick={() => void refresh()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
        <button type="button" disabled={busy} onClick={skip}>
          {tr ? "Şimdilik atla" : "Skip for now"}
        </button>
      </div>
      <div className="model-toolbar">
        <label>
          {tr ? "Model ara" : "Search models"}
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" aria-pressed={included} onClick={() => setIncluded(!included)}>
          {tr ? "Yalnızca plana dahil" : "Included only"}
        </button>
        <small role="status" hidden={!fresh}>
          {offers.length} {tr ? "model" : "models"}
        </small>
      </div>
      {(busy || invalid) && !offline ? (
        <p role="status">{tr ? "Güncellik kontrol ediliyor…" : "Checking availability…"}</p>
      ) : !fresh ? (
        <p role="status">
          {tr
            ? "Güncel erişim doğrulanamadı. Bağlantı sağlandığında yenileyin."
            : "Access could not be verified. Refresh when connected."}
        </p>
      ) : (
        <>
          {offers.length === 0 && <p>{tr ? "Eşleşen model yok." : "No matching models."}</p>}
          {offers.map((model) => (
            <details
              key={model.id}
              open={expanded.includes(model.id)}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setExpanded((ids) =>
                  ids.includes(model.id) === open
                    ? ids
                    : open
                      ? [...ids, model.id]
                      : ids.filter((id) => id !== model.id),
                );
              }}
            >
              <summary>
                <strong>{model.name}</strong>{" "}
                {model.pick && <span>{ranks[model.pick][index]}</span>}
                <small>
                  {model.access === "included"
                    ? tr
                      ? "Plana dahil"
                      : "Included"
                    : tr
                      ? "Ek Kullanım · Onay gerekir"
                      : "Extra Usage · Confirmation required"}
                </small>
              </summary>
              <p>
                {model.developer} · {tr ? "Bağlam" : "Context"} {number(model.context)} ·{" "}
                {tr ? "Çıktı" : "Output"} {number(model.output)}
              </p>
              <p>
                {Object.entries(capabilities)
                  .filter(([key]) => model[key as keyof typeof capabilities])
                  .map(([, pair]) => pair[index])
                  .join(" · ")}
              </p>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
