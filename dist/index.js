"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const app_js_1 = require("./app.js");
const storage_js_1 = require("./storage.js");
const PORT = Number(process.env.PORT) || 4040;
const HOST = "0.0.0.0"; // required so the app is reachable from outside the container
async function main() {
    await (0, storage_js_1.initStorage)();
    const server = app_js_1.app.listen(PORT, HOST, () => {
        console.log(`Server running on http://${HOST}:${PORT}`);
        console.log(`Data directory: ${storage_js_1.DATA_DIR}`);
    });
    // Docker sends SIGTERM on "docker stop". Without a handler, Node as PID 1
    // ignores it and Docker has to wait about 10 seconds before killing it.
    const shutdown = (signal) => {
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
