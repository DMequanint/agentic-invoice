import {
  assistantInputSchema,
  assistantOutputSchema,
  type AssistantInput,
  type AssistantOutput,
} from "./schemas";
import type { ModelProvider } from "./provider";

export const PROMPT_VERSION = "case-summary-v2";

export interface AssistantResult {
  status: "ok" | "unavailable";
  output: AssistantOutput | null;
  provider: string;
  model: string;
  promptVersion: string;
  inputRefs: string[];
  reason: string | null;
}

export class BoundedAssistant {
  constructor(
    private readonly provider: ModelProvider,
    private readonly promptVersion: string = PROMPT_VERSION,
  ) {}

  async summarize(input: AssistantInput): Promise<AssistantResult> {
    const parsed = assistantInputSchema.safeParse(input);
    if (!parsed.success) {
      return this.unavailable(
        "invalid_input",
        parsed.error.issues.slice(0, 3).map((issue) => issue.path.join(".")),
      );
    }

    let raw: unknown;
    try {
      raw = await this.provider.generate(parsed.data);
    } catch {
      return this.unavailable("model_unavailable");
    }

    const output = assistantOutputSchema.safeParse(raw);
    if (!output.success) {
      return this.unavailable("invalid_model_output");
    }

    const inputRefs = [...parsed.data.findings.flatMap((finding) => finding.evidenceRefs)].slice(
      0,
      20,
    );

    return {
      status: "ok",
      output: output.data,
      provider: this.provider.id,
      model: this.provider.model,
      promptVersion: this.promptVersion,
      inputRefs,
      reason: null,
    };
  }

  private unavailable(reason: string, inputRefs: string[] = []): AssistantResult {
    return {
      status: "unavailable",
      output: null,
      provider: this.provider.id,
      model: this.provider.model,
      promptVersion: this.promptVersion,
      inputRefs,
      reason,
    };
  }
}
