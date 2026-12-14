import type { CaseStatus } from "./enums";
import type { SupplierChangeStatus } from "./supplier-change";

export interface SupplierChangeMetrics {
  total: number;
  byStatus: Partial<Record<SupplierChangeStatus, number>>;
  verificationsRecorded: number;
  confirmedVerifications: number;
  approvalsDecided: number;
  applied: number;
  uncertain: number;
  rejected: number;
  medianApprovalMinutes: number | null;
}

export interface PilotMetrics {
  generatedAt: string;
  windowFrom: string | null;
  cases: {
    total: number;
    byStatus: Partial<Record<CaseStatus, number>>;
  };
  processing: {
    documentsReceived: number;
    documentsReady: number;
    processingFailures: number;
    queueDepth: number;
    deadLetter: number;
    medianProcessingMinutes: number | null;
  };
  assistance: {
    summariesGenerated: number;
    summariesUnavailable: number;
    proposalsCreated: number;
    approvalsDecided: number;
    medianApprovalWaitMinutes: number | null;
  };
  trust: {
    clarificationDraftsPrepared: number;
    clarificationDraftsReleased: number;
    outboxEntriesRecorded: number;
    findingsOverridden: number;
    casesReopened: number;
    reopenRatePercent: number | null;
  };
  supplierChanges: SupplierChangeMetrics;
}
