import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { auth, db } from './firebase';
import { formatChatDateTime, parseChatDate } from './chatService';

export interface PresenceRecord {
  id: string;
  isOnline: boolean;
  lastSeenAt: string;
}

const LOCAL_PRESENCE_PREFIX = 'tp_presence_';
const ONLINE_WINDOW_MS = 90 * 1000; // 90 saniye içinde sinyal varsa çevrimiçi

let presenceBus: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    presenceBus = new BroadcastChannel('tp_presence_bus');
  }
} catch {}

function saveLocalPresence(rec: PresenceRecord) {
  try {
    localStorage.setItem(LOCAL_PRESENCE_PREFIX + rec.id, JSON.stringify(rec));
    presenceBus?.postMessage(rec);
    window.dispatchEvent(new CustomEvent('tp_presence_updated', { detail: rec }));
  } catch {}
}

function readLocalPresence(id: string): PresenceRecord | null {
  try {
    const raw = localStorage.getItem(LOCAL_PRESENCE_PREFIX + id);
    return raw ? (JSON.parse(raw) as PresenceRecord) : null;
  } catch {
    return null;
  }
}

async function ensureAuth() {
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch {}
  }
}

export function getTenantPresenceId(tenantId: string): string {
  return `tenant_${tenantId}`;
}

export function getCustomerPresenceId(sessionId: string): string {
  return `customer_${sessionId}`;
}

export const SUPERADMIN_PRESENCE_ID = 'superadmin';

export async function updatePresence(id: string, isOnline: boolean): Promise<void> {
  if (!id) return;
  const nowIso = new Date().toISOString();
  const rec: PresenceRecord = { id, isOnline, lastSeenAt: nowIso };
  saveLocalPresence(rec);

  try {
    await ensureAuth();
    await setDoc(doc(db, 'presence', id), rec, { merge: true });
  } catch {
    // Firestore kuralı/bağlantı hatasında yerel senkron aktif kalır
  }
}

/**
 * Bir kullanıcının çevrimiçi/son görülme sinyalini canlı tutar (heartbeat + visibility).
 */
export function startPresenceHeartbeat(id: string): () => void {
  if (!id || typeof window === 'undefined') return () => {};

  const beat = (online: boolean) => {
    updatePresence(id, online);
  };

  beat(document.visibilityState === 'visible');

  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      beat(true);
    }
  }, 30000);

  const onVisibility = () => beat(document.visibilityState === 'visible');
  const onFocus = () => beat(true);
  const onBeforeUnload = () => beat(false);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  window.addEventListener('beforeunload', onBeforeUnload);

  return () => {
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('beforeunload', onBeforeUnload);
    beat(false);
  };
}

/**
 * Belirli bir kimliğin çevrimiçi / son görülme durumunu canlı dinler.
 */
export function subscribeToPresence(
  id: string | undefined | null,
  callback: (record: PresenceRecord | null) => void
): () => void {
  if (!id) {
    callback(null);
    return () => {};
  }

  callback(readLocalPresence(id));

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      doc(db, 'presence', id),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const rec: PresenceRecord = {
          id,
          isOnline: Boolean(d.isOnline),
          lastSeenAt: d.lastSeenAt?.toDate
            ? d.lastSeenAt.toDate().toISOString()
            : d.lastSeenAt || '',
        };
        try {
          localStorage.setItem(LOCAL_PRESENCE_PREFIX + id, JSON.stringify(rec));
        } catch {}
        callback(rec);
      },
      () => {}
    );
  } catch {}

  const handleEvent = (e: any) => {
    const rec = e?.data || e?.detail;
    if (rec?.id === id) {
      callback(rec);
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_PRESENCE_PREFIX + id) {
      callback(readLocalPresence(id));
    }
  };

  presenceBus?.addEventListener('message', handleEvent);
  window.addEventListener('tp_presence_updated', handleEvent);
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    presenceBus?.removeEventListener('message', handleEvent);
    window.removeEventListener('tp_presence_updated', handleEvent);
    window.removeEventListener('storage', handleStorage);
  };
}

export function formatPresenceStatus(record: PresenceRecord | null): {
  isOnline: boolean;
  label: string;
} {
  if (!record?.lastSeenAt) {
    return { isOnline: false, label: 'Çevrimdışı' };
  }

  const seenDate = parseChatDate(record.lastSeenAt);
  if (!seenDate) {
    return { isOnline: false, label: 'Çevrimdışı' };
  }

  if (record.isOnline && Date.now() - seenDate.getTime() < ONLINE_WINDOW_MS) {
    return { isOnline: true, label: 'Çevrimiçi' };
  }

  return {
    isOnline: false,
    label: `Son görülme: ${formatChatDateTime(seenDate)}`,
  };
}
