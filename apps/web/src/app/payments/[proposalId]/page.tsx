import Link from "next/link";
import { asUUID } from "@invoice/domain";
import { getPaymentProposal, getServiceContext } from "@invoice/services";
import { PaymentActions } from "@/components/payment-actions";
import { pagePrincipal } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ proposalId: string }> };

export default async function PaymentDetailPage({ params }: Params) {
  const { proposalId } = await params;
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const detail = getPaymentProposal(services, principal.tenantId, asUUID(proposalId));
  const pending = detail.approvals.find((approval) => approval.decision === null);
  const total = detail.lines
    .filter((line) => line.status !== "removed")
    .reduce((sum, line) => sum + BigInt(line.amountMinorUnits), 0n)
    .toString();

  return (
    <>
      <p className="small">
        <Link href="/payments">{t("paymentDetail.back")}</Link>
      </p>
      <h1>{t("paymentDetail.title", { proposalId: detail.proposal.id.slice(0, 8) })}</h1>
      <p className="subtitle">
        <span className="badge status">{detail.proposal.status}</span> ·{" "}
        {formatDateTime(detail.proposal.createdAt, locale)}
        {detail.proposal.approvedAt
          ? ` · ${formatDateTime(detail.proposal.approvedAt, locale)}`
          : ""}
      </p>

      <section className="card">
        <h2>{t("paymentDetail.lines")}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("paymentDetail.beneficiary")}</th>
              <th scope="col">{t("paymentDetail.amount")}</th>
              <th scope="col">{t("paymentDetail.remittance")}</th>
              <th scope="col">{t("paymentDetail.due")}</th>
              <th scope="col">{t("paymentDetail.status")}</th>
            </tr>
          </thead>
          <tbody>
            {detail.lines.map((line) => (
              <tr key={line.id}>
                <td className="evidence">{line.beneficiaryRef.slice(0, 12)}</td>
                <td>{formatMoney(line.amountMinorUnits, line.currency, locale)}</td>
                <td>{line.remittanceInformation}</td>
                <td className="small">{line.dueDate ?? "—"}</td>
                <td className="small">{line.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">
          {t("paymentDetail.total")}: {formatMoney(total, detail.proposal.currency, locale)}
        </p>
      </section>

      <PaymentActions
        proposalId={detail.proposal.id}
        status={detail.proposal.status}
        pendingApprovalId={pending?.id ?? null}
        lines={detail.lines.map((line) => ({
          amountMinorUnits: line.amountMinorUnits,
          currency: line.currency,
          remittanceInformation: line.remittanceInformation,
        }))}
      />

      <section className="card">
        <h2>{t("paymentDetail.approvals")}</h2>
        {detail.approvals.length === 0 ? (
          <p className="muted">{t("paymentDetail.none")}</p>
        ) : (
          <ul className="timeline">
            {detail.approvals.map((approval) => (
              <li key={approval.id}>
                <span className="badge status">{approval.decision ?? "pending"}</span> ·{" "}
                {approval.approverId?.slice(0, 8) ?? "—"} · {approval.reason ?? "—"}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("paymentDetail.exports")}</h2>
        {detail.exports.length === 0 ? (
          <p className="muted">{t("paymentDetail.none")}</p>
        ) : (
          <ul className="timeline">
            {detail.exports.map((entry) => (
              <li key={entry.id}>
                <span className="badge info">{entry.channel}</span> · {entry.format} ·{" "}
                <span className="evidence">{entry.fileHash.slice(0, 16)}…</span> ·{" "}
                {formatDateTime(entry.exportedAt, locale)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("paymentDetail.reconciliations")}</h2>
        {detail.reconciliations.length === 0 ? (
          <p className="muted">{t("paymentDetail.none")}</p>
        ) : (
          <ul className="timeline">
            {detail.reconciliations.map((entry) => (
              <li key={entry.id}>
                <span className="badge status">{entry.outcome}</span> · {entry.source} ·{" "}
                {t("paymentDetail.amount")}: {entry.matchedLines}/{entry.unmatchedLines} ·{" "}
                {formatDateTime(entry.importedAt, locale)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
