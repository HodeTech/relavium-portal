import type { AccountView } from "@portal/contracts/access";
import { freshnessMs } from "@portal/contracts/catalog";
import { useCallback, useEffect, useRef, useState } from "react";
import { extraUsageHint } from "./limits.tsx";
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
type Props = Readonly<{
  data: AccountView["inventory"];
  usage: AccountView["usage"];
  elapsed: () => number;
  tr: boolean;
  refresh: (
    body: undefined,
    message: string,
    read: boolean,
    background: boolean,
  ) => Promise<unknown>;
  skip: () => void;
  includedOnly?: boolean;
  busy: boolean;
}>;
const statusText = {
  offline: [
    "You’re offline. The list will refresh when you reconnect.",
    "Çevrimdışısınız. Bağlantı sağlandığında liste yenilenecek.",
  ],
  checking: ["Checking availability…", "Model erişimi kontrol ediliyor…"],
  failed: ["Could not load models. Try again.", "Model listesi alınamadı. Tekrar deneyin."],
  stale: [
    "Model information is out of date. Refresh the list.",
    "Model bilgileri güncel değil. Listeyi yenileyin.",
  ],
  empty: ["No models are currently available.", "Şu anda kullanılabilir model yok."],
  filtered: ["No matching models.", "Eşleşen model yok."],
};
function availability(offline: boolean, failed: boolean, invalid: boolean, missing: boolean) {
  if (offline) return statusText.offline;
  if (failed) return statusText.failed;
  if (invalid) return statusText.checking;
  if (missing) return statusText.failed;
  return statusText.stale;
}
function useAvailability({
  data,
  busy,
  refresh,
  elapsed,
}: Pick<Props, "data" | "busy" | "refresh" | "elapsed">) {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [revision, setRevision] = useState(1);
  const [verified, setVerified] = useState(0);
  const invalid = revision !== verified;
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const current = useRef(0);
  const check = useCallback(async () => {
    if (!navigator.onLine || document.hidden || busy) return;
    const run = ++current.current;
    setLoading(true);
    const result = await refresh(undefined, "", true, true);
    if (current.current === run) {
      setLoading(false);
      if (result === undefined) return;
      setFailed(result !== true);
      if (result === true) setVerified(revision);
    }
  }, [busy, refresh, revision]);
  useEffect(() => {
    if (invalid && !offline) void check();
  }, [invalid, offline, check]);
  useEffect(() => {
    function invalidate() {
      setRevision((value) => value + 1);
    }
    function connectivity() {
      setOffline(!navigator.onLine);
      invalidate();
    }
    window.addEventListener("private-models", invalidate);
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    const timer = setInterval(() => {
      void check();
    }, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("private-models", invalidate);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, [check]);
  const lifetime = data
    ? Math.min(data.validUntil, data.checked + freshnessMs) - data.observedAt
    : 0;
  useEffect(() => {
    const remaining = lifetime - elapsed();
    if (remaining <= 0 || remaining > freshnessMs) return;
    const id = setTimeout(() => {
      setRevision((value) => value + 1);
    }, remaining);
    return () => clearTimeout(id);
  }, [lifetime, elapsed]);
  const passed = elapsed();
  const age = data ? Math.max(0, Math.floor((data.observedAt + passed - data.checked) / 60000)) : 0;
  const fresh =
    data?.fresh &&
    !offline &&
    !invalid &&
    !failed &&
    data.checked <= data.observedAt &&
    passed < lifetime;
  const unavailable = !fresh && (offline || failed || (!invalid && !loading));

  return {
    age,
    check,
    loading,
    fresh,
    offline,
    unavailable,
    status: availability(offline, failed, invalid, !data),
  };
}
function term(value: string) {
  return value
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("i\u0307", "i")
    .replaceAll("ı", "i");
}
export function Models({
  data,
  usage,
  tr,
  refresh,
  skip,
  busy,
  elapsed,
  includedOnly = false,
}: Props) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [included, setIncluded] = useState(includedOnly);
  const search = useRef<HTMLInputElement>(null);
  const { age, check, loading, fresh, offline, unavailable, status } = useAvailability({
    data,
    elapsed,
    busy,
    refresh,
  });
  const index = tr ? 1 : 0;
  const currentUsage = usage && elapsed() < usage.refreshAt - usage.asOf ? usage : undefined;
  const accessLabels = {
    included: tr ? "Plana dahil" : "Included",
    extra: `${tr ? "Ek Kullanım" : "Extra Usage"} · ${extraUsageHint(currentUsage, tr)}`,
  };
  const number = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const offers =
    data?.offers.filter(
      (m) =>
        (!included || m.access === "included") &&
        [m.name, m.family, m.developer, m.id].some((s) => term(s).includes(term(query))),
    ) ?? [];
  return (
    <section className="model-list" aria-busy={loading}>
      <p>
        {tr
          ? "Modelleri keşfedin. Seçimi CLI’da yaparsınız. Göz atmak kotanızı tüketmez."
          : "Explore models, then choose in the CLI. Browsing uses no allowance."}
      </p>
      <div className="model-toolbar">
        <div className="model-state" role="status">
          {!fresh && <strong>{status[index]}</strong>}
          {fresh && loading && <strong>{statusText.checking[index]}</strong>}
          {fresh && !loading && (
            <strong>
              {age === 0
                ? tr
                  ? "Az önce kontrol edildi"
                  : "Just checked"
                : tr
                  ? `${age} dk önce kontrol edildi`
                  : `Checked ${age} min ago`}
            </strong>
          )}
          {!fresh && data && (
            <small>
              {tr ? "Önceki başarılı kontrol" : "Last successful check"} ·{" "}
              {new Date(data.checked).toLocaleString(tr ? "tr-TR" : "en-US", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </small>
          )}
        </div>
        <button type="button" disabled={busy || offline || loading} onClick={() => void check()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
        <button type="button" disabled={busy} onClick={skip}>
          {tr ? "Kullanıma git" : "Go to Usage"}
        </button>
      </div>
      <div className="model-toolbar">
        <label>
          {tr ? "Model ara" : "Search models"}
          <input
            disabled={unavailable}
            type="search"
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={unavailable}
          aria-pressed={included}
          onClick={() => setIncluded(!included)}
        >
          {tr ? "Yalnızca plana dahil" : "Included only"}
        </button>
        {fresh && (
          <output>
            {offers.length} {tr || offers.length === 1 ? "model" : "models"}
          </output>
        )}
      </div>
      {fresh && (
        <>
          {data?.offers.length === 0 && <p>{statusText.empty[index]}</p>}
          {(query.trim() || included) && (
            <div className="model-filters">
              {!offers.length && !!data?.offers.length && (
                <strong>{statusText.filtered[index]}</strong>
              )}
              <span>
                {[query.trim(), included && (tr ? "Yalnızca plana dahil" : "Included only")]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setIncluded(false);
                  search.current?.focus();
                }}
              >
                {tr ? "Filtreleri temizle" : "Clear filters"}
              </button>
            </div>
          )}
          {offers.map((model) => (
            <details
              key={model.id}
              open={expanded.includes(model.id)}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setExpanded((ids) => {
                  if (ids.includes(model.id) === open) return ids;
                  return open ? [...ids, model.id] : ids.filter((id) => id !== model.id);
                });
              }}
            >
              <summary>
                <strong>{model.name}</strong>{" "}
                {model.pick && (
                  <span>
                    {tr ? "Önerilen" : "Recommended"} · {ranks[model.pick][index]}
                  </span>
                )}
                <small>{accessLabels[model.access]}</small>
              </summary>
              <p>
                {tr ? "Geliştirici" : "Developer"} {model.developer} · {tr ? "Bağlam" : "Context"}{" "}
                {number(model.context)} {tr ? "belirteç" : "tokens"} · {tr ? "Çıktı" : "Output"}{" "}
                {number(model.output)} {tr ? "belirteç" : "tokens"}
              </p>
              <p>
                {tr ? "Model ailesi" : "Family"} · {model.family} ·{" "}
                {tr ? "Model kimliği" : "Model ID"} · {model.id}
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
