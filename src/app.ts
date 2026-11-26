import express, { type NextFunction, type Request, type Response } from "express";
import * as storage from "./storage";

export const app = express();
app.disable("x-powered-by");


// Health check goes first so it is never logged (Docker calls it every 30 seconds)
app.get("/health", async (_req, res) => {
  if (await storage.isDataDirWritable()) {
     res.json({ status: "ok", uptimeSeconds: Math.round(process.uptime()) });
  } else {
    res.status(503).json({ status: "unhealthy", reason: "data directory not writtable" });
  }
});

// Parse JSON request bodies (and reject anything over 100 KB)
app.use(express.json({ limit: "100kb" }));

// Log every other request to the volume 
app.use((req, _res, next) => { 
 storage.appendLog(`${req.method} ${req.path}`).catch((err) => console.error("Log failed:", err));
 next();
});

app.get("/", (_req, res) => {
    res.json({ message: "Hello from my Express API in Docker!", dataDir: storage.DATA_DIR });
});

app.get("/api/time", (_req, res) => {
  res.json({ time: new Date().toISOString(), nodeVersion: process.version });
});

// Visit counter:  survives container restarts only if DATA_DIR is on a volume
app.get("/api/visits", async (_req, res) => {
  res.json({ visits: await storage.incrementVisits() });
});

app.get("/api/storage", async (_req, res) => {
  res.json({ dataDir: storage.DATA_DIR, files: await storage.listStorageFiles() });
});


// ---------- notes ----------

function parseText(body: unknown): string | null {
    const text = (body as { text?: unknown } | undefined)?.text;
    return typeof text === "string" && text.trim() !== "" ? text.trim() : null;
}


const notes = express.Router();

notes.get("/", async (_req, res) => {
  const all = await storage.listNotes();
  res.json({ count: all.length, notes: all });
});

notes.get("/:id", async (req, res) => {
  const note = await storage.getNote(req.params.id);
  if (!note) return void res.status(404).json({ error: "Not not found" });
  res.json({ note });
});


notes.post("/", async (req, res) => {
   const text = parseText(req.body);
   if (!text) return void res.status(400).json({ error: 'Send JSON like {"text": "my note"}' });
   res.status(201).json({ note: await storage.addNote(text) });
});

notes.put("/:id", async (req, res) => {
  const text = parseText(req.body);
  if (!text) return void res.status(400).json({ error: 'Send JSON like {"text": "new text"}' });
  const note = await storage.updateNote(req.params.id, text);
  if (!note) return void res.status(404).json({ error: "Note not found" });
  res.json({ note });
});

notes.delete("/:id", async (req, res) => {
  const removed = await storage.deleteNote(req.params.id);
  if (!removed) return void res.status(404).json({ error: "Note not found" });
  res.json({ deleted: req.params.id });
});

app.use("/api/notes", notes);


// ---------- 404 and error handling ----------

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = (err as { status?: unknown })?.status;
  const code = typeof status === "number" ? status : 500;
  if (code >= 500) console.error("Request failed:", err);

  const messages: Record<number, string> = {
    400: "Body must be valid JSON",
    413: "Body too large",
  };
  res.status(code).json({
    error: messages[code] ?? (code >= 500 ? "Internal server error" : "Request error"),
  });
});