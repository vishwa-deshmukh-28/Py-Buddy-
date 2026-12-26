import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { MistakeHistoryEntry, MistakeHistoryMap } from '../types/pybuddy';
import { db, handleFirestoreError, OperationType } from './firebase';

// Blueprint boundary constants (kept strictly in sync with firebase-blueprint.json & firestore.rules)
const MAX_DISPLAY_NAME = 100;
const MAX_COUNT = 1_000_000;
const MAX_EPOCH_MS = 4_102_444_800_000;
const MAX_TITLE = 80;
const MAX_CODE = 20_000;
const MAX_ISSUE_COUNT = 500;
const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

export interface CloudProfile {
  uid: string;
  displayName: string;
  practicedCount: number;
  resolvedCount: number;
  theme: 'light' | 'dark';
}

export interface SavedSnippet {
  id: string;
  ownerId: string;
  title: string;
  code: string;
  issueCount: number;
  updatedAtMs: number;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.floor(val)));
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Python Learner').trim();
  const safe = raw.length > 0 ? raw : 'Python Learner';
  return safe.slice(0, MAX_DISPLAY_NAME);
}

function sanitizeMistakeKey(key: string): string | null {
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 64 || !VALID_ID_RE.test(trimmed)) return null;
  return trimmed;
}

function toMs(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function fetchOrCreateProfile(
  user: User,
  localDefaults: { practicedCount: number; resolvedCount: number; theme: 'light' | 'dark' }
): Promise<{ profile: CloudProfile; isNew: boolean }> {
  const uid = user.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        isNew: false,
        profile: {
          uid,
          displayName:
            typeof data.displayName === 'string' && data.displayName.length > 0
              ? data.displayName.slice(0, MAX_DISPLAY_NAME)
              : sanitizeDisplayName(user),
          practicedCount: clampInt(Number(data.practicedCount ?? 0), 0, MAX_COUNT),
          resolvedCount: clampInt(Number(data.resolvedCount ?? 0), 0, MAX_COUNT),
          theme: data.theme === 'dark' ? 'dark' : 'light',
        },
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const newProfile: CloudProfile = {
    uid,
    displayName: sanitizeDisplayName(user),
    practicedCount: clampInt(localDefaults.practicedCount, 0, MAX_COUNT),
    resolvedCount: clampInt(localDefaults.resolvedCount, 0, MAX_COUNT),
    theme: localDefaults.theme === 'dark' ? 'dark' : 'light',
  };

  try {
    await setDoc(ref, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { profile: newProfile, isNew: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProfileStats(
  uid: string,
  updates: Partial<Pick<CloudProfile, 'displayName' | 'practicedCount' | 'resolvedCount' | 'theme'>>
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.displayName !== undefined) {
    const cleanName = updates.displayName.trim().slice(0, MAX_DISPLAY_NAME) || 'Python Learner';
    payload.displayName = cleanName;
  }
  if (updates.practicedCount !== undefined) {
    payload.practicedCount = clampInt(updates.practicedCount, 0, MAX_COUNT);
  }
  if (updates.resolvedCount !== undefined) {
    payload.resolvedCount = clampInt(updates.resolvedCount, 0, MAX_COUNT);
  }
  if (updates.theme !== undefined) {
    payload.theme = updates.theme === 'dark' ? 'dark' : 'light';
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchMistakeStats(uid: string): Promise<MistakeHistoryMap> {
  const path = `users/${uid}/mistakes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mistakes'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const map: MistakeHistoryMap = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const key = typeof data.key === 'string' ? sanitizeMistakeKey(data.key) : null;
      if (!key) return;
      map[key] = {
        key,
        count: clampInt(Number(data.count ?? 0), 0, MAX_COUNT),
        resolved: clampInt(Number(data.resolved ?? 0), 0, MAX_COUNT),
        lastSeen: clampInt(Number(data.lastSeen ?? Date.now()), 0, MAX_EPOCH_MS),
      };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncMistakeEntries(
  uid: string,
  entries: MistakeHistoryEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  const path = `users/${uid}/mistakes`;
  try {
    const batch = writeBatch(db);
    let writes = 0;
    for (const entry of entries) {
      const key = sanitizeMistakeKey(entry.key);
      if (!key) continue;
      batch.set(doc(db, 'users', uid, 'mistakes', key), {
        ownerId: uid,
        key,
        count: clampInt(entry.count, 0, MAX_COUNT),
        resolved: clampInt(entry.resolved, 0, MAX_COUNT),
        lastSeen: clampInt(entry.lastSeen, 0, MAX_EPOCH_MS),
        updatedAt: serverTimestamp(),
      });
      writes += 1;
      if (writes >= 40) break;
    }
    if (writes > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearCloudMistakeStats(uid: string): Promise<void> {
  const path = `users/${uid}/mistakes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mistakes'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSavedSnippets(uid: string): Promise<SavedSnippet[]> {
  const path = `users/${uid}/snippets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'snippets'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const items: SavedSnippet[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      items.push({
        id: docSnap.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? 'Untitled snippet').slice(0, MAX_TITLE),
        code: String(data.code ?? '').slice(0, MAX_CODE),
        issueCount: clampInt(Number(data.issueCount ?? 0), 0, MAX_ISSUE_COUNT),
        updatedAtMs: toMs(data.updatedAt ?? data.createdAt),
      });
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCodeSnippet(
  uid: string,
  title: string,
  code: string,
  issueCount: number
): Promise<SavedSnippet> {
  const safeTitle = (title.trim() || 'Untitled Python script').slice(0, MAX_TITLE);
  const safeCode = code.slice(0, MAX_CODE);
  if (!safeCode.trim()) {
    throw new Error('Cannot save an empty snippet.');
  }
  const safeIssueCount = clampInt(issueCount, 0, MAX_ISSUE_COUNT);
  const id = `snip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/snippets/${id}`;

  try {
    await setDoc(doc(db, 'users', uid, 'snippets', id), {
      ownerId: uid,
      title: safeTitle,
      code: safeCode,
      issueCount: safeIssueCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      title: safeTitle,
      code: safeCode,
      issueCount: safeIssueCount,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCodeSnippet(uid: string, snippetId: string): Promise<void> {
  if (!VALID_ID_RE.test(snippetId)) return;
  const path = `users/${uid}/snippets/${snippetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'snippets', snippetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
