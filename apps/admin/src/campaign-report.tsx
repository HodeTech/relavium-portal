import { type CampaignReport, partsPerDollar } from "@portal/contracts/campaigns";
import { localize } from "@portal/ui/localize";
import { usd, utc } from "./campaign-form.tsx";

export function Report({
  report: r,
  tr,
}: {
  readonly report: CampaignReport;
  readonly tr: boolean;
}) {
  const t = (en: string, local: string) => localize(tr, en, local);
  const cash = (n: number) => usd(n, tr);
  const reasons = {
    held: t("Reserved offers", "Ayrılan haklar"),
    dispatch: t("Usage in progress", "Devam eden kullanım"),
    dispute: t("Payment review", "Ödeme incelemesi"),
    refund: t("Refund review", "İade incelemesi"),
    renewal: t("Renewal review", "Yenileme incelemesi"),
  };
  const locale = tr ? "tr-TR" : "en-US";
  const ratio =
    r.rateBps === null
      ? t("Pending", "Bekliyor")
      : new Intl.NumberFormat(locale, {
          style: "percent",
          maximumFractionDigits: 2,
        }).format(r.rateBps / 10000);
  const groups = [
    [
      t("Redemption activity", "Kullanım özeti"),
      [
        [t("Redemption limit", "Kampanya kullanım sınırı"), r.count],
        [t("Redemptions", "Kampanya kullanımları"), r.redemptions],
        [t("Unique accounts", "Tekil hesap sayısı"), r.accounts],
        [t("Held slots", "Bekleyen haklar"), r.held],
        [t("Remaining slots", "Kalan haklar"), r.remainingCount],
      ],
    ],
    [
      t("Offer budget", "Kampanya bütçesi ve sınırlar"),
      [
        [t("Campaign budget", "Kampanya bütçesi"), cash(r.budget)],
        [t("Budget used", "Kullanılan bütçe"), cash(r.used)],
        [t("Reserved", "Ayrılan"), cash(r.reserved)],
        [t("Remaining budget", "Kalan bütçe"), cash(r.remaining)],
      ],
    ],
    [
      t("Subscriptions and renewals", "Abonelikler ve yenilemeler"),
      [
        [t("Paid subscriptions", "Ücretli abonelikler"), r.subscriptions],
        [
          t("First renewal rate (pilot)", "İlk yenileme oranı (pilot)"),
          r.resolved
            ? `${ratio} · ${r.renewed.toLocaleString(locale)}/${r.resolved.toLocaleString(locale)}`
            : ratio,
        ],
        [t("Unresolved renewals", "Sonuçlanmayan yenilemeler"), r.pending],
        [t("Future renewals", "Gelecek yenilemeler"), r.future],
        [t("Refunded before maturity", "Vade öncesi iadeler"), r.refundedEarly],
      ],
    ],
    [
      t("Contribution and expenses", "Katkı ve giderler"),
      [
        [t("Collected before tax", "Vergi hariç tahsilat"), cash(r.collected)],
        [t("Refunds before tax", "Vergi hariç iadeler"), cash(r.refunds)],
        [t("Simulated fees", "Örnek komisyonlar"), cash(r.fees)],
        [t("Provider cost", "Sağlayıcı maliyeti"), usd(r.costParts, tr, partsPerDollar)],
        [t("Estimated contribution", "Tahmini katkı"), usd(r.beforeParts, tr, partsPerDollar)],
        [t("External expenses", "Dış giderler"), cash(r.expenses)],
        [t("After expenses", "Gider sonrası"), usd(r.afterParts, tr, partsPerDollar)],
      ],
    ],
  ] as const;
  return (
    <>
      <h3>{t("Acquisition report", "Müşteri kazanım raporu")}</h3>
      <p>
        {t("As of", "Rapor zamanı")} · {utc(r.asOf, tr)}
      </p>
      {groups.map(([name, rows], index) => (
        <div className="campaign-metrics" key={name}>
          <h4>{name}</h4>
          {index === 3 && r.uncertain && (
            <p className="error" role="alert">
              {t(
                "Pending evidence. Financial results are provisional.",
                "Kanıt bekleniyor. Mali sonuçlar geçicidir.",
              )}{" "}
              {r.reasons.map((reason) => reasons[reason]).join(" · ")}
            </p>
          )}
          <dl className="campaign-fields">
            {rows.map(([title, value]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{typeof value === "number" ? value.toLocaleString(locale) : value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <small>
        {t(
          "Run a joint report to count shared sales once. The pilot rate includes only resolved subscriptions due by the report time, including cancellations at maturity.",
          "Ortak satışları bir kez saymak için kampanyaları birlikte raporlayın. Pilot oranına yalnızca rapor anında vadesi gelen ve sonucu bilinen abonelikler, vadesi gelen iptaller dahil edilir.",
        )}
      </small>
    </>
  );
}
