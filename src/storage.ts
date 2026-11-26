import { promises as fs, constants, write } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";


// Where the app store its data. In Docker this points at the mounted volume.
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const NOTES_FILE = path.join(DATA_DIR, "notes.json");
const VISITS_FILE = path.join(DATA_DIR, "visits.json");
const LOG_FILE = path.join(DATA_DIR, "app.log");

export interface Note {
  id: string;
  text: string;
  createdAt: string;
  updatedAt?: string;
}

// Runs file writes one at a time so two requests can't overwrite each other.
let writeQueue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(task, task);
    writeQueue = result.catch(() => undefined);
    return result;
}

async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf-8")) as T; 
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw err;
  }
}


async function writeJsonFile(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
  await fs.rename(tmp, file); // swap in the new file so a crush can't leave half a file 
}

export async function initStorage(): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function isDataDirWritable(): Promise<boolean> {
    try {
     await fs.access(DATA_DIR, constants.W_OK);
     return true;
    } catch {  
      return false;
    }
}


export async function appendLog(message: string): Promise<void> {
    await fs.appendFile(LOG_FILE, `${new Date().toISOString()} ${message}\n`, "utf-8");
}


export function incrementVisits(): Promise<number> {
  return enqueue(async () => {
    const current = await readJsonFile<{ count: number }>(VISITS_FILE, { count: 0 });
    current.count += 1;
    await writeJsonFile(VISITS_FILE, current);
    return current.count;
  });
}


export function listNotes(): Promise<Note[]> {
  return readJsonFile<Note[]>(NOTES_FILE, []);
}


export async function getNote(id: string): Promise<Note | undefined> {
    const notes = await listNotes();
    return notes.find((n) => n.id === id);
}


export function addNote(text: string): Promise<Note> {
  return enqueue(async () => {
    const notes = await listNotes();
    const note: Note = { id: randomUUID(), text, createdAt: new Date().toISOString() };
    notes.push(note);
    await writeJsonFile(NOTES_FILE, notes);
    return note;
  });
}


export function updateNote(id: string, text: string): Promise<Note | undefined> {
  return enqueue(async () => {
    const notes = await listNotes();
    const note = notes.find((n) => n.id === id);
    if (!note) return undefined;
    note.text = text;
    note.updatedAt = new Date().toISOString();
    await writeJsonFile(NOTES_FILE, notes);
    return note;
  });
}


export function deleteNote(id: string): Promise<boolean> {
    return enqueue(async () => {
       const notes = await listNotes();
       const remaining = notes.filter((n) => n.id !== id);
       if (remaining.length === notes.length) return false;
       await writeJsonFile(NOTES_FILE, remaining);
       return true;
    });
}


export async function listStorageFiles(): Promise<{ name: string; sizeBytes: number }[]> {
    const names = await fs.readdir(DATA_DIR);
    return Promise.all(
        names.map(async (name) => {
          const stat = await fs.stat(path.join(DATA_DIR, name));
          return { name, sizeBytes: stat.size };
        }),
    );
}