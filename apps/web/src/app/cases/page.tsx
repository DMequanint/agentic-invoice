import Link from "next/link";
import { formatMessage, getLabels, type CaseStatus } from "@invoice/domain";
import { getServiceContext, listCases } from "@invoice/services";
import { pagePrincipal } from "@/lib/auth";
import { formatAge, formatMoney } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string; supplier?: string }>;

export default async function CasesPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const labels = getLabels(locale);
  const result = listCases(services, principal.tenantId, {
    status: query.status ? (query.status as CaseStatus) : undefined,
    supplier: query.supplier,
    limit: 50,
  });

  const rows = result.items.map((item) => {
    const invoice = services.repos.invoices.findById(principal.tenantId, item.invoiceId);
    const findings = services.repos.findings.findByInvoiceId(principal.tenantId, item.invoiceId);
    const blocking = findings.filter((finding) => finding.severity !== "info");
    return { item, invoice, reason: blocking[0] };
  });

  return (
    <>
      <h1>{t("cases.title")}</h1>
      <p className="subtitle">{t("cases.subtitle")}</p>

      <form className="card form-actions" method="get">
        <select name="status" aria-label={t("cases.status")} defaultValue={query.status ?? ""}>
          <option value="">{t("cases.allStatuses")}</option>
          {Object.entries(labels.caseStatus).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          type="text"
          name="supplier"
          aria-label={t("cases.searchSupplier")}
          placeholder={t("cases.searchSupplier")}
          defaultValue={query.supplier ?? ""}
        />
        <button type="submit">{t("cases.filter")}</button>
        <Link href="/cases" className="small">
          {t("cases.reset")}
        </Link>
      </form>

      {rows.length === 0 ? (
        <div className="card muted">{t("cases.empty")}</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t("cases.case")}</th>
              <th scope="col">{t("cases.supplier")}</th>
              <th scope="col">{t("cases.amount")}</th>
              <th scope="col">{t("cases.reason")}</th>
              <th scope="col">{t("cases.status")}</th>
              <th scope="col">{t("cases.age")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, invoice, reason }) => (
              <tr key={item.id}>
                <td>
                  <Link href={`/cases/${item.id}`}>{item.id.slice(0, 8)}</Link>
                  {item.priority === "high" && (
                    <span className="badge error" style={{ marginLeft: 8 }}>
                      {t("cases.high")}
                    </span>
                  )}
                </td>
                <td>{invoice?.supplier.name ?? "—"}</td>
                <td>
                  {invoice?.grossTotal && invoice.currency
                    ? formatMoney(
                        invoice.grossTotal.minorUnits.toString(),
                        invoice.currency,
                        locale,
                      )
                    : "—"}
                </td>
                <td className="small">
                  {reason ? formatMessage(reason.messageKey, reason.messageParams, locale) : "—"}
                  {reason && (
                    <div className="muted">
                      {labels.category[reason.category as keyof typeof labels.category] ??
                        reason.category}
                    </div>
                  )}
                </td>
                <td>
                  <span className="badge status">
                    {labels.caseStatus[item.status as keyof typeof labels.caseStatus] ??
                      item.status}
                  </span>
                </td>
                <td className="small muted">{formatAge(item.createdAt, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
