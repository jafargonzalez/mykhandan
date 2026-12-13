/**
 * Demo-mode replacement for 'firebase/auth' (vite alias, see vite.config.ts).
 *
 * Accounts live in localStorage of this browser only. Sign-in is username-only:
 * signInWithEmailAndPassword auto-creates the account on first use, so the UI
 * never needs a real password.
 */

export interface User {
  uid: string;
  displayName: string | null;
  email: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
  photoURL: string | null;
  tenantId: string | null;
  providerData: Array<{ providerId: string; email: string | null }>;
}

interface StoredAccount {
  uid: string;
  identifier: string;
  displayName: string | null;
  photoURL: string | null;
}

const ACCOUNTS_KEY = 'mk_demo_accounts_v1';
const SESSION_KEY = 'mk_demo_session_v1';

type AuthListener = (user: User | null) => void;

const listeners = new Set<AuthListener>();
let currentUser: User | null = null;
let restored = false;

function loadAccounts(): Record<string, StoredAccount> {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}') as Record<
      string,
      StoredAccount
    >;
  } catch {
    return {};
  }
}

function saveAccounts(accounts: Record<string, StoredAccount>) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function toUser(account: StoredAccount): User {
  return {
    uid: account.uid,
    displayName: account.displayName,
    email: account.identifier,
    emailVerified: true,
    isAnonymous: false,
    photoURL: account.photoURL,
    tenantId: null,
    providerData: [{ providerId: 'password', email: account.identifier }],
  };
}

function notify() {
  for (const listener of listeners) {
    try {
      listener(currentUser);
    } catch (error) {
      console.error('[demo] auth listener error', error);
    }
  }
}

function restoreSession() {
  if (restored) return;
  restored = true;
  try {
    const uid = localStorage.getItem(SESSION_KEY);
    if (!uid) return;
    const account = Object.values(loadAccounts()).find((a) => a.uid === uid);
    if (account) currentUser = toUser(account);
  } catch {
    // ignore corrupt storage
  }
}

function authError(code: string): Error {
  const err = new Error(code) as Error & { code: string };
  err.code = code;
  return err;
}

function normalize(identifier: string): string {
  return identifier.trim().toLowerCase();
}

/**
 * Fresh random uid for a new account. Random (not derived from the name) so
 * Persian identifiers can never collide: character-filtering "رضا" and "مریم"
 * would otherwise yield the same uid.
 */
function newUid(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `demo_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function getAuth(_app?: unknown) {
  restoreSession();
  return {
    get currentUser() {
      restoreSession();
      return currentUser;
    },
  };
}

export function onAuthStateChanged(_auth: unknown, listener: AuthListener): () => void {
  restoreSession();
  listeners.add(listener);
  // Mirror the SDK's async initial callback.
  setTimeout(() => listener(currentUser), 0);
  return () => listeners.delete(listener);
}

async function ensureAccount(identifier: string, displayName?: string | null): Promise<User> {
  restoreSession();
  const key = normalize(identifier);
  const accounts = loadAccounts();
  let account = accounts[key];
  if (!account) {
    account = {
      uid: newUid(),
      identifier: key,
      displayName: displayName ?? null,
      photoURL: null,
    };
    accounts[key] = account;
    saveAccounts(accounts);
  } else if (displayName && !account.displayName) {
    account.displayName = displayName;
    saveAccounts(accounts);
  }
  currentUser = toUser(account);
  localStorage.setItem(SESSION_KEY, account.uid);
  notify();
  return currentUser;
}

/** In demo mode the password is a fixed placeholder and is not checked. */
export async function signInWithEmailAndPassword(
  _auth: unknown,
  identifier: string,
  _password: string
): Promise<{ user: User }> {
  if (!identifier.trim()) throw authError('auth/invalid-email');
  const user = await ensureAccount(identifier);
  return { user };
}

export async function createUserWithEmailAndPassword(
  _auth: unknown,
  identifier: string,
  _password: string
): Promise<{ user: User }> {
  if (!identifier.trim()) throw authError('auth/invalid-email');
  const key = normalize(identifier);
  if (loadAccounts()[key]) throw authError('auth/email-already-in-use');
  const user = await ensureAccount(identifier);
  return { user };
}

export async function updateProfile(
  user: User,
  profile: { displayName?: string | null; photoURL?: string | null }
): Promise<void> {
  const accounts = loadAccounts();
  const account = Object.values(accounts).find((a) => a.uid === user.uid);
  if (account) {
    if (profile.displayName !== undefined) account.displayName = profile.displayName;
    if (profile.photoURL !== undefined) account.photoURL = profile.photoURL;
    saveAccounts(accounts);
  }
  if (currentUser && currentUser.uid === user.uid) {
    currentUser = {
      ...currentUser,
      displayName: profile.displayName ?? currentUser.displayName,
      photoURL: profile.photoURL ?? currentUser.photoURL,
    };
    notify();
  }
}

export async function signOut(_auth: unknown): Promise<void> {
  restoreSession();
  localStorage.removeItem(SESSION_KEY);
  currentUser = null;
  notify();
}
