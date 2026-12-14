import Link from "next/link";
import { getServiceContext, listPaymentProposals } from "@invoice/services";
import { pagePrincipal } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const proposals = listPaymentProposals(services, principal);
  const rows = proposals.map((proposal) => {
    const lines = services.repos.paymentLines.findByProposal(principal.tenantId, proposal.id);
    const total = lines
      .filter((line) => line.status !== "removed")
      .reduce((sum, line) => sum + BigInt(line.amountMinorUnits), 0n)
      .toString();
    return { proposal, lineCount: lines.length, total };
  });

  return (
    <>
      <h1>{t("payments.title")}</h1>
      <p className="subtitle">{t("payments.subtitle")}</p>
      {rows.length === 0 ? (
        <div className="card muted">{t("payments.empty")}</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t("payments.proposal")}</th>
              <th scope="col">{t("payments.status")}</th>
              <th scope="col">{t("payments.currency")}</th>
              <th scope="col">{t("payments.lines")}</th>
              <th scope="col">{t("payments.total")}</th>
              <th scope="col">{t("payments.created")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ proposal, lineCount, total }) => (
              <tr key={proposal.id}>
                <td>
                  <Link href={`/payments/${proposal.id}`}>{proposal.id.slice(0, 8)}</Link>
                </td>
                <td>
                  <span className="badge status">{proposal.status}</span>
                </td>
                <td>{proposal.currency}</td>
                <td>{lineCount}</td>
                <td>{formatMoney(total, proposal.currency, locale)}</td>
                <td className="small muted">{formatDateTime(proposal.createdAt, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
