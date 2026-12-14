import { BoundedAssistant, DeterministicStubProvider, type ModelProvider } from "@invoice/ai";
import {
  createObjectStoreFromEnv,
  createRepositories,
  getDatabase,
  type Database,
  type ObjectStore,
  type Repositories,
} from "@invoice/infra";
import { defaultProcessingPipeline, type ProcessingPipeline } from "@invoice/processing";
import type { UUID } from "@invoice/domain";
import {
  createSupplierDirectoryAdapter,
  type SupplierDirectoryAdapter,
} from "./supplier-directory";

export interface ServiceContext {
  db: Database;
  repos: Repositories;
  store: ObjectStore;
  assistant: BoundedAssistant;
  pipeline: ProcessingPipeline;
  supplierDirectory: SupplierDirectoryAdapter;
}

export interface ServiceContextOptions {
  db?: Database;
  store?: ObjectStore;
  provider?: ModelProvider;
  pipeline?: ProcessingPipeline;
  supplierDirectory?: SupplierDirectoryAdapter;
}

export function createServiceContext(options: ServiceContextOptions = {}): ServiceContext {
  const db = options.db ?? getDatabase();
  const repos = createRepositories(db);
  return {
    db,
    repos,
    store: options.store ?? createObjectStoreFromEnv(),
    assistant: new BoundedAssistant(options.provider ?? new DeterministicStubProvider()),
    pipeline: options.pipeline ?? defaultProcessingPipeline(),
    supplierDirectory: options.supplierDirectory ?? createSupplierDirectoryAdapter(db, repos),
  };
}

let sharedContext: ServiceContext | undefined;

export function getServiceContext(): ServiceContext {
  if (!sharedContext) sharedContext = createServiceContext();
  return sharedContext;
}

export function setServiceContext(context: ServiceContext | undefined): void {
  sharedContext = context;
}

export function runIdempotent<T>(
  context: ServiceContext,
  tenantId: UUID,
  scope: string,
  key: string,
  work: () => T,
): T {
  const cached = context.repos.idempotency.get(tenantId, scope, key);
  if (cached !== null) return cached as T;
  const result = work();
  context.repos.idempotency.put(tenantId, scope, key, result);
  return result;
}
