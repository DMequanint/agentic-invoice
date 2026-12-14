import { getLabels, localeTag, type Locale } from "@invoice/domain";
import {
  getPilotMetrics,
  getServiceContext,
  listEmailIntakes,
  listOperationsJobs,
} from "@invoice/services";
import { pagePrincipal } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";
import { RetryJobButton } from "@/components/retry-job-button";

export const dynamic = "force-dynamic";

function displayNumber(value: number | null, locale: Locale): string {
  return value === null ? "—" : new Intl.NumberFormat(localeTag(locale)).format(value);
}

function displayMinutes(value: number | null, locale: Locale, unit: string): string {
  if (value === null) return "—";
  return unit.replace(
    "{value}",
    new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: 2 }).format(value),
  );
}

function displayPercent(value: number | null, locale: Locale, template: string): string {
  if (value === null) return "—";
  return template.replace(
    "{value}",
    new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: 1 }).format(value),
  );
}

export default async function OperationsPage() {
  const principal = await pagePrincipal();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const labels = getLabels(locale);
  if (!principal.roles.includes("admin")) {
    return (
      <>
        <h1>{t("operations.title")}</h1>
        <div className="error-box" role="alert">
          {t("operations.accessDenied")}
        </div>
      </>
    );
  }

  const metrics = getPilotMetrics(getServiceContext(), principal.tenantId, "page-betrieb");
  const emailIntakes = listEmailIntakes(getServiceContext(), principal, 10);
  const deadLetterJobs = listOperationsJobs(getServiceContext(), principal, {
    status: "dead_letter",
    limit: 20,
  });

  return (
    <>
      <h1>{t("operations.title")}</h1>
      <p className="subtitle">{t("operations.subtitle")}</p>

      <div className="notice">{t("operations.notice")}</div>

      <div className="grid">
        <div className="card">
          <div className="field-label">{t("operations.windowFrom")}</div>
          <div className="field-value">{formatDateTime(metrics.windowFrom, locale)}</div>
          <div className="small muted">
            {t("operations.collectedAt")}: {formatDateTime(metrics.generatedAt, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.casesTotal")}</div>
          <div className="field-value">{displayNumber(metrics.cases.total, locale)}</div>
          <div className="small muted">
            {t("operations.open")}: {displayNumber(metrics.cases.byStatus.new ?? 0, locale)} ·{" "}
            {t("operations.inReview")}:{" "}
            {displayNumber(metrics.cases.byStatus.in_review ?? 0, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.queue")}</div>
          <div className="field-value">{displayNumber(metrics.processing.queueDepth, locale)}</div>
          <div className="small muted">
            {t("operations.deadLetters")}: {displayNumber(metrics.processing.deadLetter, locale)}
          </div>
        </div>
      </div>

      <h2>{t("operations.processing")}</h2>
      <div className="grid">
        <div className="card">
          <div className="field-label">{t("operations.documentsReceived")}</div>
          <div className="field-value">
            {displayNumber(metrics.processing.documentsReceived, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.processingFailures")}</div>
          <div className="field-value">
            {displayNumber(metrics.processing.processingFailures, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.medianProcessingTime")}</div>
          <div className="field-value">
            {displayMinutes(
              metrics.processing.medianProcessingMinutes,
              locale,
              t("operations.minutes"),
            )}
          </div>
        </div>
      </div>

      <h2>{t("operations.assistanceApprovals")}</h2>
      <div className="grid">
        <div className="card">
          <div className="field-label">{t("operations.summaries")}</div>
          <div className="field-value">
            {displayNumber(metrics.assistance.summariesGenerated, locale)}
          </div>
          <div className="small muted">
            {t("operations.unavailable")}:{" "}
            {displayNumber(metrics.assistance.summariesUnavailable, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.proposals")}</div>
          <div className="field-value">
            {displayNumber(metrics.assistance.proposalsCreated, locale)}
          </div>
          <div className="small muted">
            {t("operations.decisions")}:{" "}
            {displayNumber(metrics.assistance.approvalsDecided, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.medianApprovalWait")}</div>
          <div className="field-value">
            {displayMinutes(
              metrics.assistance.medianApprovalWaitMinutes,
              locale,
              t("operations.minutes"),
            )}
          </div>
        </div>
      </div>

      <h2>{t("operations.trust")}</h2>
      <div className="grid">
        <div className="card">
          <div className="field-label">{t("operations.draftsPrepared")}</div>
          <div className="field-value">
            {displayNumber(metrics.trust.clarificationDraftsPrepared, locale)}
          </div>
          <div className="small muted">
            {t("operations.released")}:{" "}
            {displayNumber(metrics.trust.clarificationDraftsReleased, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.recordedInternally")}</div>
          <div className="field-value">
            {displayNumber(metrics.trust.outboxEntriesRecorded, locale)}
          </div>
          <div className="small muted">{t("operations.noExternalSend")}</div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.findingsOverridden")}</div>
          <div className="field-value">
            {displayNumber(metrics.trust.findingsOverridden, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.reopened")}</div>
          <div className="field-value">{displayNumber(metrics.trust.casesReopened, locale)}</div>
          <div className="small muted">
            {t("operations.rate")}:{" "}
            {displayPercent(metrics.trust.reopenRatePercent, locale, t("operations.percent"))}
          </div>
        </div>
      </div>

      <h2>{t("operations.supplierChanges")}</h2>
      <div className="grid">
        <div className="card">
          <div className="field-label">{t("operations.supplierChangeTotal")}</div>
          <div className="field-value">{displayNumber(metrics.supplierChanges.total, locale)}</div>
          <div className="small muted">
            {t("operations.supplierChangeApplied")}:{" "}
            {displayNumber(metrics.supplierChanges.applied, locale)} ·{" "}
            {t("operations.supplierChangeUncertain")}:{" "}
            {displayNumber(metrics.supplierChanges.uncertain, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.supplierChangeVerifications")}</div>
          <div className="field-value">
            {displayNumber(metrics.supplierChanges.confirmedVerifications, locale)} /{" "}
            {displayNumber(metrics.supplierChanges.verificationsRecorded, locale)}
          </div>
        </div>
        <div className="card">
          <div className="field-label">{t("operations.supplierChangeMedianApproval")}</div>
          <div className="field-value">
            {displayMinutes(
              metrics.supplierChanges.medianApprovalMinutes,
              locale,
              t("operations.minutes"),
            )}
          </div>
        </div>
      </div>

      <h2>{t("emailIntakes.title")}</h2>
      <div className="card">
        <p className="small muted">{t("emailIntakes.notice")}</p>
        {emailIntakes.length === 0 ? (
          <p className="muted">{t("emailIntakes.empty")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("emailIntakes.time")}</th>
                <th scope="col">{t("emailIntakes.senderDomain")}</th>
                <th scope="col">{t("emailIntakes.status")}</th>
                <th scope="col">{t("emailIntakes.reason")}</th>
                <th scope="col">{t("emailIntakes.document")}</th>
              </tr>
            </thead>
            <tbody>
              {emailIntakes.map((entry) => (
                <tr key={entry.id}>
                  <td className="small">{formatDateTime(entry.createdAt, locale)}</td>
                  <td>{entry.sender.split("@").at(-1) ?? "—"}</td>
                  <td>
                    <span className={`badge ${entry.status === "accepted" ? "info" : "error"}`}>
                      {entry.status}
                    </span>
                  </td>
                  <td className="small">{entry.rejectionCode ?? "—"}</td>
                  <td className="small evidence">{entry.documentId?.slice(0, 8) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <h2>{t("operations.jobsTitle")}</h2>
      <div className="card">
        {deadLetterJobs.items.length === 0 ? (
          <p className="muted">{t("operations.jobsEmpty")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("operations.jobId")}</th>
                <th scope="col">{t("operations.jobDocument")}</th>
                <th scope="col">{t("operations.jobAttempts")}</th>
                <th scope="col">{t("operations.jobLastError")}</th>
                <th scope="col">{t("operations.jobCreated")}</th>
                <th scope="col">{t("operations.jobAction")}</th>
              </tr>
            </thead>
            <tbody>
              {deadLetterJobs.items.map((job) => (
                <tr key={job.id}>
                  <td className="small evidence">{job.id.slice(0, 8)}</td>
                  <td className="small evidence">{job.documentId.slice(0, 8)}</td>
                  <td>{job.attempts}</td>
                  <td className="small">{job.lastError?.slice(0, 120) ?? "—"}</td>
                  <td className="small">{formatDateTime(job.createdAt, locale)}</td>
                  <td>
                    <RetryJobButton jobId={job.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <h2>{t("operations.caseStatus")}</h2>
      <div className="card">
        {Object.entries(labels.caseStatus).map(([status, label]) => (
          <div key={status} style={{ marginBottom: 6 }}>
            <span className="badge status">{label}</span>{" "}
            {displayNumber(
              metrics.cases.byStatus[status as keyof typeof metrics.cases.byStatus] ?? 0,
              locale,
            )}
          </div>
        ))}
      </div>
    </>
  );
}
