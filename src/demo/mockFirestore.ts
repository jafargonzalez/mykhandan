/**
 * Demo-mode replacement for 'firebase/firestore' (vite alias, see vite.config.ts).
 *
 * Implements only the surface the app actually uses, backed by the local
 * localStorage store in ./store.ts so the whole family workspace works offline
 * with a single-username login. Timestamp semantics and the onSnapshot
 * DocumentSnapshot/QuerySnapshot shapes mirror the real SDK closely enough for
 * this codebase.
 */
import {
  addCollectionListener,
  deleteDocData,
  readCollection,
  readDoc,
  setDocData,
  updateDocData,
  SERVER_TS_MARKER,
  Timestamp,
  writeBatch as storeWriteBatch,
  type BatchOp,
  type DocData,
} from './store';

export { Timestamp };

/** Sentinel shape compatible in spirit with the SDK's FieldValue. */
export function serverTimestamp(): Record<string, unknown> {
  return { [SERVER_TS_MARKER]: true };
}

/** Demo mode has no database handles; the handle is ignored everywhere. */
export function getFirestore(_app?: unknown, _databaseId?: string): unknown {
  return { __demo: true };
}

// ---------------------------------------------------------------------------
// References and query builders
// ---------------------------------------------------------------------------

export type QueryKind = 'doc' | 'collection' | 'query';

export interface QueryRef {
  readonly __path: string;
  readonly type: QueryKind;
  readonly constraints?: QueryConstraint[];
}

export type DocumentReference = QueryRef;
export type CollectionReference = QueryRef;
export type Query = QueryRef;

type OrderSpec = { field: string; dir: 'asc' | 'desc' };
type WhereSpec = { field: string; op: '=='; value: unknown };

export interface QueryConstraint {
  __kind: 'where' | 'orderBy' | 'limit';
  spec?: WhereSpec | OrderSpec | number;
}

export interface QueryDoc {
  id: string;
  data: () => DocData;
  metadata: { hasPendingWrites: boolean };
}

export interface QuerySnapshot {
  docs: QueryDoc[];
  size: number;
  empty: boolean;
  metadata: { hasPendingWrites: boolean };
}

export interface DocumentSnapshot {
  id: string;
  exists: () => boolean;
  data: () => DocData | undefined;
  metadata: { hasPendingWrites: boolean };
}

function joinPath(first: string | QueryRef, rest: string[]): string {
  const base = typeof first === 'string' ? first : first.__path;
  return [base, ...rest].join('/');
}

export function doc(_db: unknown, first: string | QueryRef, ...rest: string[]): DocumentReference {
  return { __path: joinPath(first, rest), type: 'doc' };
}

export function collection(
  _db: unknown,
  first: string | QueryRef,
  ...rest: string[]
): CollectionReference {
  return { __path: joinPath(first, rest), type: 'collection' };
}

export function where(field: string, op: '==', value: unknown): QueryConstraint {
  if (op !== '==') throw new Error('[demo] فقط فیلتر == در حالت دمو پشتیبانی می‌شود');
  return { __kind: 'where', spec: { field, op, value } };
}

export function orderBy(field: string, dir: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { __kind: 'orderBy', spec: { field, dir } };
}

export function limit(n: number): QueryConstraint {
  return { __kind: 'limit', spec: n };
}

export function query(base: QueryRef, ...constraints: QueryConstraint[]): Query {
  return {
    __path: base.__path,
    type: 'query',
    constraints: [...(base.constraints ?? []), ...constraints],
  };
}

// ---------------------------------------------------------------------------
// Snapshot evaluation
// ---------------------------------------------------------------------------

function compareValues(a: unknown, b: unknown): number {
  const av = a instanceof Timestamp ? a.toMillis() : a;
  const bv = b instanceof Timestamp ? b.toMillis() : b;
  if (typeof av === 'number' && typeof bv === 'number') return av - bv;
  if (typeof av === 'string' && typeof bv === 'string') return av < bv ? -1 : av > bv ? 1 : 0;
  return 0;
}

function evaluateQuery(ref: QueryRef): QuerySnapshot {
  let rows = readCollection(ref.__path).map(([id, data]) => ({ id, data }));

  const constraints = ref.constraints ?? [];
  for (const c of constraints) {
    if (c.__kind === 'where') {
      const spec = c.spec as WhereSpec;
      rows = rows.filter((r) => compareValues(r.data[spec.field], spec.value) === 0);
    }
  }

  const orderSpecs = constraints
    .filter((c) => c.__kind === 'orderBy')
    .map((c) => c.spec as OrderSpec);
  rows.sort((r1, r2) => {
    for (const spec of orderSpecs) {
      const cmp = compareValues(r1.data[spec.field], r2.data[spec.field]);
      if (cmp !== 0) return spec.dir === 'desc' ? -cmp : cmp;
    }
    return r1.id < r2.id ? -1 : 1;
  });

  for (const c of constraints) {
    if (c.__kind === 'limit') rows = rows.slice(0, c.spec as number);
  }

  return {
    docs: rows.map((r) => ({ id: r.id, data: () => r.data, metadata: { hasPendingWrites: false } })),
    size: rows.length,
    empty: rows.length === 0,
    metadata: { hasPendingWrites: false },
  };
}

function evaluateDoc(ref: QueryRef): DocumentSnapshot {
  const data = readDoc(ref.__path);
  const id = ref.__path.slice(ref.__path.lastIndexOf('/') + 1);
  return {
    id,
    exists: () => data !== undefined,
    data: () => data,
    metadata: { hasPendingWrites: false },
  };
}

// ---------------------------------------------------------------------------
// Read / write APIs
// ---------------------------------------------------------------------------

export async function getDoc(ref: QueryRef): Promise<DocumentSnapshot> {
  return evaluateDoc(ref);
}

export async function getDocFromServer(ref: QueryRef): Promise<DocumentSnapshot> {
  return evaluateDoc(ref);
}

export async function getDocs(ref: QueryRef): Promise<QuerySnapshot> {
  if (ref.type === 'doc') {
    const snap = evaluateDoc(ref);
    const rows = snap.exists()
      ? [{ id: snap.id, data: () => snap.data() as DocData, metadata: { hasPendingWrites: false } }]
      : [];
    return {
      docs: rows,
      size: rows.length,
      empty: rows.length === 0,
      metadata: { hasPendingWrites: false },
    };
  }
  return evaluateQuery(ref);
}

export async function setDoc(ref: QueryRef, data: DocData): Promise<void> {
  setDocData(ref.__path, data);
}

export async function updateDoc(ref: QueryRef, data: DocData): Promise<void> {
  updateDocData(ref.__path, data);
}

export async function deleteDoc(ref: QueryRef): Promise<void> {
  deleteDocData(ref.__path);
}

// ---------------------------------------------------------------------------
// Batch writes
// ---------------------------------------------------------------------------

export interface WriteBatch {
  set(ref: QueryRef, data: DocData): void;
  update(ref: QueryRef, data: DocData): void;
  delete(ref: QueryRef): void;
  commit(): Promise<void>;
}

export function writeBatch(_db: unknown): WriteBatch {
  const ops: BatchOp[] = [];
  return {
    set(ref, data) {
      ops.push({ type: 'set', docPath: ref.__path, data });
    },
    update(ref, data) {
      ops.push({ type: 'update', docPath: ref.__path, data });
    },
    delete(ref) {
      ops.push({ type: 'delete', docPath: ref.__path });
    },
    async commit() {
      storeWriteBatch(ops);
    },
  };
}

// ---------------------------------------------------------------------------
// Live listeners
// ---------------------------------------------------------------------------

type NextCb = (snap: never) => void;
type Observer = { next?: NextCb; error?: (err: Error) => void };

export function onSnapshot(
  refOrQuery: QueryRef,
  arg2: NextCb | Observer | { includeMetadataChanges?: boolean },
  arg3?: NextCb | ((err: Error) => void),
  arg4?: (err: Error) => void
): () => void {
  let observer: Observer;
  if (typeof arg2 === 'function') {
    observer = {
      next: arg2,
      error: typeof arg3 === 'function' ? (arg3 as (e: Error) => void) : undefined,
    };
  } else if (arg2 && typeof arg2 === 'object' && ('next' in arg2 || 'error' in arg2)) {
    observer = arg2 as Observer;
  } else {
    // (ref, options, next, error) form
    observer = {
      next: typeof arg3 === 'function' ? (arg3 as NextCb) : undefined,
      error: arg4,
    };
  }

  const isDocRef = refOrQuery.type === 'doc';
  const collPath = isDocRef
    ? refOrQuery.__path.slice(0, refOrQuery.__path.lastIndexOf('/'))
    : refOrQuery.__path;

  const emit = () => {
    const snap: DocumentSnapshot | QuerySnapshot = isDocRef
      ? evaluateDoc(refOrQuery)
      : evaluateQuery(refOrQuery);
    observer.next?.(snap as never);
  };

  const remove = addCollectionListener(collPath, emit);
  emit();
  return remove;
}
