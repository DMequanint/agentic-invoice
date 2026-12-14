export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertEnvironment, startTracing } = await import("@invoice/infra");
  assertEnvironment();
  await startTracing({ serviceName: "agentic-invoice-web" });
}
