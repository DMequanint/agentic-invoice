import { inngest, inngestFunctions } from "@invoice/jobs";
import { serve } from "inngest/next";

export const { GET, POST, PUT } = serve({ client: inngest, functions: inngestFunctions });
