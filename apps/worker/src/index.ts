const service = "metroschedule-worker";

console.info(`[${service}] Worker scaffold started.`);
console.info("Scheduling queue and YouTube publishing integration are not configured yet.");

// The production worker will claim due jobs, publish idempotently,
// retry transient failures, and record final job status.
const shutdown = (signal: string) => {
  console.info(`[${service}] Received ${signal}; shutting down.`);
  process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
