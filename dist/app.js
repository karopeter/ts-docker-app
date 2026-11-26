"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const express_1 = __importDefault(require("express"));
const storage = __importStar(require("./storage"));
exports.app = (0, express_1.default)();
exports.app.disable("x-powered-by");
// Health check goes first so it is never logged (Docker calls it every 30 seconds)
exports.app.get("/health", async (_req, res) => {
    if (await storage.isDataDirWritable()) {
        res.json({ status: "ok", uptimeSeconds: Math.round(process.uptime()) });
    }
    else {
        res.status(503).json({ status: "unhealthy", reason: "data directory not writtable" });
    }
});
// Parse JSON request bodies (and reject anything over 100 KB)
exports.app.use(express_1.default.json({ limit: "100kb" }));
// Log every other request to the volume 
exports.app.use((req, _res, next) => {
    storage.appendLog(`${req.method} ${req.path}`).catch((err) => console.error("Log failed:", err));
    next();
});
exports.app.get("/", (_req, res) => {
    res.json({ message: "Hello from my Express API in Docker!", dataDir: storage.DATA_DIR });
});
exports.app.get("/api/time", (_req, res) => {
    res.json({ time: new Date().toISOString(), nodeVersion: process.version });
});
// Visit counter:  survives container restarts only if DATA_DIR is on a volume
exports.app.get("/api/visits", async (_req, res) => {
    res.json({ visits: await storage.incrementVisits() });
});
exports.app.get("/api/storage", async (_req, res) => {
    res.json({ dataDir: storage.DATA_DIR, files: await storage.listStorageFiles() });
});
// ---------- notes ----------
function parseText(body) {
    const text = body?.text;
    return typeof text === "string" && text.trim() !== "" ? text.trim() : null;
}
const notes = express_1.default.Router();
notes.get("/", async (_req, res) => {
    const all = await storage.listNotes();
    res.json({ count: all.length, notes: all });
});
notes.get("/:id", async (req, res) => {
    const note = await storage.getNote(req.params.id);
    if (!note)
        return void res.status(404).json({ error: "Not not found" });
    res.json({ note });
});
notes.post("/", async (req, res) => {
    const text = parseText(req.body);
    if (!text)
        return void res.status(400).json({ error: 'Send JSON like {"text": "my note"}' });
    res.status(201).json({ note: await storage.addNote(text) });
});
notes.put("/:id", async (req, res) => {
    const text = parseText(req.body);
    if (!text)
        return void res.status(400).json({ error: 'Send JSON like {"text": "new text"}' });
    const note = await storage.updateNote(req.params.id, text);
    if (!note)
        return void res.status(404).json({ error: "Note not found" });
    res.json({ note });
});
notes.delete("/:id", async (req, res) => {
    const removed = await storage.deleteNote(req.params.id);
    if (!removed)
        return void res.status(404).json({ error: "Note not found" });
    res.json({ deleted: req.params.id });
});
exports.app.use("/api/notes", notes);
// ---------- 404 and error handling ----------
exports.app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
});
exports.app.use((err, _req, res, _next) => {
    const status = err?.status;
    const code = typeof status === "number" ? status : 500;
    if (code >= 500)
        console.error("Request failed:", err);
    const messages = {
        400: "Body must be valid JSON",
        413: "Body too large",
    };
    res.status(code).json({
        error: messages[code] ?? (code >= 500 ? "Internal server error" : "Request error"),
    });
});
