export const SOURCE_TYPES = ["upload", "email", "connector"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const PROCESSING_STATUSES = [
  "received",
  "scanning",
  "parsing",
  "validating",
  "ready",
  "failed",
] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const FINDING_CATEGORIES = [
  "format",
  "arithmetic",
  "identity",
  "duplicate",
  "matching",
  "policy",
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export const SEVERITIES = ["info", "warning", "error"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const FINDING_STATUSES = ["open", "overridden", "resolved"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const CASE_STATUSES = [
  "new",
  "in_review",
  "waiting_external",
  "resolved",
  "rejected",
  "reopened",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ACTOR_TYPES = ["user", "service", "agent"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const ROLES = ["viewer", "reviewer", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const VERIFICATION_OUTCOMES = ["confirmed", "denied", "no_answer", "inconclusive"] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];
