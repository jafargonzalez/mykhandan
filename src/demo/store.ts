/**
 * In-memory document store (persisted to localStorage) backing the demo-mode
 * Firestore mock. Used only when DEMO_MODE is enabled in vite.config.ts.
 */

export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    const ms = Date.now();
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6);
  }

  toDate(): Date {
    return new Date(this.seconds * 1000 + this.nanoseconds / 1e6);
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }

  toJSON(): { seconds: number; nanoseconds: number } {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds };
  }
}

/** Sentinel returned by serverTimestamp(); replaced with Timestamp.now() on write. */
export const SERVER_TS_MARKER = '__demoServerTimestamp';

export type DocData = Record<string, unknown>;
type CollectionMap = Record<string, DocData>;
type StoreShape = Record<string, CollectionMap>;

const STORAGE_KEY = 'mk_demo_db_v1';

let store: StoreShape = loadStore();

function loadStore(): StoreShape {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return reviveTimestamps(JSON.parse(raw) as StoreShape);
  } catch {
    return {};
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    console.warn(
      '[demo] حافظه محلی مرورگر پر است؛ تغییرات جدید فقط تا بستن تب ذخیره می‌مانند.'
    );
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function replaceDeep(
  value: unknown,
  predicate: (v: Record<string, unknown>) => boolean,
  replacer: (v: Record<string, unknown>) => unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => replaceDeep(item, predicate, replacer));
  }
  if (isPlainObject(value)) {
    if (predicate(value)) return replacer(value);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = replaceDeep(v, predicate, replacer);
    return out;
  }
  return value;
}

/** Replace serverTimestamp() sentinels with concrete timestamps. */
export function hydrate<T>(data: T): T {
  return replaceDeep(
    data,
    (v) => SERVER_TS_MARKER in v,
    () => Timestamp.now()
  ) as T;
}

function isTimestampLike(v: Record<string, unknown>): boolean {
  return (
    typeof v.seconds === 'number' &&
    typeof v.nanoseconds === 'number' &&
    Object.keys(v).length === 2
  );
}

/** Rebuild Timestamp instances after reading raw JSON. */
function reviveTimestamps<T>(data: T): T {
  return replaceDeep(
    data,
    (v) => isTimestampLike(v),
    (v) => new Timestamp(v.seconds as number, v.nanoseconds as number)
  ) as T;
}

// ---------------------------------------------------------------------------
// Listeners (onSnapshot plumbing)
// ---------------------------------------------------------------------------

interface Registration {
  collPath: string;
  emit: () => void;
}

const registrations = new Set<Registration>();

export function addCollectionListener(collPath: string, emit: () => void): () => void {
  const reg: Registration = { collPath, emit };
  registrations.add(reg);
  return () => registrations.delete(reg);
}

function notifyTouched(collPaths: Set<string>) {
  for (const reg of registrations) {
    if (collPaths.has(reg.collPath)) {
      try {
        reg.emit();
      } catch (error) {
        console.error('[demo] listener error', error);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

/** Split a document path like families/f1/people/p1 into [collPath, id]. */
export function splitDocPath(docPath: string): [string, string] {
  const idx = docPath.lastIndexOf('/');
  if (idx < 0) return ['', docPath];
  return [docPath.slice(0, idx), docPath.slice(idx + 1)];
}

// ---------------------------------------------------------------------------
// CRUD primitives
// ---------------------------------------------------------------------------

export function readDoc(docPath: string): DocData | undefined {
  const [coll, id] = splitDocPath(docPath);
  return store[coll]?.[id];
}

export function readCollection(collPath: string): Array<[string, DocData]> {
  const coll = store[collPath];
  if (!coll) return [];
  return Object.entries(coll);
}

type BatchOp =
  | { type: 'set'; docPath: string; data: DocData }
  | { type: 'update'; docPath: string; data: DocData }
  | { type: 'delete'; docPath: string };

export function writeBatch(ops: BatchOp[]): void {
  const touched = new Set<string>();
  for (const op of ops) {
    const [coll, id] = splitDocPath(op.docPath);
    touched.add(coll);
    if (!store[coll]) store[coll] = {};
    if (op.type === 'set') {
      store[coll][id] = hydrate(op.data);
    } else if (op.type === 'update') {
      const existing = store[coll][id] ?? {};
      store[coll][id] = { ...existing, ...hydrate(op.data) };
    } else {
      delete store[coll][id];
    }
  }
  persist();
  notifyTouched(touched);
}

export function setDocData(docPath: string, data: DocData): void {
  writeBatch([{ type: 'set', docPath, data }]);
}

export function updateDocData(docPath: string, data: DocData): void {
  writeBatch([{ type: 'update', docPath, data }]);
}

export function deleteDocData(docPath: string): void {
  writeBatch([{ type: 'delete', docPath }]);
}

export type { BatchOp };
