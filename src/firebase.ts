import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

/** Translates Firebase auth error codes into Persian messages for the email/password form. */
export function getAuthErrorMessage(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'نشانی ایمیل معتبر نیست.';
    case 'auth/email-already-in-use':
      return 'این ایمیل قبلاً ثبت شده است. وارد شوید یا ایمیل دیگری انتخاب کنید.';
    case 'auth/weak-password':
      return 'رمز عبور باید دست‌کم ۶ نویسه باشد.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'ایمیل یا رمز عبور درست نیست.';
    case 'auth/too-many-requests':
      return 'چند بار پشت سر هم اشتباه وارد کردید. کمی صبر کنید و دوباره تلاش کنید.';
    case 'auth/network-request-failed':
      return 'اتصال اینترنت برقرار نیست. دوباره تلاش کنید.';
    case 'auth/operation-not-allowed':
      return 'ورود با ایمیل و رمز عبور در کنسول Firebase فعال نیست. مسیر Authentication → Sign-in method → Email/Password را روشن کنید.';
    case 'auth/configuration-not-found':
      return 'پیکربندی ورود در پروژه Firebase کامل نیست.';
    case 'auth/popup-closed-by-user':
      return 'پنجره ورود بسته شد.';
    default:
      return error instanceof Error && error.message ? error.message : fallback;
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
