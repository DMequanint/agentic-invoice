import { listEmailIntakes } from "@invoice/services";
import { route } from "@/lib/api";

export const GET = route(async (context) => listEmailIntakes(context.services, context.principal));
