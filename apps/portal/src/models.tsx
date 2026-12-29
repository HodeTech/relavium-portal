import type { AccountView } from "@portal/contracts/access";
import { type AccountInventory, freshnessMs, picks } from "@portal/contracts/catalog";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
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
type ModelFilters = { query: string; included: boolean; feature: Feature | "" };
export const emptyModelFilters: ModelFilters = { query: "", included: false, feature: "" };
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
  spending: (() => void) | undefined;
  filters: ModelFilters;
  setFilters: (filters: ModelFilters) => void;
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
type Offer = AccountInventory["offers"][number];
type Feature = keyof typeof capabilities;
const features = Object.keys(capabilities) as Feature[];
const rankIcons = { speed: "activity", everyday: "plans", complex: "box" } as const;

function matches(model: Offer, words: string[]) {
  if (!words.length) return true;
  const text = term([model.name, model.family, model.developer, model.id].join(" "));
  return words.every((word) => text.includes(word));
}

function ModelCard({
  model,
  tr,
  open,
  access,
  showId,
  displaced,
  onToggle,
}: Readonly<{
  model: Offer;
  tr: boolean;
  open: boolean;
  access: string;
  showId: boolean;
  displaced: RefObject<string | undefined>;
  onToggle: (open: boolean) => void;
}>) {
  const index = tr ? 1 : 0;
  const tokens = (n: number) =>
    `${n.toLocaleString(tr ? "tr-TR" : "en-US")} ${tr ? "belirteç" : "tokens"}`;
  const supported = features.filter((key) => model[key]);
  return (
    <details className="model-card" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary
        data-model-id={model.id}
        ref={useCallback(
          (node: HTMLElement | null) => {
            if (!node) return;
            return () => {
              if (document.activeElement === node) displaced.current = model.id;
            };
          },
          [displaced, model.id],
        )}
      >
        {model.pick && (
          <span className="model-pick">
            <Icon name={rankIcons[model.pick]} size={18} />
            {ranks[model.pick][index]}
          </span>
        )}
        <span className="model-identity">
          <strong>{model.name}</strong>
          <span>
            {model.developer} · {model.family} {tr ? "ailesi" : "family"}
          </span>
          {showId && (
            <span>
              {tr ? "Model kimliği" : "Model ID"} · {model.id}
            </span>
          )}
        </span>
        <small className={model.access}>
          <Icon name={model.access === "included" ? "check" : "billing"} size={16} />
          {access}
        </small>
        <span className="model-chevron">
          <Icon name="down" />
        </span>
      </summary>
      <div className="model-specs">
        <dl>
          <div>
            <dt>{tr ? "Bağlam" : "Context"}</dt>
            <dd>{tokens(model.context)}</dd>
          </div>
          <div>
            <dt>{tr ? "En fazla çıktı" : "Max output"}</dt>
            <dd>{tokens(model.output)}</dd>
          </div>
          {!showId && (
            <div>
              <dt>{tr ? "Model kimliği" : "Model ID"}</dt>
              <dd>
                <code>{model.id}</code>
              </dd>
            </div>
          )}
        </dl>
        {supported.length > 0 && (
          <ul aria-label={tr ? "Desteklenen özellikler" : "Supported capabilities"}>
            {supported.map((key) => (
              <li key={key}>{capabilities[key][index]}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export function Models({
  data,
  usage,
  tr,
  refresh,
  skip,
  spending,
  busy,
  elapsed,
  filters,
  setFilters,
}: Props) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const { query, included, feature } = filters;
  // A new recommendation can move the same summary into a different section.
  const displaced = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const id = displaced.current;
    displaced.current = undefined;
    if (!id || document.activeElement !== document.body) return;
    const summaries = document.querySelectorAll<HTMLElement>("summary[data-model-id]");
    Array.from(summaries)
      .find((el) => el.dataset.modelId === id)
      ?.focus();
  });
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
  const words = term(query).split(/\s+/u).filter(Boolean);
  const filtered = !!(words.length || included || feature);
  const offers =
    fresh && data
      ? data.offers.filter(
          (model) =>
            (!included || model.access === "included") &&
            (!feature || model[feature]) &&
            matches(model, words),
        )
      : [];
  const recommended = picks.flatMap((rank) => offers.filter((model) => model.pick === rank));
  const others = offers.filter((model) => !model.pick);
  const renderModel = (model: Offer) => (
    <ModelCard
      key={model.id}
      displaced={displaced}
      model={model}
      tr={tr}
      access={accessLabels[model.access]}
      showId={words.some((word) => model.id.includes(word) && !term(model.name).includes(word))}
      open={expanded.includes(model.id)}
      onToggle={(open) => {
        setExpanded((ids) => {
          if (ids.includes(model.id) === open) return ids;
          return open ? [...ids, model.id] : ids.filter((id) => id !== model.id);
        });
      }}
    />
  );
  return (
    <section className="model-list" aria-busy={loading}>
      <div className="model-intro">
        <p className="section-lead">
          {tr
            ? "Model seçimini CLI’da yapın. Listeye göz atmak kotanızı tüketmez."
            : "Choose your model in the CLI. Browsing here uses no allowance."}
        </p>
        <div className="row">
          {spending && (
            <button type="button" className="text-button" disabled={busy} onClick={spending}>
              <Icon name="settings" size={16} />
              {tr ? "Harcama ayarları" : "Spending settings"}
            </button>
          )}
          <button type="button" className="text-button" disabled={busy} onClick={skip}>
            {tr ? "Kullanıma git" : "Go to Usage"} <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
      <div className="surface-card model-toolbar">
        <div className="model-availability">
          <div className="model-state" role="status">
            {!fresh && <strong>{status[index]}</strong>}
            {fresh && loading && <strong>{statusText.checking[index]}</strong>}
            {fresh && !loading && (
              <span>
                <Icon name="clock" size={16} />{" "}
                {age === 0
                  ? tr
                    ? "Az önce kontrol edildi"
                    : "Just checked"
                  : tr
                    ? `${age} dk önce kontrol edildi`
                    : `Checked ${age} min ago`}
              </span>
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
          <button
            className="text-button"
            type="button"
            disabled={busy || offline || loading}
            onClick={() => void check()}
          >
            <Icon name="refresh" size={16} />
            {tr ? "Yenile" : "Refresh"}
          </button>
        </div>
        <div className="model-criteria">
          <label>
            {tr ? "Model ara" : "Search models"}
            <input
              disabled={unavailable}
              type="search"
              placeholder={
                tr ? "Ad, aile, geliştirici veya kimlik" : "Name, family, developer or ID"
              }
              ref={search}
              value={query}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            />
          </label>
          <label>
            {tr ? "Özellik" : "Capability"}
            <select
              disabled={unavailable}
              value={feature}
              onChange={(e) => setFilters({ ...filters, feature: e.target.value as Feature | "" })}
            >
              <option value="">{tr ? "Tüm özellikler" : "All capabilities"}</option>
              {features.map((key) => (
                <option key={key} value={key}>
                  {capabilities[key][index]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={unavailable}
            aria-pressed={included}
            onClick={() => setFilters({ ...filters, included: !included })}
          >
            <Icon name={included ? "check" : "plans"} size={16} />
            {tr ? "Yalnızca plana dahil" : "Included only"}
          </button>
        </div>
        {fresh && (
          <div className="model-filters">
            <output>
              {offers.length.toLocaleString(tr ? "tr-TR" : "en-US")}{" "}
              {tr || offers.length === 1 ? "model" : "models"}
            </output>
            {filtered && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setFilters(emptyModelFilters);
                  search.current?.focus();
                }}
              >
                <Icon name="close" size={16} />
                {tr ? "Filtreleri temizle" : "Clear filters"}
              </button>
            )}
          </div>
        )}
      </div>
      {fresh && offers.length === 0 && (
        <div className="model-empty" role="status">
          <Icon name="models" size={26} />
          <strong>
            {data?.offers.length ? statusText.filtered[index] : statusText.empty[index]}
          </strong>
          {data?.offers.length ? (
            <p>
              {tr
                ? "Farklı bir arama yapın veya filtreleri temizleyin."
                : "Try another search or clear your filters."}
            </p>
          ) : null}
        </div>
      )}
      {recommended.length > 0 && (
        <section className="model-group">
          <h2>{tr ? "Planınız için önerilenler" : "Recommended for your plan"}</h2>
          <div className="model-picks">{recommended.map(renderModel)}</div>
        </section>
      )}
      {others.length > 0 && (
        <section className="model-group">
          <h2>
            {recommended.length
              ? tr
                ? "Diğer modeller"
                : "More models"
              : tr
                ? "Model listesi"
                : "Model list"}
          </h2>
          <div className="model-others">{others.map(renderModel)}</div>
        </section>
      )}
    </section>
  );
}
