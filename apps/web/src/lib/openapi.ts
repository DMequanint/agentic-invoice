type Method = "GET" | "POST" | "PUT";

interface EndpointFlags {
  idempotency?: boolean;
  ifMatch?: boolean;
  json?: boolean;
  multipart?: boolean;
  intakeToken?: boolean;
  status?: number;
}

interface Endpoint {
  method: Method;
  path: string;
  summary: string;
  flags?: EndpointFlags;
}

const ENDPOINTS: Endpoint[] = [
  {
    method: "POST",
    path: "/documents",
    summary: "Upload an invoice document",
    flags: { idempotency: true, multipart: true, status: 201 },
  },
  { method: "GET", path: "/documents/{id}", summary: "Get a document" },
  { method: "POST", path: "/documents/{id}/process", summary: "Process a stored document" },
  { method: "GET", path: "/invoices/{id}", summary: "Get an invoice" },
  { method: "GET", path: "/invoices/{id}/findings", summary: "List findings for an invoice" },
  {
    method: "POST",
    path: "/findings/{id}/override",
    summary: "Override a finding with a reason",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  { method: "GET", path: "/cases", summary: "List exception cases" },
  { method: "GET", path: "/cases/{id}", summary: "Get a case with evidence and history" },
  {
    method: "POST",
    path: "/cases/{id}/assign",
    summary: "Assign a case",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/cases/{id}/comments",
    summary: "Add a case comment",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/cases/{id}/escalate",
    summary: "Escalate a case",
    flags: { idempotency: true, ifMatch: true },
  },
  {
    method: "POST",
    path: "/cases/{id}/reopen",
    summary: "Reopen a case",
    flags: { idempotency: true, ifMatch: true },
  },
  {
    method: "POST",
    path: "/cases/{id}/resolution",
    summary: "Resolve a case",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/cases/{id}/resolution-proposals",
    summary: "Create a resolution proposal",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  { method: "POST", path: "/cases/{id}/summary", summary: "Generate a bounded AI case summary" },
  { method: "GET", path: "/cases/{id}/audit-events", summary: "List audit events for a case" },
  {
    method: "POST",
    path: "/approvals/{id}/decision",
    summary: "Decide an approval",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/suppliers", summary: "List suppliers" },
  {
    method: "POST",
    path: "/suppliers",
    summary: "Create a supplier",
    flags: { idempotency: true, json: true },
  },
  {
    method: "GET",
    path: "/suppliers/{id}/trusted-contacts",
    summary: "List trusted contacts for a supplier",
  },
  {
    method: "POST",
    path: "/suppliers/{id}/trusted-contacts",
    summary: "Add a trusted contact",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/supplier-change-policy", summary: "Get the supplier-change policy" },
  {
    method: "PUT",
    path: "/supplier-change-policy",
    summary: "Update the supplier-change policy",
    flags: { idempotency: true, json: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases",
    summary: "Create a supplier-change case",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/supplier-change-cases", summary: "List supplier-change cases" },
  { method: "GET", path: "/supplier-change-cases/{id}", summary: "Get a supplier-change case" },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/verification-records",
    summary: "Record an independent verification",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/approval-proposals",
    summary: "Propose an approval for the change set",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/amend",
    summary: "Amend the proposed change set",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/apply",
    summary: "Apply an approved change set",
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/reconcile",
    summary: "Reconcile an uncertain apply",
    flags: { idempotency: true, ifMatch: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/cancel",
    summary: "Cancel a supplier-change case",
    flags: { idempotency: true, ifMatch: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/reopen",
    summary: "Reopen a supplier-change case",
    flags: { idempotency: true, ifMatch: true },
  },
  {
    method: "POST",
    path: "/supplier-change-cases/{id}/escalate",
    summary: "Escalate a supplier-change case",
    flags: { idempotency: true, ifMatch: true, json: true },
  },
  {
    method: "GET",
    path: "/supplier-change-cases/{id}/audit-events",
    summary: "List audit events for a supplier-change case",
  },
  { method: "GET", path: "/subsidiaries", summary: "List subsidiaries" },
  {
    method: "POST",
    path: "/subsidiaries",
    summary: "Create a subsidiary",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/subsidiaries/{id}/memberships", summary: "List subsidiary memberships" },
  {
    method: "POST",
    path: "/subsidiaries/{id}/memberships",
    summary: "Add a subsidiary membership",
    flags: { json: true },
  },
  {
    method: "GET",
    path: "/subsidiaries/report",
    summary: "Group report per accessible subsidiary",
  },
  {
    method: "POST",
    path: "/subsidiaries/{id}/suppliers/{supplierId}/share",
    summary: "Share a supplier group-wide",
    flags: { idempotency: true },
  },
  {
    method: "POST",
    path: "/payment-proposals",
    summary: "Create a payment proposal",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/payment-proposals", summary: "List payment proposals" },
  { method: "GET", path: "/payment-proposals/{id}", summary: "Get a payment proposal" },
  {
    method: "POST",
    path: "/payment-proposals/{id}/approval-proposals",
    summary: "Propose a payment approval",
    flags: { idempotency: true },
  },
  {
    method: "POST",
    path: "/payment-proposals/{id}/export",
    summary: "Export an approved payment proposal",
    flags: { idempotency: true },
  },
  {
    method: "POST",
    path: "/payment-proposals/{id}/reconciliations",
    summary: "Import a reconciliation",
    flags: { idempotency: true, json: true },
  },
  {
    method: "POST",
    path: "/payment-approvals/{id}/decision",
    summary: "Decide a payment approval",
    flags: { idempotency: true, json: true },
  },
  {
    method: "POST",
    path: "/purchase-orders",
    summary: "Register a purchase order",
    flags: { idempotency: true, json: true },
  },
  {
    method: "POST",
    path: "/email-intake",
    summary: "Submit an invoice email",
    flags: { intakeToken: true, json: true, status: 201 },
  },
  { method: "GET", path: "/email-intakes", summary: "List email intakes" },
  { method: "GET", path: "/email-intake-token", summary: "Get intake token metadata" },
  { method: "POST", path: "/email-intake-token", summary: "Issue or rotate the intake token" },
  { method: "GET", path: "/email-senders", summary: "List the sender allowlist" },
  {
    method: "POST",
    path: "/email-senders",
    summary: "Add a sender allowlist entry",
    flags: { json: true },
  },
  { method: "GET", path: "/pilot-metrics", summary: "Get tenant pilot metrics" },
  { method: "GET", path: "/operations/jobs", summary: "List open processing jobs" },
  {
    method: "POST",
    path: "/operations/jobs/{id}/retry",
    summary: "Retry a dead-letter job",
    flags: { idempotency: true },
  },
  {
    method: "POST",
    path: "/operations/approvals/{id}/revoke",
    summary: "Revoke a pending approval",
    flags: { idempotency: true, json: true },
  },
  { method: "GET", path: "/operations/actions", summary: "List registered actions" },
];

const QUERY_PARAMETERS: Record<string, string[]> = {
  "/cases": ["status", "assignee", "supplier", "cursor"],
  "/supplier-change-cases": ["status", "supplier_id", "cursor"],
  "/payment-proposals": ["subsidiary_id", "status", "cursor"],
};

const TAGS = [
  "documents",
  "invoices",
  "findings",
  "cases",
  "approvals",
  "suppliers",
  "supplier-changes",
  "subsidiaries",
  "payments",
  "email",
  "operations",
];

function tagOf(path: string): string {
  if (path.startsWith("/supplier-change")) return "supplier-changes";
  if (path.startsWith("/payment") || path.startsWith("/purchase-orders")) return "payments";
  if (path.startsWith("/email")) return "email";
  if (path === "/pilot-metrics") return "operations";
  return path.split("/")[1] ?? "operations";
}

function operationId(method: string, path: string): string {
  const segments = path
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/[{}]/g, ""));
  return `${method.toLowerCase()}_${segments.join("_")}`;
}

function pathParameters(path: string) {
  return [...path.matchAll(/\{(\w+)\}/g)].map((match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
}

function parameters(endpoint: Endpoint) {
  const result: unknown[] = [...pathParameters(endpoint.path)];
  if (endpoint.flags?.idempotency) result.push({ $ref: "#/components/parameters/IdempotencyKey" });
  if (endpoint.flags?.ifMatch) result.push({ $ref: "#/components/parameters/IfMatch" });
  for (const name of QUERY_PARAMETERS[endpoint.path] ?? []) {
    result.push({
      name,
      in: "query",
      required: false,
      schema: { type: "string" },
    });
  }
  return result;
}

function requestBody(endpoint: Endpoint) {
  if (endpoint.flags?.multipart) {
    return {
      required: true,
      content: {
        "multipart/form-data": {
          schema: {
            type: "object",
            required: ["file"],
            properties: { file: { type: "string", format: "binary" } },
          },
        },
      },
    };
  }
  if (endpoint.flags?.json) {
    return {
      required: true,
      content: {
        "application/json": { schema: { type: "object", additionalProperties: true } },
      },
    };
  }
  return undefined;
}

function operation(endpoint: Endpoint) {
  const successStatus = String(endpoint.flags?.status ?? 200);
  const body = requestBody(endpoint);
  return {
    operationId: operationId(endpoint.method, endpoint.path),
    summary: endpoint.summary,
    tags: [tagOf(endpoint.path)],
    security: endpoint.flags?.intakeToken ? [{ intakeToken: [] }] : [{ sessionCookie: [] }],
    parameters: parameters(endpoint),
    ...(body ? { requestBody: body } : {}),
    responses: {
      [successStatus]: {
        description: "Success",
        headers: {
          "x-correlation-id": { $ref: "#/components/headers/CorrelationId" },
        },
        content: { "application/json": { schema: {} } },
      },
      "400": { $ref: "#/components/responses/BadRequest" },
      "401": { $ref: "#/components/responses/Unauthorized" },
      "403": { $ref: "#/components/responses/Forbidden" },
      "404": { $ref: "#/components/responses/NotFound" },
      "409": { $ref: "#/components/responses/Conflict" },
      "413": { $ref: "#/components/responses/TooLarge" },
      "415": { $ref: "#/components/responses/UnsupportedMediaType" },
      "429": { $ref: "#/components/responses/RateLimited" },
      "500": { $ref: "#/components/responses/ServerError" },
    },
  };
}

function errorResponse(code: string, description: string) {
  return {
    description,
    headers: { "x-correlation-id": { $ref: "#/components/headers/CorrelationId" } },
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
        example: {
          error: {
            code,
            message: description,
            details: {},
            correlationId: "corr_00000000-0000-0000-0000-000000000000",
          },
        },
      },
    },
  };
}

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of ENDPOINTS) {
    paths[endpoint.path] ??= {};
    paths[endpoint.path]![endpoint.method.toLowerCase()] = operation(endpoint);
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Agentic Invoice API",
      version: "1.0.0",
      description:
        "Invoice exception resolution, supplier change verification, and guarded action control. All endpoints are tenant-scoped and require an authenticated session unless stated otherwise.",
    },
    servers: [{ url: "/api/v1" }],
    tags: TAGS.map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "agentic-invoice.session_token",
          description:
            "Better Auth session cookie, prefixed with __Secure- when served over HTTPS.",
        },
        intakeToken: {
          type: "apiKey",
          in: "header",
          name: "x-intake-token",
          description: "Tenant-scoped email intake token.",
        },
      },
      parameters: {
        IdempotencyKey: {
          name: "Idempotency-Key",
          in: "header",
          required: true,
          description: "Makes state-changing requests safely retryable.",
          schema: { type: "string", maxLength: 200 },
        },
        IfMatch: {
          name: "If-Match",
          in: "header",
          required: true,
          description: "Current resource version; stale versions are rejected with 409.",
          schema: { type: "string", example: "3" },
        },
      },
      headers: {
        CorrelationId: {
          description: "Request correlation identifier, echoed from the request when provided.",
          schema: { type: "string" },
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message", "correlationId"],
              properties: {
                code: { type: "string", description: "Stable machine-readable error code." },
                message: { type: "string", description: "Localized human-readable message." },
                details: { type: "object", additionalProperties: true },
                correlationId: { type: "string" },
              },
            },
          },
        },
      },
      responses: {
        BadRequest: errorResponse("BAD_REQUEST", "Invalid request"),
        Unauthorized: errorResponse("UNAUTHORIZED", "Not signed in"),
        Forbidden: errorResponse("FORBIDDEN", "Missing role or tenant access"),
        NotFound: errorResponse("NOT_FOUND", "Resource not found"),
        Conflict: errorResponse("VERSION_CONFLICT", "Version conflict or invalid state"),
        TooLarge: errorResponse("FILE_TOO_LARGE", "Request or file exceeds the size limit"),
        UnsupportedMediaType: errorResponse("UNSUPPORTED_MEDIA_TYPE", "Unsupported file type"),
        RateLimited: errorResponse("RATE_LIMITED", "Too many requests"),
        ServerError: errorResponse("INTERNAL", "Internal error"),
      },
    },
  };
}
