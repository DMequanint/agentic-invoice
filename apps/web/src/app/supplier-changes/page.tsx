import Link from "next/link";
import { getLabels, type SupplierChangeStatus } from "@invoice/domain";
import {
  getServiceContext,
  getSupplier,
  getSupplierChangePolicy,
  listSupplierChangeCases,
  listSuppliers,
} from "@invoice/services";
import { SupplierChangeCreateForm } from "@/components/supplier-change-create-form";
import { SupplierMasterForms } from "@/components/supplier-master-forms";
import { SupplierPolicyForm } from "@/components/supplier-policy-form";
import { pagePrincipal } from "@/lib/auth";
import { formatAge } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string }>;

export default async function SupplierChangesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const query = await searchParams;
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const labels = getLabels(locale);
  const result = listSupplierChangeCases(services, principal, {
    status: query.status ? (query.status as SupplierChangeStatus) : undefined,
    limit: 50,
  });
  const suppliers = listSuppliers(services, principal);
  const rows = result.items.map((item) => ({
    item,
    supplierName: item.supplierId
      ? (getSupplier(services, principal, item.supplierId)?.name ?? null)
      : null,
    fieldCount: services.repos.supplierChangeFields.findByCaseId(principal.tenantId, item.id)
      .length,
  }));
  const canReview = principal.roles.includes("reviewer");
  const canAdmin = principal.roles.includes("admin");

  return (
    <>
      <h1>{t("supplierChanges.title")}</h1>
      <p className="subtitle">{t("supplierChanges.subtitle")}</p>
      <div className="notice">{t("supplierChanges.notice")}</div>

      <form className="card form-actions" method="get">
        <select name="status" aria-label={t("cases.status")} defaultValue={query.status ?? ""}>
          <option value="">{t("supplierChanges.allStatuses")}</option>
          {Object.entries(labels.supplierChangeStatus).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit">{t("supplierChanges.filter")}</button>
        <Link href="/supplier-changes" className="small">
          {t("supplierChanges.reset")}
        </Link>
      </form>

      {rows.length === 0 ? (
        <div className="card muted">{t("supplierChanges.empty")}</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t("supplierChanges.case")}</th>
              <th scope="col">{t("supplierChanges.supplier")}</th>
              <th scope="col">{t("supplierChanges.fields")}</th>
              <th scope="col">{t("supplierChanges.risk")}</th>
              <th scope="col">{t("supplierChanges.status")}</th>
              <th scope="col">{t("supplierChanges.age")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, supplierName, fieldCount }) => (
              <tr key={item.id}>
                <td>
                  <Link href={`/supplier-changes/${item.id}`}>{item.id.slice(0, 8)}</Link>
                </td>
                <td>{supplierName ?? "—"}</td>
                <td>{fieldCount}</td>
                <td className="small">
                  {item.riskFlags
                    .map(
                      (flag) =>
                        labels.supplierChangeRisk[flag as keyof typeof labels.supplierChangeRisk] ??
                        flag,
                    )
                    .join(" · ") || "—"}
                </td>
                <td>
                  <span className="badge status">
                    {labels.supplierChangeStatus[
                      item.status as keyof typeof labels.supplierChangeStatus
                    ] ?? item.status}
                  </span>
                </td>
                <td className="small muted">{formatAge(item.createdAt, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canAdmin && (
        <SupplierPolicyForm policy={getSupplierChangePolicy(services, principal.tenantId)} />
      )}
      {canAdmin && <SupplierMasterForms suppliers={suppliers} />}
      {canReview && suppliers.length > 0 && <SupplierChangeCreateForm suppliers={suppliers} />}
    </>
  );
}
