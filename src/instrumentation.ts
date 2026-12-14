export async function register() {
  // Migrations need Node APIs; skip the edge runtime. NEXT_RUNTIME is set by Next itself.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runMigrations } = await import("@/db/migrate");
    await runMigrations();
    // An eval run lives in the server process, so one still marked as running was cut off.
    const [{ db }, { interruptRunning }] = await Promise.all([import("@/db/client"), import("@/lib/evals/runs")]);
    await interruptRunning(db);
  }
}
