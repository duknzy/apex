import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CircuitId,
  StudyGoal,
  StudySession,
  TireCompound,
  UserPreferences,
} from '../types/study';
import { DEFAULT_PREFERENCES } from '../utils/studyStats';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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

// Startup connection check (runs once on module load)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

const VALID_CIRCUITS: CircuitId[] = ['suzuka', 'monaco', 'monza', 'silverstone'];
const VALID_COMPOUNDS: TireCompound[] = ['soft', 'medium', 'hard', 'custom'];

function safeCircuit(val: unknown): CircuitId {
  return typeof val === 'string' && VALID_CIRCUITS.includes(val as CircuitId)
    ? (val as CircuitId)
    : 'suzuka';
}

function safeCompound(val: unknown): TireCompound {
  return typeof val === 'string' && VALID_COMPOUNDS.includes(val as TireCompound)
    ? (val as TireCompound)
    : 'soft';
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function ensureUserProfile(user: User): Promise<UserPreferences> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        displayName:
          typeof data.displayName === 'string' && data.displayName.length > 0
            ? data.displayName
            : user.displayName || DEFAULT_PREFERENCES.displayName,
        dailyGoalMinutes:
          typeof data.dailyGoalMinutes === 'number'
            ? data.dailyGoalMinutes
            : DEFAULT_PREFERENCES.dailyGoalMinutes,
        preferredCircuit: safeCircuit(data.preferredCircuit),
        preferredCompound: safeCompound(data.preferredCompound),
      };
    }

    const displayName = (user.displayName || 'ドライバー').trim().slice(0, 80) || 'ドライバー';
    await setDoc(ref, {
      uid: user.uid,
      displayName,
      dailyGoalMinutes: DEFAULT_PREFERENCES.dailyGoalMinutes,
      preferredCircuit: DEFAULT_PREFERENCES.preferredCircuit,
      preferredCompound: DEFAULT_PREFERENCES.preferredCompound,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      ...DEFAULT_PREFERENCES,
      displayName,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferencesCloud(
  userId: string,
  prefs: UserPreferences
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: prefs.displayName.trim().slice(0, 80) || 'ドライバー',
      dailyGoalMinutes: Math.max(15, Math.min(720, Math.round(prefs.dailyGoalMinutes))),
      preferredCircuit: safeCircuit(prefs.preferredCircuit),
      preferredCompound: safeCompound(prefs.preferredCompound),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserSessionsCloud(userId: string): Promise<StudySession[]> {
  const path = `users/${userId}/sessions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'sessions'),
      where('ownerId', '==', userId),
      orderBy('startedAtIso', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? userId),
        subject: String(data.subject ?? 'その他'),
        memo: String(data.memo ?? ''),
        circuit: safeCircuit(data.circuit),
        compound: safeCompound(data.compound),
        durationMinutes: Number(data.durationMinutes ?? 25),
        laps: Number(data.laps ?? 0),
        distanceKm: Number(data.distanceKm ?? 0),
        rating: Number(data.rating ?? 4),
        status: data.status === 'aborted' ? 'aborted' : 'completed',
        startedAtIso: String(data.startedAtIso ?? new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudySessionCloud(
  userId: string,
  session: Omit<StudySession, 'id' | 'ownerId'>
): Promise<StudySession> {
  const sessionId = makeDocId('stint');
  const path = `users/${userId}/sessions/${sessionId}`;
  const payload = {
    ownerId: userId,
    subject: session.subject.trim().slice(0, 40) || '学習',
    memo: session.memo.trim().slice(0, 200),
    circuit: safeCircuit(session.circuit),
    compound: safeCompound(session.compound),
    durationMinutes: Math.max(1, Math.min(600, Math.round(session.durationMinutes))),
    laps: Math.max(0, Math.min(500, Math.round(session.laps))),
    distanceKm: Math.max(0, Math.min(3000, Number(session.distanceKm.toFixed(1)))),
    rating: Math.max(1, Math.min(5, Math.round(session.rating))),
    status: session.status === 'aborted' ? ('aborted' as const) : ('completed' as const),
    startedAtIso: session.startedAtIso.slice(0, 40),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'sessions', sessionId), payload);
    return {
      id: sessionId,
      ownerId: userId,
      subject: payload.subject,
      memo: payload.memo,
      circuit: payload.circuit,
      compound: payload.compound,
      durationMinutes: payload.durationMinutes,
      laps: payload.laps,
      distanceKm: payload.distanceKm,
      rating: payload.rating,
      status: payload.status,
      startedAtIso: payload.startedAtIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudySessionCloud(
  userId: string,
  sessionId: string
): Promise<void> {
  const path = `users/${userId}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserGoalsCloud(userId: string): Promise<StudyGoal[]> {
  const path = `users/${userId}/goals`;
  try {
    const q = query(
      collection(db, 'users', userId, 'goals'),
      where('ownerId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? userId),
        title: String(data.title ?? ''),
        subject: String(data.subject ?? 'その他'),
        targetMinutes: Number(data.targetMinutes ?? 600),
        completedMinutes: Number(data.completedMinutes ?? 0),
        status: data.status === 'completed' ? 'completed' : 'active',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudyGoalCloud(
  userId: string,
  goal: { title: string; subject: string; targetMinutes: number }
): Promise<StudyGoal> {
  const goalId = makeDocId('goal');
  const path = `users/${userId}/goals/${goalId}`;
  const payload = {
    ownerId: userId,
    title: goal.title.trim().slice(0, 80),
    subject: goal.subject.trim().slice(0, 40),
    targetMinutes: Math.max(30, Math.min(60000, Math.round(goal.targetMinutes))),
    completedMinutes: 0,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'goals', goalId), payload);
    return {
      id: goalId,
      ownerId: userId,
      title: payload.title,
      subject: payload.subject,
      targetMinutes: payload.targetMinutes,
      completedMinutes: 0,
      status: 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeStudyGoalCloud(
  userId: string,
  goalId: string,
  completedMinutes: number
): Promise<void> {
  const path = `users/${userId}/goals/${goalId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'goals', goalId), {
      status: 'completed',
      completedMinutes: Math.max(0, Math.min(60000, Math.round(completedMinutes))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyGoalCloud(
  userId: string,
  goalId: string
): Promise<void> {
  const path = `users/${userId}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'goals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
