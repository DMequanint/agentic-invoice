import { assertEnvironment, startTracing } from "@invoice/infra";

assertEnvironment();

startTracing({ serviceName: "agentic-invoice-web" }).catch(() => undefined);
