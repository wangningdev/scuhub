import { createClient } from "@supabase/supabase-js";
import { sourceRegistrationRows } from "../../src/data/sources";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server_configuration_missing");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await db.from("sources").upsert(sourceRegistrationRows, { onConflict: "id" }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error("source_registration_failed");
  console.log(JSON.stringify({
    count: sourceRegistrationRows.filter((source) => source.enabled).length,
    sourceIds: sourceRegistrationRows.filter((source) => source.enabled).map((source) => source.id),
    disabledSourceIds: sourceRegistrationRows.filter((source) => !source.enabled).map((source) => source.id),
  }));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error && /^(server_configuration_missing|source_registration_failed)$/.test(error.message)
    ? error.message : "source_registration_failed");
  process.exitCode = 1;
});
