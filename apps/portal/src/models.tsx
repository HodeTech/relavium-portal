import { type AccountInventory, freshnessMs } from "@portal/contracts/catalog";
import { useCallback, useEffect, useRef, useState } from "react";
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
  refresh: (
    body: undefined,
    message: string,
    read: boolean,
    background: boolean,
  ) => Promise<unknown>;
  skip: () => void;
  busy: boolean;
}>) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [included, setIncluded] = useState(false);
  const [now, setNow] = useState(Date.now);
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
      setFailed(result === false);
      setLoading(false);
      setVerified(revision);
      setNow(Date.now());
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
      setNow(Date.now());
      void check();
    }, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("private-models", invalidate);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, [check]);
  const deadline = data ? Math.min(data.validUntil, data.checked + freshnessMs) : 0;
  useEffect(() => {
    const remaining = deadline - Date.now();
    if (remaining <= 0 || remaining > freshnessMs) return;
    const id = setTimeout(() => {
      setNow(Date.now());
      setRevision((value) => value + 1);
    }, remaining);
    return () => clearTimeout(id);
  }, [deadline]);
  const age = data ? Math.max(0, Math.floor((now - data.checked) / 60000)) : 0;
  const fresh =
    data?.fresh &&
    !offline &&
    !invalid &&
    !failed &&
    data.checked <= Date.now() &&
    Date.now() < deadline;
  const unavailable = !fresh && (offline || failed || (!invalid && !loading));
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
    <section className="model-list" aria-busy={loading}>
      <p>
        {tr
          ? "Modelleri keşfedin. Seçimi CLI’da yaparsınız. Göz atmak kotanızı tüketmez."
          : "Explore models, then choose in the CLI. Browsing uses no allowance."}
      </p>
      <div className="model-toolbar">
        <small>
          {data && <>{tr ? `${age} dk önce kontrol edildi` : `Checked ${age} min ago`}</>}
        </small>
        <button type="button" disabled={busy || offline || loading} onClick={() => void check()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
        <button type="button" disabled={busy} onClick={skip}>
          {tr ? "Şimdilik atla" : "Skip for now"}
        </button>
      </div>
      <div className="model-toolbar">
        <label>
          {tr ? "Model ara" : "Search models"}
          <input
            disabled={unavailable}
            type="search"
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
          <small role="status">
            {offers.length} {tr || offers.length === 1 ? "model" : "models"}
          </small>
        )}
      </div>
      {offline ? (
        <p role="status">
          {tr
            ? "Çevrimdışısınız. Bağlantı sağlandığında liste yenilenecek."
            : "You’re offline. The list will refresh when you reconnect."}
        </p>
      ) : invalid ? (
        <p role="status">{tr ? "Güncellik kontrol ediliyor…" : "Checking availability…"}</p>
      ) : failed || !data ? (
        <p role="status">
          {tr ? "Model listesi alınamadı. Tekrar deneyin." : "Could not load models. Try again."}
        </p>
      ) : !fresh ? (
        <p role="status">
          {tr
            ? "Model bilgileri güncel değil. Listeyi yenileyin."
            : "Model information is out of date. Refresh the list."}
        </p>
      ) : (
        <>
          {offers.length === 0 && (
            <p>
              {!data.offers.length
                ? tr
                  ? "Şu anda kullanılabilir model yok."
                  : "No models are currently available."
                : tr
                  ? "Eşleşen model yok."
                  : "No matching models."}
            </p>
          )}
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
                {tr ? "Geliştirici" : "Developer"} {model.developer} · {tr ? "Bağlam" : "Context"}{" "}
                {number(model.context)} {tr ? "belirteç" : "tokens"} · {tr ? "Çıktı" : "Output"}{" "}
                {number(model.output)} {tr ? "belirteç" : "tokens"}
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
