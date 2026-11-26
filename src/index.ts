import { app } from "./app.js";
import { DATA_DIR, initStorage } from "./storage.js";

const PORT = Number(process.env.PORT) || 4040;
const HOST = "0.0.0.0"; // required so the app is reachable from outside the container

async function main(): Promise<void> {
  await initStorage();

  const server = app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
    console.log(`Data directory: ${DATA_DIR}`);
  });

  // Docker sends SIGTERM on "docker stop". Without a handler, Node as PID 1
  // ignores it and Docker has to wait about 10 seconds before killing it.
  const shutdown = (signal: string): void => {
    console.log(`${signal} received, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref(); // safety net
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});