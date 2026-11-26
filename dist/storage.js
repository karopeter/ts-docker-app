"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DATA_DIR = void 0;
exports.initStorage = initStorage;
exports.isDataDirWritable = isDataDirWritable;
exports.appendLog = appendLog;
exports.incrementVisits = incrementVisits;
exports.listNotes = listNotes;
exports.getNote = getNote;
exports.addNote = addNote;
exports.updateNote = updateNote;
exports.deleteNote = deleteNote;
exports.listStorageFiles = listStorageFiles;
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
// Where the app store its data. In Docker this points at the mounted volume.
exports.DATA_DIR = process.env.DATA_DIR || node_path_1.default.join(process.cwd(), "data");
const NOTES_FILE = node_path_1.default.join(exports.DATA_DIR, "notes.json");
const VISITS_FILE = node_path_1.default.join(exports.DATA_DIR, "visits.json");
const LOG_FILE = node_path_1.default.join(exports.DATA_DIR, "app.log");
// Runs file writes one at a time so two requests can't overwrite each other.
let writeQueue = Promise.resolve();
function enqueue(task) {
    const result = writeQueue.then(task, task);
    writeQueue = result.catch(() => undefined);
    return result;
}
async function readJsonFile(file, fallback) {
    try {
        return JSON.parse(await node_fs_1.promises.readFile(file, "utf-8"));
    }
    catch (err) {
        if (err.code === "ENOENT")
            return fallback;
        throw err;
    }
}
async function writeJsonFile(file, data) {
    const tmp = `${file}.tmp`;
    await node_fs_1.promises.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
    await node_fs_1.promises.rename(tmp, file); // swap in the new file so a crush can't leave half a file 
}
async function initStorage() {
    await node_fs_1.promises.mkdir(exports.DATA_DIR, { recursive: true });
}
async function isDataDirWritable() {
    try {
        await node_fs_1.promises.access(exports.DATA_DIR, node_fs_1.constants.W_OK);
        return true;
    }
    catch {
        return false;
    }
}
async function appendLog(message) {
    await node_fs_1.promises.appendFile(LOG_FILE, `${new Date().toISOString()} ${message}\n`, "utf-8");
}
function incrementVisits() {
    return enqueue(async () => {
        const current = await readJsonFile(VISITS_FILE, { count: 0 });
        current.count += 1;
        await writeJsonFile(VISITS_FILE, current);
        return current.count;
    });
}
function listNotes() {
    return readJsonFile(NOTES_FILE, []);
}
async function getNote(id) {
    const notes = await listNotes();
    return notes.find((n) => n.id === id);
}
function addNote(text) {
    return enqueue(async () => {
        const notes = await listNotes();
        const note = { id: (0, node_crypto_1.randomUUID)(), text, createdAt: new Date().toISOString() };
        notes.push(note);
        await writeJsonFile(NOTES_FILE, notes);
        return note;
    });
}
function updateNote(id, text) {
    return enqueue(async () => {
        const notes = await listNotes();
        const note = notes.find((n) => n.id === id);
        if (!note)
            return undefined;
        note.text = text;
        note.updatedAt = new Date().toISOString();
        await writeJsonFile(NOTES_FILE, notes);
        return note;
    });
}
function deleteNote(id) {
    return enqueue(async () => {
        const notes = await listNotes();
        const remaining = notes.filter((n) => n.id !== id);
        if (remaining.length === notes.length)
            return false;
        await writeJsonFile(NOTES_FILE, remaining);
        return true;
    });
}
async function listStorageFiles() {
    const names = await node_fs_1.promises.readdir(exports.DATA_DIR);
    return Promise.all(names.map(async (name) => {
        const stat = await node_fs_1.promises.stat(node_path_1.default.join(exports.DATA_DIR, name));
        return { name, sizeBytes: stat.size };
    }));
}
