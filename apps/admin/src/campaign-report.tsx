import { type CampaignReport, partsPerDollar } from "@portal/contracts/campaigns";
import { localize } from "@portal/ui/localize";
import { usd } from "./campaign-form.tsx";

export function Report({
  report: r,
  tr,
}: {
  readonly report: CampaignReport;
  readonly tr: boolean;
}) {
  const t = (en: string, local: string) => localize(tr, en, local);
  const cash = (n: number) => usd(n, tr);
  const ratio =
    r.rateBps === null
      ? t("Pending", "Bekliyor")
      : new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
          style: "percent",
          maximumFractionDigits: 2,
        }).format(r.rateBps / 10000);
  const rows = [
    [t("Redemptions", "Kullanım"), r.redemptions],
    [t("Unique accounts", "Tekil hesap"), r.accounts],
    [t("Held / remaining slots", "Bekleyen / kalan hak"), `${r.held} / ${r.remainingCount}`],
    [t("Campaign budget", "Kampanya bütçesi"), cash(r.budget)],
    [t("Budget used", "Kullanılan bütçe"), cash(r.used)],
    [t("Reserved", "Ayrılan"), cash(r.reserved)],
    [t("Remaining budget", "Kalan bütçe"), cash(r.remaining)],
    [t("Paid subscriptions", "Ücretli abonelikler"), r.subscriptions],
    [
      t("First renewal", "İlk yenileme"),
      r.resolved ? `${ratio} · ${r.renewed}/${r.resolved}` : ratio,
    ],
    [t("Unresolved / future", "Sonuçlanmayan / gelecek"), `${r.pending} / ${r.future}`],
    [t("Collected before tax", "Vergi hariç tahsilat"), cash(r.collected)],
    [t("Refunds before tax", "Vergi hariç iadeler"), cash(r.refunds)],
    [t("Simulated fees", "Örnek komisyonlar"), cash(r.fees)],
    [t("Provider cost", "Sağlayıcı maliyeti"), usd(r.costParts, tr, partsPerDollar)],
    [t("Estimated contribution", "Tahmini katkı"), usd(r.beforeParts, tr, partsPerDollar)],
    [t("External expenses", "Dış giderler"), cash(r.expenses)],
    [t("After expenses", "Gider sonrası"), usd(r.afterParts, tr, partsPerDollar)],
  ] as const;
  return (
    <>
      <h3>{t("Acquisition report", "Müşteri kazanım raporu")}</h3>
      {r.uncertain && (
        <p className="error">
          {t(
            "Pending evidence. Financial results are provisional.",
            "Kanıt bekleniyor. Mali sonuçlar geçicidir.",
          )}
        </p>
      )}
      <dl className="campaign-fields">
        {rows.map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <small>
        {t(
          "Shared sales count once. Renewal rate includes only resolved subscriptions due by today, including cancellations at maturity.",
          "Ortak satışlar bir kez sayılır. Yenileme oranına yalnızca vadesi gelen ve sonucu bilinen abonelikler, vadesi gelen iptaller dahil edilir.",
        )}
      </small>
    </>
  );
}
