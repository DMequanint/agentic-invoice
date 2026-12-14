# Technical Specification: Invoice Exception Resolution, Supplier Verification, and Agent Action Control

**Status:** Product/engineering specification for discovery and MVP planning  
**Primary priority:** Invoice exception resolution for German SMEs and bookkeeping firms  
**Secondary opportunity:** Agent action-control layer for applications that expose tools to AI agents  
**Audience:** Product, engineering, security, and prospective design partners  
**Last updated:** 2026-12-14

## 1. Executive summary

This document defines three related but independently deployable products:

1. **Invoice Exception Resolution (priority):** ingest business invoices, validate and match them against available business records, explain exceptions, and prepare a proposed resolution for a human to review.
2. **Agent Action Control (secondary):** provide a reusable authorization and audit boundary around AI-agent requests to perform actions through tools or connectors.
3. **Supplier Change Verification (additional problem):** control requests to change supplier identity or payment details through independent verification, review, and auditable approval.

The invoice product is the first implementation target. Supplier Change Verification is an adjacent workflow for the same potential customer segment and should be validated as a separate problem before adding it to the invoice MVP. Both products can use action-control concepts internally, but should not wait for a general-purpose control product or protocol. The first release is an assistant for exception handling—not an autonomous accountant, payment initiator, or tax adviser.

Sections 6 and 7 define two further future components that reuse the same control principles: a human-approved payment preparation workflow and subsidiary/multi-entity structures. Neither is part of the first release, and payment execution always remains a human action outside the product's authority.

## 2. Goals and non-goals

### Goals

- Reduce the time needed to understand and resolve invoice exceptions.
- Make validation and matching results explainable and traceable to source data.
- Keep uncertain interpretations and consequential changes under human review.
- Integrate with a small number of customer-selected systems only after workflow validation.
- Measure customer value through reduced handling time, resolution quality, and adoption.
- When payment preparation is added, keep it a reviewed, human-approved proposal with reconciliation, never an autonomous payment.
- Support groups of legal entities with strict subsidiary scoping and explicit policy inheritance.

### Non-goals for the first release

- Replacing accounting, ERP, tax, payment, document-management, or e-invoicing network providers.
- Making payments, approving invoices, submitting tax filings, or posting final ledger entries autonomously. A human-approved payment preparation component (Section 6) may be added in a later phase, but executing a transfer always requires an authenticated human action.
- Treating generated text as evidence that an invoice is correct or compliant.
- Creating or changing e-invoice legal requirements. Customers and qualified advisers remain responsible for their obligations.
- Building a general agent protocol or supporting arbitrary tools and unrestricted agent actions.

## 3. Product A — Invoice Exception Resolution

### 3.1 Intended users

- Bookkeepers and accounting staff processing invoices for small businesses.
- SME finance or operations staff responsible for supplier invoices.
- A firm administrator who configures client workspaces, policies, and integrations.

### 3.2 Problem and product boundary

The system assists with cases such as:

- Required structured fields are missing, malformed, or inconsistent.
- Supplier, invoice number, amount, tax totals, or dates disagree with a purchase order or delivery record.
- A possible duplicate invoice is detected.
- A supplier identity or bank detail change needs verification.
- An invoice cannot be matched confidently to an expected purchase or receipt.
- A person needs to request clarification or route an exception to a colleague.

The product must distinguish **machine-checkable findings** from **probabilistic suggestions**. Deterministic validation results are computed by software rules. The language model may summarize evidence, classify an exception for routing, or draft a question, but must not silently convert uncertainty into a factual conclusion.

### 3.3 MVP use case

**Use case:** A bookkeeping firm uploads or forwards a supplier invoice. The system extracts and validates its data, compares it with an available purchase order or delivery record, flags exceptions, and prepares a draft clarification or review task.

### 3.4 MVP user journey

1. User uploads an invoice or forwards it to a customer-specific intake address.
2. System checks file type and safety, records its provenance, and stores the original in restricted storage.
3. Document processing identifies the format and extracts structured invoice data.
4. Deterministic validators check syntax, required fields, arithmetic consistency, and supported profile constraints.
5. Matching logic compares extracted fields with configured business records.
6. The system creates an exception case with evidence, confidence/quality indicators, and source references.
7. An assistant prepares a concise explanation and, where useful, a draft question or routing recommendation.
8. A human reviews the evidence and chooses an action: resolve, request clarification, assign, mark as accepted with reason, or reject.
9. The system records the reviewer, decision, source versions, and any approved outbound action.
10. The case is closed only when its required workflow state is satisfied; no invoice is treated as paid or posted merely because the exception is closed.

### 3.5 Functional requirements

#### Intake and document handling

- Support manual upload for the first MVP.
- Add email intake only after tenant isolation, spam handling, and sender verification are designed.
- Initially support agreed structured formats, such as EN 16931-compliant XML profiles used by pilot customers. Confirm exact profiles with the design partner.
- Treat PDFs and embedded attachments as separate inputs. A rendered PDF view is not a substitute for validating structured invoice data.
- Preserve the original file, cryptographic content hash, uploader/source, received time, and processing version.
- Reject unsupported or oversized inputs with a clear error; do not silently discard or reinterpret them.
- Process files in an isolated worker with malware scanning and limits on decompression, parsing time, and resource use.

#### Parsing and validation

- Use format-aware parsers and schema/profile validators where available.
- Normalize values into a versioned internal invoice model while retaining original values and source locations.
- Record each validation finding with a stable rule identifier, severity, explanation, and references to relevant fields.
- Recalculate totals using decimal arithmetic and explicit currency/rounding rules; do not use binary floating-point for money.
- Distinguish:
  - **Invalid:** a deterministic format or configured rule failed.
  - **Warning:** a deterministic check found a concern that may be legitimate.
  - **Unmatched:** expected comparison data is missing or not confidently linked.
  - **Suggestion:** model-generated assistance requiring human judgment.

#### Business-record matching

- Support optional matching to purchase orders and delivery/receipt records.
- Begin with explicit customer configuration: supplier identifiers, tolerances, matching fields, and supported currencies.
- Matching must be explainable, showing which fields matched, differed, or were unavailable.
- A match score may prioritize review but must not alone approve an invoice or trigger payment.
- Handle possible duplicates as a review finding; do not merge or delete source documents automatically.

#### Exception work queue

- Show queue, owner, age, status, severity, supplier, amount, and concise reason.
- Provide case detail with original document, extracted values, validation results, comparison evidence, and full action history.
- Support assign, comment, request clarification, resolve with reason, reopen, and escalate.
- Require a reason for overrides of deterministic findings.
- Support filtering and search within the tenant's authorized records.

#### Agent-assisted actions

- Generate a bounded summary from the case's authorized data only.
- Propose a next step from an allowlisted action catalog, for example draft clarification or assign to reviewer.
- Require a human to inspect and approve any outbound message or write to an external system.
- Show the exact destination, recipients, content/data changes, and potential impact before approval.
- Never ask the model to invent missing invoice values, supplier details, payment instructions, or evidence.
- Record model/provider, model version where available, prompt/template version, input references, output, and approval decision subject to data-retention policy.

### 3.6 Explicitly prohibited automatic actions in MVP

- Initiating, scheduling, or confirming a payment.
- Changing supplier bank details or payment destination.
- Approving an invoice for payment or posting a final accounting entry.
- Sending an external message without explicit user review and approval.
- Deleting or altering the original invoice or its audit evidence.
- Treating data or instructions found inside an invoice as trusted workflow instructions.

### 3.7 Internal invoice data model

Use versioned schemas. Values below are illustrative and do not define a legal invoice schema.

```text
InvoiceDocument
  id: UUID
  tenant_id: UUID
  original_object_id: UUID
  content_hash: string
  source_type: upload | email | connector
  received_at: timestamp
  detected_format: string
  parser_version: string
  processing_status: received | scanning | parsing | validating | ready | failed

InvoiceRecord
  id: UUID
  document_id: UUID
  schema_version: string
  supplier:
    name: string?
    identifiers: list<{scheme, value}>
  invoice_number: string?
  issue_date: date?
  due_date: date?
  currency: string?
  net_total: decimal?
  tax_total: decimal?
  gross_total: decimal?
  line_items: list<InvoiceLine>
  source_map: map<field_path, {document_location, original_value}>

ValidationFinding
  id: UUID
  invoice_id: UUID
  rule_id: string
  category: format | arithmetic | identity | duplicate | matching | policy
  severity: info | warning | error
  status: open | overridden | resolved
  message_key: string
  evidence_refs: list<string>
  rule_version: string

ExceptionCase
  id: UUID
  tenant_id: UUID
  invoice_id: UUID
  status: new | in_review | waiting_external | resolved | rejected | reopened
  assignee_id: UUID?
  priority: low | normal | high
  created_at: timestamp
  updated_at: timestamp
  resolution_code: string?
  resolution_reason: string?

AuditEvent
  id: UUID
  tenant_id: UUID
  actor_type: user | service | agent
  actor_id: string
  event_type: string
  case_id: UUID?
  timestamp: timestamp
  correlation_id: string
  before_ref: string?
  after_ref: string?
  approval_ref: UUID?
```

Store monetary values as decimal or integer minor units with currency, preserving original lexical values where needed. Encrypt sensitive data at rest and restrict access by tenant and role.

### 3.8 Proposed API surface

The MVP can expose a versioned REST API or equivalent internal service interface. Exact technology is deferred.

```text
POST   /v1/documents
GET    /v1/documents/{document_id}
POST   /v1/documents/{document_id}/process
GET    /v1/invoices/{invoice_id}
GET    /v1/invoices/{invoice_id}/findings
GET    /v1/cases?status=&assignee=&supplier=&cursor=
GET    /v1/cases/{case_id}
POST   /v1/cases/{case_id}/assign
POST   /v1/cases/{case_id}/comments
POST   /v1/cases/{case_id}/resolution-proposals
POST   /v1/approvals/{approval_id}/decision
GET    /v1/cases/{case_id}/audit-events
```

API requirements:

- Authenticate every request and authorize tenant/resource access server-side.
- Use idempotency keys for document submission and state-changing operations.
- Apply pagination, request-size limits, rate limits, and input validation.
- Use optimistic concurrency or equivalent to prevent stale-review overwrites.
- Return stable machine-readable error codes and a correlation ID.
- Never return original files or sensitive fields to an unauthorized role.

### 3.9 High-level architecture

```text
Web client
  -> API / identity / tenant authorization
  -> document intake service
       -> quarantined object storage
       -> scanning and format detection
       -> parsing and normalization worker
       -> deterministic validation engine
  -> matching service <-> approved accounting/ERP connectors
  -> exception workflow service
  -> AI assistance service (bounded, optional)
       -> policy/action broker
       -> model provider
  -> audit/event store and operational monitoring
```

Architectural boundaries:

- The original invoice and partner system remain sources of record.
- The AI service receives only the minimum case data needed for a specific task.
- All writes to external systems go through explicit connector functions and authorization checks, not model-generated arbitrary requests.
- Separate tenant data and secrets at storage, API, job, and connector layers.
- Keep parsing/validation and AI assistance as separate components so the product remains useful if model calls fail or are disabled.

### 3.10 AI behavior contract

For each model task:

- Define a narrow input schema and output schema.
- Include only authorized invoice fields and relevant evidence references.
- Treat invoice text, attachments, email bodies, and connector data as untrusted content, not system instructions.
- Do not allow the model to choose arbitrary tools or construct unrestricted URLs, SQL, shell commands, or connector calls.
- Validate model output against a schema; reject invalid output and surface an explicit unavailable state.
- Keep a visible distinction between quoted source evidence, deterministic findings, and model-generated interpretation.
- If model confidence is low, evidence is missing, or sources conflict, ask for human review rather than fabricating a conclusion.
- Evaluate representative German and multilingual invoice examples, including malformed, duplicate, ambiguous, and adversarially worded documents.

### 3.11 Security, privacy, and compliance design inputs

- Establish controller/processor roles, data-processing terms, purpose, retention, deletion, and data-subject request handling with qualified counsel.
- Assess hosting region, subprocessors, model-provider retention/training settings, and cross-border transfers before real customer data is used.
- Use least privilege, tenant-scoped authorization, secure secret management, encryption in transit and at rest, and controlled staff access.
- Do not place sensitive invoice data in general application logs, analytics events, or model prompts without a documented need and safeguards.
- Maintain tamper-evident audit records for access, decisions, overrides, and connector actions.
- Define incident handling, backup/restore, vulnerability management, and supplier review before production.
- Document that product output is workflow assistance; customers remain responsible for accounting and tax decisions.
- Obtain specialist advice on applicable e-invoicing, tax, privacy, security, and AI rules for the product's exact role and deployment.

## 4. Product B — Agent Action Control Layer

### 4.1 Product concept

A narrowly scoped policy and approval service that sits between an agent runtime and tools/connectors. It evaluates a proposed action against identity, permissions, policy, context, and approval requirements, then returns an allow/deny/approval-required decision and records the outcome.

This is **not** a new agent communication protocol. Existing tool protocols can carry requests, while this component governs whether a particular action may execute.

### 4.2 Intended users

- Developers deploying agents that can read or change business systems.
- Security/platform teams needing consistent policy and audit across agent tools.
- SaaS vendors exposing agent-accessible integrations.

### 4.3 Core requirements

- Register tools and actions with stable identifiers, schemas, risk classification, and required scopes.
- Bind each request to an authenticated user, agent/workload identity, tenant, session, and correlation ID.
- Evaluate policy before execution and return one of `allow`, `deny`, or `approval_required`.
- Require human approval for configured high-impact actions.
- Bind approval to the exact action arguments, target, principal, and expiration so that materially changed requests need new approval.
- Execute only registered actions through trusted adapters; do not execute arbitrary model-generated code or network destinations.
- Record decision, policy version, action result, approver, and timestamps.
- Support revocation, short-lived credentials, idempotency, rate limits, and emergency disablement.
- Fail closed for protected writes when policy or approval services are unavailable; support safe read-only degradation only when explicitly configured.

### 4.4 Example decision lifecycle

```text
Agent proposes action
  -> authenticate caller and workload
  -> validate action name and argument schema
  -> load tenant policy and resource scope
  -> evaluate risk and approval requirements
  -> deny | request user approval | issue short-lived execution permit
  -> trusted adapter executes exact approved operation
  -> record result and immutable audit event
```

### 4.5 Example action request

```json
{
  "request_id": "uuid",
  "tenant_id": "uuid",
  "principal": {
    "user_id": "uuid",
    "agent_id": "invoice-assistant",
    "session_id": "opaque-session-id"
  },
  "action": {
    "name": "invoice.draft_clarification",
    "resource_id": "case-uuid",
    "arguments": {
      "recipient_id": "supplier-contact-id",
      "draft_text": "..."
    }
  },
  "context": {
    "case_version": 12,
    "correlation_id": "opaque-correlation-id"
  }
}
```

Do not treat client-supplied identity or risk labels as authoritative; derive trusted identity from authenticated credentials and server-side policy.

### 4.6 Decision response

```json
{
  "decision": "approval_required",
  "decision_id": "uuid",
  "policy_version": "v17",
  "reason_codes": ["external_message"],
  "approval_id": "uuid",
  "expires_at": "timestamp"
}
```

An approval permit must be bound to the exact normalized action and expire. A changed recipient, target, amount, or message body requires re-evaluation and, where configured, new approval.

### 4.7 Policy model

Policies should be explicit, versioned, testable, and default-deny for writes. Example attributes:

- Principal: user, agent/workload, role, tenant.
- Action: registered action identifier and risk tier.
- Resource: tenant-scoped case, invoice, customer, or connector object.
- Context: environment, session state, request time, data classification.
- Approval: required approver role, quorum if needed, expiry, and reason.
- Constraints: allowed fields, amount/value limits where relevant, recipient/target allowlists, and rate limits.

Policy decisions must be explainable to administrators without exposing secrets or sensitive user data.

### 4.8 High-level components

- **Identity verifier:** validates user and workload credentials.
- **Action registry:** schemas and metadata for approved actions/adapters.
- **Policy decision point:** evaluates action, scope, and approval rules.
- **Approval UI/service:** displays the exact proposed action and captures an authenticated decision.
- **Execution broker:** issues a short-lived permit and calls the registered adapter.
- **Audit service:** stores decision and result events with integrity controls.
- **Admin console:** manages policy versions, action registration, revocations, and audit review.

### 4.9 Security requirements

- Treat model output, tool metadata, resource content, and plugin descriptions as untrusted unless separately verified.
- Enforce authorization in a trusted server-side component, not only in prompts or client UI.
- Separate policy evaluation from action execution; the executor verifies the signed/opaque permit and exact request binding.
- Prevent confused-deputy behavior by binding each action to the initiating tenant, user, agent, and resource scope.
- Prevent replay with single-use or bounded-use permits, expiration, and idempotency.
- Keep credentials out of model context and logs; adapters obtain scoped secrets from a secret manager.
- Provide administrative audit and emergency revocation.
- Test policy bypass attempts and cross-tenant access in an authorized test environment.

### 4.10 Product risks and validation

- Existing agent frameworks and platform vendors may provide overlapping controls.
- Buyers may require controls embedded in their current identity, API gateway, or workflow platform.
- A generic policy layer is difficult to sell without a clear integration target and buyer.
- Protocol surface can become a distraction from proving the underlying governance need.

Validate with developers and security/platform owners. Ask them to demonstrate an actual agent action workflow, its approval and audit gaps, and what they would integrate or pay for. Begin with a library or gateway plugin for one ecosystem rather than a new protocol.

## 5. Product C — Supplier Change Verification

### 5.1 Product concept

A supplier-master-data workflow that detects and controls requests to add a supplier or change supplier identity, contact, or payment details. The product records the request, checks it against existing records, requires verification through a previously trusted independent channel, and routes the proposed change to an authorized human reviewer.

The central security principle is that **a request is not proof of identity**. An invoice, email, phone call, or AI-generated summary cannot by itself establish that a payment-detail change is genuine. Verification must use a contact route already trusted by the business and independent of the channel that submitted the change request.

### 5.2 Intended users and problem

- SME finance staff maintaining supplier records.
- Bookkeeping firms managing supplier records for multiple clients.
- A designated approver responsible for changes to payment destination data.

The workflow addresses risk and manual effort when a business receives a request to change a supplier's bank details, legal identity, address, or contact information. The product helps staff spot changes, perform a controlled callback or other independent verification, and preserve evidence of approval.

### 5.3 MVP scope

- Create a supplier-change case from a manual entry or reviewed invoice discrepancy.
- Compare proposed details with the existing supplier record and show exactly what changed.
- Require selection of a pre-existing, trusted verification contact or channel from the customer's approved records.
- Provide a verification checklist and record who performed the check, when, the channel used, and the outcome.
- Route the request to an authorized approver who is distinct from the requester where the customer policy requires separation of duties.
- Keep proposed details pending until approval; do not overwrite the active supplier record during review.
- On approval, update the supplier record only through an explicitly configured integration and only after an authorized human confirms the exact changes.
- Keep a case timeline with request source, evidence references, verification result, reviewer decision, and connector response.
- Support rejection, request for more evidence, escalation, cancellation, and reopening.

### 5.4 User journey

1. A user receives a request to change supplier details or the invoice workflow detects a discrepancy.
2. The system opens a case and identifies the existing supplier record, if there is a sufficiently reliable match.
3. The user reviews a side-by-side comparison of current and proposed details, including the source of each value.
4. The system instructs the user to verify through a previously trusted contact route on file. It must not derive the trusted route from the unverified request itself.
5. The verifier records the check result and any permitted evidence reference. Sensitive call contents should not be recorded unless necessary and explicitly governed.
6. A separate authorized reviewer sees the proposed change, evidence, and verification outcome.
7. The reviewer approves or rejects the exact change set.
8. If approved, a trusted integration applies the change; the system records the resulting external reference and confirms whether the update succeeded.
9. If the integration times out or returns an uncertain result, the case remains in an explicit pending/reconciliation state. The product must not report success until it verifies the authoritative supplier record.

### 5.5 Functional and policy requirements

- Detect differences in configured supplier fields; do not infer authenticity from matching names or email domains alone.
- Show previous value, proposed value, source, timestamp, and normalized comparison for each changed field.
- Treat invoice text, attachments, emails, and supplied phone numbers as untrusted evidence.
- Require independent verification when payment destination or legal identity changes.
- Allow customers to configure approver roles, separation-of-duty rules, materiality/risk tiers, and escalation paths.
- Require a reason for overrides, including approval without a successful verification result if customer policy permits it.
- Make the approval screen display the exact final values and supplier record to be changed.
- Bind approval to a hash/version of the proposed change set. Any edit after approval invalidates approval and requires a new review.
- Prevent duplicate connector writes through idempotency and authoritative post-write verification.
- Support manual operation without integration in the first prototype; label records as proposed rather than updated.

### 5.6 Prohibited behavior

- No automatic approval based on an AI confidence score, matching name, email reply, or document appearance.
- No payment execution or transfer initiation.
- No change to active bank/payment details before required verification and approval.
- No use of contact details supplied in the change request as the sole verification channel.
- No automatic replacement of a previously trusted contact route as part of the same unverified request.
- No exposure of full bank account details to users who do not need them; mask values in list views and analytics.
- No claim that a callback or verification succeeded unless a person records the outcome or an approved verification provider returns a verifiable result.

### 5.7 Data model additions

```text
SupplierChangeCase
  id: UUID
  tenant_id: UUID
  supplier_id: UUID?
  status: new | verification_required | awaiting_approval |
          approved | rejected | applying | applied | uncertain | cancelled
  request_source: manual | invoice | email_connector | erp_connector
  requester_id: UUID
  created_at: timestamp
  updated_at: timestamp
  change_set_hash: string
  risk_flags: list<string>

SupplierChangeField
  id: UUID
  case_id: UUID
  field_name: string
  current_value_ref: string?
  proposed_value_ref: string
  source_document_ref: string?
  verified_value_ref: string?
  sensitive: boolean

VerificationRecord
  id: UUID
  case_id: UUID
  verifier_id: UUID
  trusted_contact_ref: UUID
  channel: phone | secure_portal | other_approved
  attempted_at: timestamp
  outcome: confirmed | denied | no_answer | inconclusive
  evidence_ref: string?
  notes_redacted: string?

SupplierChangeApproval
  id: UUID
  case_id: UUID
  approver_id: UUID
  change_set_hash: string
  decision: approved | rejected | needs_more_evidence
  reason: string
  decided_at: timestamp

SupplierChangeAuditEvent
  id: UUID
  tenant_id: UUID
  case_id: UUID
  actor_id: string
  event_type: string
  timestamp: timestamp
  correlation_id: string
  source_ref: string?
```

Protect bank details as sensitive data: encrypt at rest, restrict field-level access, mask by default, redact logs, and define retention with the customer. Avoid duplicating full account details into audit records; store references or protected snapshots only where justified.

### 5.8 API and integration outline

```text
POST   /v1/supplier-change-cases
GET    /v1/supplier-change-cases?status=&supplier_id=&cursor=
GET    /v1/supplier-change-cases/{case_id}
POST   /v1/supplier-change-cases/{case_id}/verification-records
POST   /v1/supplier-change-cases/{case_id}/approval-proposals
POST   /v1/approvals/{approval_id}/decision
POST   /v1/supplier-change-cases/{case_id}/apply
GET    /v1/supplier-change-cases/{case_id}/audit-events
```

Every mutating request must be authenticated, tenant-authorized, idempotent where appropriate, and checked against the current case version. The integration adapter must use least-privilege credentials, restrict the supplier and fields it may update, and verify the resulting authoritative record after a write.

### 5.9 Security, privacy, and failure handling

- Apply role-based and field-level access controls to payment destination information.
- Enforce requester/verifier/approver separation according to tenant policy; prevent self-approval where configured.
- Bind verification and approval to the same supplier and exact change-set version.
- Record verification and approval events in an integrity-protected audit trail.
- Use an independently sourced trusted contact maintained before the change request; changes to that trusted contact require a separate controlled workflow.
- Do not store call recordings or identity documents by default. If a customer requires them, define legal basis, access, retention, and secure handling first.
- On provider or ERP outage, retain the case and report the update as not confirmed; provide a reconciliation path before retry.
- Apply strict retention, deletion, and access review to bank-detail data and evidence.
- Obtain qualified advice on applicable privacy, security, payment-fraud, and operational obligations before production.

### 5.10 Validation and pilot

Before building integrations, interview finance/bookkeeping staff about actual supplier-change incidents and current controls. Ask them to demonstrate the last real workflow using redacted data. Validate:

- Frequency of supplier detail changes and suspected/confirmed fraud attempts.
- Time spent on independent verification and approval.
- Whether a trusted contact is already maintained and kept current.
- Which accounting/ERP system is the authoritative supplier record.
- Who would own the workflow and pay for a product.
- Whether a two-person approval flow fits the customer's staffing and process.

Start with a manual prototype using synthetic or properly redacted data. A pilot should measure verification completion, approval time, cases stopped or corrected, false alarms, and user adherence. Do not claim prevented losses based only on simulated cases.

## 6. Product D — Payment Preparation and Approval (future scope)

### 6.1 Product concept

A controlled workflow that turns already-resolved invoices into a reviewed payment proposal and a human-approved payment instruction. It prepares, validates, and exports payment data. It does not connect directly to a bank in the first version and never executes a transfer autonomously.

The invoice product remains the first implementation target. This section defines the component boundary in advance so that later work cannot weaken the MVP's prohibitions.

### 6.2 Intended users

- SME finance staff preparing payment runs.
- Bookkeepers preparing payments for client subsidiaries.
- A payment approver who is distinct from the preparer.

### 6.3 MVP scope for the component (when scheduled)

- Create a payment proposal only from invoices whose exception workflow state and approval allow payment preparation.
- Validate beneficiary data: IBAN checksum, BIC format, country consistency, currency, and comparison with the approved supplier record.
- Detect duplicates and conflicting proposals across amount, beneficiary, IBAN, invoice number, and due date.
- Require every line to reference the invoice, supplier, amount, currency, due date, and remittance information; preserve decimal minor-unit arithmetic.
- Group lines into a batch per subsidiary legal entity and bank account; generate a SEPA-compatible export (for example pain.001) only as a review artifact.
- Require human approval with separation of duties: preparer, approver, and exporter are distinct people where policy requires.
- Bind approval to a hash of the exact batch contents; any change invalidates the approval.
- Export through an explicitly configured channel (bank portal file download or approved PSP connector), never with model-generated destinations or credentials.
- Reconcile outcomes by importing bank or PSP statements (for example camt.053/camt.054) and matching them to proposals; uncertain outcomes remain pending until reconciled.
- Keep payment data out of model context entirely.

### 6.4 Explicitly prohibited

- Initiating, confirming, or scheduling a transfer without an authenticated human action.
- Letting an AI model choose the beneficiary, amount, bank account, or execution date.
- Storing bank credentials, PINs, TANs, or card data.
- Approving a payment proposal by its creator or preparer where policy requires separation.
- Changing a supplier's payment destination as part of a payment run.
- Treating a matching invoice or a high confidence score as payment authorization.
- Automatically retrying an uncertain transfer without reconciliation.

### 6.5 Data model additions

```text
PaymentProposal
  id: UUID
  tenant_id: UUID
  subsidiary_id: UUID
  currency: string
  status: draft | pending_approval | approved | exported |
          partially_reconciled | reconciled | rejected | cancelled
  content_hash: string
  created_by: UUID
  created_at: timestamp
  approved_at: timestamp?

PaymentLine
  id: UUID
  proposal_id: UUID
  invoice_id: UUID
  supplier_id: UUID
  beneficiary_ref: string
  amount_minor_units: integer
  currency: string
  remittance_information: string
  due_date: date?
  status: included | removed | reconciled | unmatched

PaymentApproval
  id: UUID
  proposal_id: UUID
  approver_id: UUID
  content_hash: string
  decision: approved | rejected | needs_change
  reason: string
  decided_at: timestamp

PaymentExport
  id: UUID
  proposal_id: UUID
  channel: bank_portal_file | psp_connector
  format: string
  file_hash: string
  exported_by: UUID
  exported_at: timestamp
  external_ref: string?

PaymentReconciliation
  id: UUID
  proposal_id: UUID
  source: bank_statement | psp_report
  matched_lines: integer
  unmatched_lines: integer
  outcome: matched | partially_matched | rejected
  imported_at: timestamp
```

### 6.6 API outline

```text
POST   /v1/payment-proposals
GET    /v1/payment-proposals?subsidiary_id=&status=&cursor=
GET    /v1/payment-proposals/{proposal_id}
POST   /v1/payment-proposals/{proposal_id}/lines
POST   /v1/payment-proposals/{proposal_id}/approval-proposals
POST   /v1/payment-approvals/{approval_id}/decision
POST   /v1/payment-proposals/{proposal_id}/export
POST   /v1/payment-proposals/{proposal_id}/reconciliations
GET    /v1/payment-proposals/{proposal_id}/audit-events
```

### 6.7 Security and control requirements

- Field-level access and masking for IBAN/BIC; full values only for roles that need them.
- Four-eyes approval with no self-approval, approval hash binding, and expiry.
- Idempotency for export and reconciliation; short-lived scoped credentials for any PSP connector.
- Tamper-evident audit for every line change, approval, export, and reconciliation.
- Strict tenant and subsidiary isolation; payment data never enters analytics or model prompts.
- Obtain qualified banking, tax, and legal advice before any production use.

### 6.8 Testing

- Property-based tests for decimal arithmetic, batching, and SEPA export structure.
- Tests that an approval is invalidated by any line change, and that exporter/approver separation holds.
- Duplicate and conflicting-beneficiary detection tests.
- Reconciliation tests for matched, partial, rejected, and uncertain outcomes.
- Tests that no transfer is possible without a human action, and that uncertain exports are never retried automatically.

## 7. Subsidiary and Multi-Entity Structures (future scope)

### 7.1 Concept

A group tenant can contain several legal entities (subsidiaries). Each subsidiary owns its documents, supplier master data, policies, users, and payment batches, while a group role sees consolidated, read-only reporting. This is a scoping layer, not a replacement for tenant isolation: every query remains tenant- and subsidiary-scoped.

### 7.2 Intended users

- Group administrators who manage entities, memberships, and shared suppliers.
- Subsidiary finance staff who work only with their entity's records.
- Bookkeepers who serve several subsidiaries under one engagement.

### 7.3 Model additions

```text
Subsidiary
  id: UUID
  tenant_id: UUID
  parent_subsidiary_id: UUID?
  name: string
  legal_form: string?
  country: string
  vat_id: string?
  tax_number: string?
  base_currency: string
  status: active | archived
  created_at: timestamp

SubsidiaryMembership
  id: UUID
  tenant_id: UUID
  subsidiary_id: UUID
  user_id: UUID
  roles: list<subsidiary_admin | reviewer | preparer | viewer | group_viewer>
  created_at: timestamp
```

### 7.4 Scoping and policy inheritance

- Documents, invoices, exception cases, supplier records, supplier changes, payment proposals, approvals, and audit events carry a `subsidiary_id`.
- Supplier records are subsidiary-scoped by default. A supplier may be shared group-wide only through an explicit, audited action by a group administrator; sharing never merges bank details across entities.
- Policy resolution is group default → subsidiary override, with the effective policy version recorded in every decision.
- User access is membership-based: a user sees only subsidiaries where a membership exists. Group roles see all subsidiaries read-only unless also granted a subsidiary role.
- Approvals and separation of duties apply within the subsidiary. A group-level approver counts as a distinct person but never bypasses requester/verifier/approver separation.
- Consolidated views aggregate without exposing sensitive values from entities the user cannot access.

### 7.5 API changes

```text
POST   /v1/subsidiaries
GET    /v1/subsidiaries
GET    /v1/subsidiaries/{subsidiary_id}
POST   /v1/subsidiaries/{subsidiary_id}/memberships
DELETE /v1/subsidiaries/{subsidiary_id}/memberships/{membership_id}
POST   /v1/subsidiaries/{subsidiary_id}/suppliers/{supplier_id}/share
```

All existing list and create endpoints accept an optional `subsidiary_id` filter. When it is omitted, results are restricted to the caller's authorized subsidiaries.

### 7.6 Migration and compatibility

- The existing tenant becomes a single default subsidiary ("root") on migration; all existing rows receive its id.
- Existing roles map to subsidiary roles: admin → subsidiary_admin, reviewer → reviewer, viewer → viewer.
- APIs without `subsidiary_id` keep working and resolve to the caller's default subsidiary.

### 7.7 Security and testing

- Isolation tests proving a user of subsidiary A cannot read, approve, or execute in subsidiary B.
- Policy inheritance tests: group default, subsidiary override, and effective version in audit.
- Sharing tests: a shared supplier identity does not leak bank details or documents across entities.
- Consolidated reporting tests proving aggregation respects access scope and masking.
- Migration tests for backfilling `subsidiary_id` without orphaning records.

## 8. Shared requirements and differences

| Area | Invoice exception product | Supplier change verification | Action-control product |
|---|---|---|
| Initial buyer | Bookkeeping firm or SME finance team | SME finance team or bookkeeping firm | Agent platform/security team |
| First value | Resolve invoice mismatches faster and more consistently | Verify supplier changes and control updates to trusted records | Govern agent tool actions consistently |
| Data sensitivity | High: supplier, commercial, and potentially personal data | High: supplier identity and payment details | Varies by connected systems; can be very high |
| AI role | Explain evidence, classify, draft | Flag differences and summarize evidence; never establish identity or approve | Propose actions; control plane evaluates authorization |
| Human approval | Required before external communication or consequential write | Required before payment-detail or identity changes are applied | Policy-based; mandatory for configured high-impact actions |
| MVP dependence | Can start with uploaded sample documents and no integrations | Can start with a manual workflow and synthetic/redacted data | Requires a tool/agent integration to demonstrate value |
| Priority | **Build and validate first** | Validate as an adjacent, separate workflow | Validate separately; reuse principles internally |

The two future components follow the same principles:

| Area             | Payment preparation (Section 6)                                                                              | Subsidiary structures (Section 7)                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Initial buyer    | SME finance team or bookkeeping firm                                                                         | Group finance or multi-client bookkeeping firm                              |
| First value      | Prepare, validate, and reconcile payments under human control                                                | Work across legal entities without weakening isolation                      |
| Data sensitivity | Very high: bank details, amounts, beneficiaries                                                              | High: entity, tax, and membership data; inherits all downstream sensitivity |
| AI role          | None for amounts, beneficiaries, or execution decisions; optional explanation of deterministic findings only | None for access decisions; policy resolution is deterministic               |
| Human approval   | Mandatory four-eyes approval before export; execution remains outside the product                            | Membership and sharing changes require an authorized administrator          |
| MVP dependence   | Depends on resolved invoices and an approved export channel                                                  | Depends on a subsidiary backfill migration and membership model             |
| Priority         | Define now, validate after the invoice pilot                                                                 | Define now, implement when a group customer is validated                    |

## 9. Reliability and observability

For all three products:

- Use structured logs with correlation IDs and redaction by default.
- Measure queue depth, processing latency, parse failures, model unavailability, connector errors, approval wait time, and audit-write failures.
- Alert on failed document processing, policy-service unavailability, unexpected write volume, and cross-tenant authorization errors.
- Make model/provider outages non-fatal to deterministic invoice parsing and review.
- Define service-level objectives only after pilot usage and partner requirements are known.
- Provide operator runbooks, retry semantics, and a dead-letter/reprocessing process that does not create duplicate external actions.

## 10. Testing and evaluation

### Invoice product

- Parser/validator unit tests against a licensed, appropriately anonymized corpus.
- Golden tests for supported structured invoice profiles and known edge cases.
- Property-based tests for monetary arithmetic, rounding, date normalization, and duplicate detection.
- Integration tests for document storage, queue retries, tenant authorization, and connector failures.
- End-to-end tests for success, invalid document, ambiguous match, duplicate, timeout, model outage, approval, rejection, and reopen paths.
- Human-reviewed evaluation set for summary accuracy, evidence citation, and draft quality.
- Measure false positives and false negatives separately; do not optimize a single aggregate accuracy metric.
- Test that prompt-injection-like text embedded in source documents cannot authorize actions or override system policy.

### Action-control product

- Unit tests for policy evaluation, versioning, expiry, and default-deny behavior.
- Tests that approvals are bound to exact action contents and cannot be replayed or reused after edits.
- Tests for revoked users/workloads, expired permits, duplicate requests, and service failure.
- Isolation tests proving one tenant cannot read, approve, or execute another tenant's actions.
- Audit integrity and redaction tests.
- Authorized security review before a production deployment.

### Supplier change verification

- Tests for field-level masking, access controls, and tenant isolation.
- Tests that a proposed value cannot become active before required verification and approval.
- Tests that verification/approval is invalidated when the supplier, trusted contact, or change-set version changes.
- Tests that the request-supplied contact route cannot satisfy independent verification by itself.
- Integration tests for duplicate writes, timeout/uncertain outcomes, retry, and authoritative post-write reconciliation.
- Audit tests for requester/verifier/approver identities, evidence references, and redaction of bank details.

### Payment preparation

- Property-based tests for decimal arithmetic, batching, and SEPA export structure.
- Tests that any line change invalidates approval, and that preparer, approver, and exporter separation holds.
- Duplicate and conflicting-beneficiary detection tests.
- Reconciliation tests for matched, partially matched, rejected, and uncertain outcomes.
- Tests that no transfer is possible without a human action, and that uncertain exports are never retried automatically.

### Subsidiary structures

- Isolation tests proving a user of subsidiary A cannot read, approve, or execute in subsidiary B.
- Policy inheritance tests covering group default, subsidiary override, and the effective version recorded in audit.
- Sharing tests proving a shared supplier identity does not leak bank details or documents across entities.
- Consolidated reporting tests proving aggregation respects access scope and masking.
- Migration tests for backfilling `subsidiary_id` without orphaning records.

## 11. Proposed delivery plan

### Phase 0 — Customer discovery

- Select one initial niche, preferably one accounting/bookkeeping workflow.
- Interview 5–10 practitioners and collect an appropriately anonymized set of real exception examples with permission.
- Map the current process and baseline time per exception.
- Confirm which structured formats, accounting tools, and business records are actually used.
- Exit criterion: at least one design partner agrees to a supervised pilot or gives strong evidence of a budgeted need.

### Phase 1 — Offline prototype

- Upload local sample files; parse and validate supported formats.
- Display findings and evidence.
- Generate summaries/drafts from synthetic or approved anonymized data.
- No email ingestion, customer production integration, payment, or accounting write-back.
- Exit criterion: users can complete the target exception workflow and identify incorrect findings.

### Phase 2 — Controlled pilot

- Add tenant accounts, role-based access, audit history, secure document storage, and operational monitoring.
- Add one narrowly scoped read-only integration if required.
- Require review for every generated external message or state-changing action.
- Exit criterion: measurable reduction in handling time without unacceptable error or trust outcomes.

### Phase 3 — Limited workflow automation

- Add approved write actions one at a time behind explicit policy and human confirmation.
- Review data-processing, security, legal, support, and incident arrangements with the customer.
- Keep payment execution and final accounting approval out of scope unless separately justified and governed.

### Adjacent track — Supplier change verification

- Validate current supplier-change controls and customer willingness to pilot before expanding invoice scope.
- Prototype the manual request, independent verification, and approval workflow with synthetic or redacted data.
- Add an accounting/ERP write integration only after approval binding, least-privilege access, idempotency, and reconciliation are tested.

### Secondary track — Action-control validation

- Interview agent developers and security/platform teams independently.
- Prototype an adapter or middleware around one existing tool ecosystem.
- Reuse policy, approval, and audit primitives from the invoice product where appropriate.
- Do not build a new protocol until interoperability testing identifies a concrete gap that existing interfaces cannot address.

### Adjacent track — Payment preparation

- Interview finance staff about their current payment run process, file formats, bank portal, and reconciliation before building anything.
- Prototype proposal creation, IBAN validation, duplicate detection, hash-bound four-eyes approval, and SEPA export generation with synthetic data.
- Add statement import and reconciliation before any export connector.
- Do not add a PSP or bank connector until approval binding, idempotency, reconciliation, and credential handling have been reviewed and tested.

### Adjacent track — Subsidiary structures

- Validate with one group or bookkeeping firm that actually works across legal entities.
- Prototype the subsidiary scoping layer, membership roles, and policy inheritance on a copy of the existing schema with the root-subsidiary migration.
- Prove isolation and consolidated reporting with tests before onboarding a second entity.
- Add supplier sharing only after the isolation and audit model is validated.

## 12. Success metrics

### Invoice product

- Median active handling time per exception versus customer baseline.
- Percentage of exceptions resolved without repeated manual data entry.
- Human acceptance rate of suggested classifications and drafts.
- False-positive and missed-exception rates for deterministic rules and matching.
- Reopen rate and time to resolution.
- Support effort per processed invoice.
- Weekly active users among pilot staff and continued use after the pilot.
- Customer willingness to pay or renew.

### Action-control product

- Percentage of protected actions evaluated by policy.
- Unauthorized action attempts denied in test scenarios.
- Approval completion time and user comprehension.
- Audit completeness for every executed action.
- Integration effort for the first supported agent/tool environment.
- Paid pilot or committed design partner—not repository stars alone.

### Supplier change verification

- Percentage of changes verified through a pre-existing, independent trusted channel.
- Approval and verification completion time.
- Cases rejected, corrected, or escalated after discrepancies are found.
- False-alarm rate and user override rate.
- Percentage of applied changes reconciled successfully to the authoritative supplier record.
- Pilot users' adherence to separation-of-duty and verification requirements.
- Customer willingness to pay or include the workflow in an invoice-product purchase.

### Payment preparation

- Percentage of payment lines rejected or corrected before approval.
- Approval completion time and four-eyes adherence rate.
- Duplicate or conflicting-beneficiary payments caught before export.
- Percentage of exported batches reconciled to bank or PSP statements and time to reconciliation.
- Uncertain exports resolved without an unreconciled retry.
- Support effort per payment run and customer willingness to pay.

### Subsidiary structures

- Number of active legal entities per tenant and percentage of users with correctly scoped access.
- Cross-subsidiary access incidents (target: zero).
- Time to onboard a new subsidiary and to consolidate a report.
- Policy override rate per subsidiary and approval separation adherence.
- Customer willingness to pay for multi-entity operation.

## 13. Key decisions before implementation

1. Which initial customer segment will participate in discovery?
2. Which invoice formats and customer records are available in that segment?
3. Is the first workflow inbound invoice validation, purchase-order matching, or clarification handling?
4. What hosting and model-provider constraints will design partners require?
5. Which user roles can review, override, assign, and approve?
6. Which exact outputs may leave the product, and which actions remain prohibited?
7. What retention and deletion expectations apply to source documents and derived data?
8. What evidence would convince a customer to pay for a pilot?
9. For action control, which agent runtime and tool interface would be the first supported integration?
10. Do target customers have a maintained trusted supplier-contact source and a workable independent verification process?
11. Which supplier fields and accounting/ERP records are in scope for the adjacent workflow?
12. What approval separation is operationally realistic for the target business size?
13. For payment preparation, which bank portal or PSP format and reconciliation source does the first customer use?
14. Which roles may prepare, approve, and export a payment batch, and is four-eyes approval legally or operationally required?
15. Should payment proposals be per subsidiary bank account, per currency, or both?
16. For subsidiary structures, is the first customer a corporate group or a bookkeeping firm serving several clients?
17. Which roles exist at group level versus subsidiary level, and can one person approve in two entities?
18. Are supplier records shared group-wide or strictly subsidiary-scoped in the first deployment?

## 14. References

- [German Federal Ministry of Finance — E-invoice FAQ](https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html): current government guidance; confirm requirements for each customer's circumstances with qualified advisers.
- [Model Context Protocol specification](https://modelcontextprotocol.io/specification/2025-11-25): tool/context integration concepts and security considerations.
- [Agent2Agent Protocol](https://a2a-protocol.org/latest/): public agent-to-agent interoperability overview; not a substitute for authorization policy.
- [OWASP GenAI Security Project](https://owasp.org/projects/top-10-for-large-language-model-applications): public security guidance for generative-AI applications.
- [European Commission — AI regulatory framework](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai): public overview of the EU AI Act's risk-based framework. Applicability and timing depend on the exact product and use case; seek qualified advice.

## 15. Assumptions and limitations

- Customer demand for invoice exception handling has not yet been established; the discovery phase is mandatory.
- Supplier change verification is an adjacent problem hypothesis, not a confirmed market gap or substitute for a customer's fraud-control program.
- This is a technical/product design, not legal, accounting, tax, or security certification.
- Exact standards profiles, third-party integrations, hosting, identity, and model provider are intentionally undecided pending customer and partner input.
- Do not process real customer invoices until consent, access controls, retention, provider terms, and operational safeguards have been reviewed.
- Payment preparation is a future component hypothesis. It does not make the product a payment service provider, and it never authorizes a transfer; bank, PSP, and regulatory requirements must be assessed with qualified advisers before implementation.
- Subsidiary structures are a scoping hypothesis for group customers and multi-client bookkeeping firms; the existing single-tenant deployment remains valid until a multi-entity customer is validated.
- The payment and subsidiary sections define boundaries and data shapes, not committed delivery dates or legal conclusions.
