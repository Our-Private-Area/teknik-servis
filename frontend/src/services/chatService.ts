import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  increment,
  limit,
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { db, auth } from './firebase';
import { Conversation, ChatMessage, SenderType, CustomerInfo } from '../types/chat';

// Local storage keys
const LOCAL_MSG_KEY_PREFIX = 'tp_chat_local_msgs_';
const LOCAL_ALL_CONVS_KEY = 'tp_all_conversations';
const LOCAL_SYNC_PING_KEY = 'tp_chat_sync_ping';
const LOCAL_DELETED_CONVS_KEY = 'tp_deleted_convs_tombstone';

// BroadcastChannel for instant cross-tab real-time sync in the browser
let chatBus: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    chatBus = new BroadcastChannel('tp_live_chat_bus');
  }
} catch (e) {
  console.debug('BroadcastChannel not supported:', e);
}

function broadcastChatEvent(event: any) {
  try {
    chatBus?.postMessage(event);
  } catch (e) {}

  if (typeof window !== 'undefined') {
    // Same-window event
    window.dispatchEvent(new CustomEvent('tp_live_chat_event', { detail: event }));
    // Cross-tab storage event trigger
    try {
      localStorage.setItem(LOCAL_SYNC_PING_KEY, Date.now().toString());
    } catch {}
  }
}

// =============================================
// Date & Time Formatting Helpers (DD.MM.YYYY HH:mm)
// =============================================

export function parseChatDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    try {
      const d = value.toDate();
      return isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }
  if (typeof value?.seconds === 'number') {
    const d = new Date(value.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Tarih formatı: GG.AA.YYYY (örn: 24.12.2026)
 */
export function formatChatDate(value: any): string {
  const d = parseChatDate(value);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

/**
 * Saat formatı: SS:dd (örn: 17:40)
 */
export function formatChatTime(value: any): string {
  const d = parseChatDate(value);
  if (!d) return '';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Tam tarih ve saat formatı: GG.AA.YYYY SS:dd (örn: 24.12.2026 17:40)
 */
export function formatChatDateTime(value: any): string {
  const dateStr = formatChatDate(value);
  const timeStr = formatChatTime(value);
  if (!dateStr) return '';
  return timeStr ? `${dateStr} ${timeStr}` : dateStr;
}

function toIsoSafe(value: any): string {
  const d = parseChatDate(value);
  return d ? d.toISOString() : '';
}

// =============================================
// Tombstone helpers for deleted conversations
// =============================================

function getDeletedConvTombstones(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LOCAL_DELETED_CONVS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    // 60 saniyelik koruma süresi yeterli
    Object.entries(parsed).forEach(([id, ts]) => {
      if (now - ts < 60000) cleaned[id] = ts;
    });
    return cleaned;
  } catch {
    return {};
  }
}

function markConvDeletedLocally(conversationId: string) {
  try {
    const map = getDeletedConvTombstones();
    map[conversationId] = Date.now();
    localStorage.setItem(LOCAL_DELETED_CONVS_KEY, JSON.stringify(map));
  } catch {}
}

function clearConvDeletedTombstone(conversationId: string) {
  try {
    const map = getDeletedConvTombstones();
    if (map[conversationId]) {
      delete map[conversationId];
      localStorage.setItem(LOCAL_DELETED_CONVS_KEY, JSON.stringify(map));
    }
  } catch {}
}

function isConvRecentlyDeleted(conversationId: string): boolean {
  const map = getDeletedConvTombstones();
  return Boolean(map[conversationId]);
}

/**
 * Ziyaretçi müşterinin Firestore kurallarını geçebilmesi için sessizce Firebase Auth başlat
 */
async function ensureAuth() {
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch (e) {
      console.debug('Anonymous auth note:', e);
    }
  }
}

/**
 * Tenant ID veya Slug eşleştirme yardımcısı
 * örn: 'tenant-kadikoy' ve 'kadikoy-cep' aynı işletmeyi temsil eder
 */
export function normalizeTenantKey(key: string): string {
  if (!key) return '';
  return key.toLowerCase().replace('tenant-', '').replace(/[^a-z0-9]/g, '');
}

export function matchesTenant(convTenantId: string, targetTenantId: string): boolean {
  if (!convTenantId || !targetTenantId) return false;
  if (convTenantId === targetTenantId) return true;
  return normalizeTenantKey(convTenantId) === normalizeTenantKey(targetTenantId);
}

// =============================================
// Local Cache Helpers
// =============================================

export function getLocalConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(LOCAL_ALL_CONVS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalConversation(conv: Conversation) {
  try {
    clearConvDeletedTombstone(conv.id);
    const list = getLocalConversations();
    const idx = list.findIndex((c) => c.id === conv.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...conv };
    } else {
      list.unshift(conv);
    }
    localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(list));
    broadcastChatEvent({ type: 'CONV_UPDATED', conversation: conv });
  } catch (e) {}
}

export function getLocalMessages(conversationId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(LOCAL_MSG_KEY_PREFIX + conversationId);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalMessage(msg: ChatMessage) {
  try {
    const key = LOCAL_MSG_KEY_PREFIX + msg.conversationId;
    const list = getLocalMessages(msg.conversationId);
    if (!list.some((m) => m.id === msg.id)) {
      list.push(msg);
      localStorage.setItem(key, JSON.stringify(list));
    }

    // Üst konuşmayı da yerel olarak güncelle
    const convs = getLocalConversations();
    const conv = convs.find((c) => c.id === msg.conversationId);
    if (conv) {
      conv.lastMessage = msg.text;
      conv.lastMessageAt = msg.createdAt;
      conv.lastSenderType = msg.senderType;
      if (conv.type === 'tenant_superadmin') {
        if (msg.senderType === 'tenant') {
          conv.unreadCountSuperAdmin = (conv.unreadCountSuperAdmin || 0) + 1;
        } else if (msg.senderType === 'superadmin') {
          conv.unreadCountTenant = (conv.unreadCountTenant || 0) + 1;
        }
      } else {
        if (msg.senderType === 'customer') {
          conv.unreadCountTenant = (conv.unreadCountTenant || 0) + 1;
        } else if (msg.senderType === 'tenant') {
          conv.unreadCountCustomer = (conv.unreadCountCustomer || 0) + 1;
        }
      }
      localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(convs));
      broadcastChatEvent({ type: 'CONV_UPDATED', conversation: conv });
    }

    broadcastChatEvent({ type: 'MSG_ADDED', conversationId: msg.conversationId, message: msg });
  } catch (e) {}
}

function replaceLocalMessageId(conversationId: string, tempId: string, realId: string) {
  try {
    const key = LOCAL_MSG_KEY_PREFIX + conversationId;
    const list = getLocalMessages(conversationId);
    const idx = list.findIndex((m) => m.id === tempId);
    if (idx >= 0) {
      list[idx] = { ...list[idx], id: realId };
      localStorage.setItem(key, JSON.stringify(list));
      broadcastChatEvent({ type: 'MSG_ID_SYNCED', conversationId });
    }
  } catch {}
}

// =============================================
// Core Chat API
// =============================================

/**
 * Ziyaretçi/müşteri için tekil konuşma odasını getir veya yeni oluştur.
 */
export async function getOrCreateCustomerConversation(
  tenantId: string,
  tenantName: string,
  customer: CustomerInfo
): Promise<Conversation> {
  await ensureAuth();

  const convId = `conv_${tenantId}_${customer.sessionId}`;
  const nowIso = new Date().toISOString();

  const localConvData: Conversation = {
    id: convId,
    type: 'customer_tenant',
    tenantId,
    tenantName,
    customer,
    lastMessage: 'Sohbet başlatıldı',
    lastMessageAt: nowIso,
    lastSenderType: 'customer',
    unreadCountTenant: 0,
    unreadCountCustomer: 0,
    unreadCountSuperAdmin: 0,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // 1. Önce anında yerel depoya kaydet ve yayınla (0ms tepki süresi)
  saveLocalConversation(localConvData);

  // 2. Ardından Firestore'a kaydet
  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      const d = snap.data();
      const remoteData: Conversation = {
        id: snap.id,
        type: d.type || 'customer_tenant',
        tenantId: d.tenantId,
        tenantName: d.tenantName,
        customer: d.customer,
        lastMessage: d.lastMessage || '',
        lastMessageAt: toIsoSafe(d.lastMessageAt) || nowIso,
        lastSenderType: d.lastSenderType || 'customer',
        unreadCountTenant: d.unreadCountTenant || 0,
        unreadCountCustomer: d.unreadCountCustomer || 0,
        unreadCountSuperAdmin: d.unreadCountSuperAdmin || 0,
        status: d.status || 'active',
        createdAt: toIsoSafe(d.createdAt) || nowIso,
        updatedAt: toIsoSafe(d.updatedAt) || nowIso,
      };
      saveLocalConversation(remoteData);
      return remoteData;
    }

    const firestoreData = {
      type: 'customer_tenant',
      tenantId,
      tenantName,
      customer,
      lastMessage: 'Sohbet başlatıldı',
      lastMessageAt: serverTimestamp(),
      lastSenderType: 'customer',
      unreadCountTenant: 0,
      unreadCountCustomer: 0,
      unreadCountSuperAdmin: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(convRef, firestoreData);
  } catch (err) {
    console.debug('Firestore save note (local cache will ensure sync):', err);
  }

  return localConvData;
}

/**
 * İşletme ile Süper Admin arasındaki resmi destek odasını getir veya oluştur.
 */
export async function getOrCreateTenantAdminSupportConversation(
  tenantId: string,
  tenantName: string
): Promise<Conversation> {
  await ensureAuth();

  const convId = `conv_support_${tenantId}`;
  const nowIso = new Date().toISOString();

  // Eğer yerel depoda zaten varsa mevcut konuşmayı koru (son mesajını sıfırlama)
  const existingLocal = getLocalConversations().find((c) => c.id === convId);
  if (existingLocal) {
    return existingLocal;
  }

  const localConv: Conversation = {
    id: convId,
    type: 'tenant_superadmin',
    tenantId,
    tenantName,
    lastMessage: 'TeknikPro platform desteğine hoş geldiniz.',
    lastMessageAt: nowIso,
    lastSenderType: 'superadmin',
    unreadCountTenant: 0,
    unreadCountCustomer: 0,
    unreadCountSuperAdmin: 0,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  saveLocalConversation(localConv);

  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      const d = snap.data();
      const remoteData: Conversation = {
        id: snap.id,
        type: 'tenant_superadmin',
        tenantId: d.tenantId,
        tenantName: d.tenantName,
        lastMessage: d.lastMessage || '',
        lastMessageAt: toIsoSafe(d.lastMessageAt) || nowIso,
        lastSenderType: d.lastSenderType || 'superadmin',
        unreadCountTenant: d.unreadCountTenant || 0,
        unreadCountCustomer: d.unreadCountCustomer || 0,
        unreadCountSuperAdmin: d.unreadCountSuperAdmin || 0,
        status: d.status || 'active',
        createdAt: toIsoSafe(d.createdAt) || nowIso,
        updatedAt: toIsoSafe(d.updatedAt) || nowIso,
      };
      saveLocalConversation(remoteData);
      return remoteData;
    }

    await setDoc(convRef, {
      type: 'tenant_superadmin',
      tenantId,
      tenantName,
      lastMessage: 'TeknikPro platform desteğine hoş geldiniz.',
      lastMessageAt: serverTimestamp(),
      lastSenderType: 'superadmin',
      unreadCountTenant: 0,
      unreadCountCustomer: 0,
      unreadCountSuperAdmin: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.debug('Support conversation note:', err);
  }

  return localConv;
}

/**
 * Belirtilen odaya canlı mesaj gönderir.
 */
export async function sendChatMessage(params: {
  conversationId: string;
  tenantId: string;
  senderType: SenderType;
  senderId: string;
  senderName: string;
  text: string;
  isSupportChannel?: boolean;
}): Promise<ChatMessage> {
  await ensureAuth();

  const { conversationId, tenantId, senderType, senderName, senderId, text, isSupportChannel } = params;
  const nowIso = new Date().toISOString();
  const tempMsgId = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  const localMsg: ChatMessage = {
    id: tempMsgId,
    conversationId,
    tenantId,
    senderType,
    senderId,
    senderName,
    text: text.trim(),
    isRead: false,
    createdAt: nowIso,
  };

  // 1. Önce anında yerel kaydet ve BroadcastChannel ile diğer sekmelere fırlat!
  saveLocalMessage(localMsg);

  // 2. Ardından Firestore'a yaz
  try {
    const messagesColRef = collection(db, 'conversations', conversationId, 'messages');
    const convRef = doc(db, 'conversations', conversationId);

    const addedRef = await addDoc(messagesColRef, {
      conversationId,
      tenantId,
      senderType,
      senderId,
      senderName,
      text: text.trim(),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    // Yerel kayıttaki geçici ID'yi gerçek Firestore ID'si ile güncelle
    replaceLocalMessageId(conversationId, tempMsgId, addedRef.id);
    localMsg.id = addedRef.id;

    const updates: Record<string, any> = {
      lastMessage: text.trim(),
      lastMessageAt: serverTimestamp(),
      lastSenderType: senderType,
      updatedAt: serverTimestamp(),
    };

    if (isSupportChannel) {
      if (senderType === 'tenant') updates.unreadCountSuperAdmin = increment(1);
      else if (senderType === 'superadmin') updates.unreadCountTenant = increment(1);
    } else {
      if (senderType === 'customer') updates.unreadCountTenant = increment(1);
      else if (senderType === 'tenant') updates.unreadCountCustomer = increment(1);
    }

    await updateDoc(convRef, updates).catch(async () => {
      // Eğer konuşma belgesi silindiyse temel alanlarla yeniden oluştur
      const fallbackConv = getLocalConversations().find((c) => c.id === conversationId);
      if (fallbackConv) {
        await setDoc(
          convRef,
          {
            type: fallbackConv.type,
            tenantId: fallbackConv.tenantId,
            tenantName: fallbackConv.tenantName,
            ...(fallbackConv.customer ? { customer: fallbackConv.customer } : {}),
            lastMessage: text.trim(),
            lastMessageAt: serverTimestamp(),
            lastSenderType: senderType,
            unreadCountTenant: senderType === 'customer' || senderType === 'superadmin' ? 1 : 0,
            unreadCountCustomer: senderType === 'tenant' && !isSupportChannel ? 1 : 0,
            unreadCountSuperAdmin: senderType === 'tenant' && isSupportChannel ? 1 : 0,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
      }
    });
  } catch (err) {
    console.debug('Firestore message push note (local sync active):', err);
  }

  return localMsg;
}

/**
 * Tek bir mesajı siler (Yerel önbellek + Firestore)
 */
export async function deleteChatMessage(
  conversationId: string,
  messageId: string
): Promise<void> {
  await ensureAuth();

  // 1. Yerel depodan hemen sil
  let newLastMsgText = 'Mesajlar temizlendi';
  let newLastMsgAt = new Date().toISOString();
  let newLastSenderType: SenderType = 'customer';

  try {
    const key = LOCAL_MSG_KEY_PREFIX + conversationId;
    const list = getLocalMessages(conversationId).filter((m) => m.id !== messageId);
    localStorage.setItem(key, JSON.stringify(list));

    const latest = list[list.length - 1];
    if (latest) {
      newLastMsgText = latest.text;
      newLastMsgAt = latest.createdAt;
      newLastSenderType = latest.senderType;
    } else {
      newLastMsgText = 'Sohbet temizlendi';
    }

    const convs = getLocalConversations();
    const conv = convs.find((c) => c.id === conversationId);
    if (conv) {
      conv.lastMessage = newLastMsgText;
      conv.lastMessageAt = newLastMsgAt;
      if (latest) conv.lastSenderType = newLastSenderType;
      localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(convs));
      broadcastChatEvent({ type: 'CONV_UPDATED', conversation: conv });
    }

    broadcastChatEvent({ type: 'MSG_DELETED', conversationId, messageId });
  } catch (e) {}

  // 2. Firestore'dan sil ve konuşma özetini güncelle
  try {
    if (!messageId.startsWith('msg_')) {
      const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
      await deleteDoc(msgRef);
    }

    const convRef = doc(db, 'conversations', conversationId);
    await updateDoc(convRef, {
      lastMessage: newLastMsgText,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (err) {
    console.debug('Firestore deleteChatMessage note:', err);
  }
}

/**
 * Belirli bir konuşmadaki tüm mesajları temizler (Konuşma odası kalır, mesajlar silinir)
 */
export async function clearConversationMessages(conversationId: string): Promise<void> {
  await ensureAuth();
  const nowIso = new Date().toISOString();

  // 1. Yerel mesajları hemen temizle
  try {
    localStorage.setItem(LOCAL_MSG_KEY_PREFIX + conversationId, JSON.stringify([]));

    const convs = getLocalConversations();
    const conv = convs.find((c) => c.id === conversationId);
    if (conv) {
      conv.lastMessage = 'Mesajlar temizlendi';
      conv.lastMessageAt = nowIso;
      conv.unreadCountTenant = 0;
      conv.unreadCountCustomer = 0;
      conv.unreadCountSuperAdmin = 0;
      conv.updatedAt = nowIso;
      localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(convs));
      broadcastChatEvent({ type: 'CONV_UPDATED', conversation: conv });
    }

    broadcastChatEvent({ type: 'MSGS_CLEARED', conversationId });
  } catch (e) {}

  // 2. Firestore alt koleksiyonundaki tüm mesajları topluca sil
  try {
    const messagesColRef = collection(db, 'conversations', conversationId, 'messages');
    const snap = await getDocs(messagesColRef);
    const docs = snap.docs;

    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    const convRef = doc(db, 'conversations', conversationId);
    await updateDoc(convRef, {
      lastMessage: 'Mesajlar temizlendi',
      unreadCountTenant: 0,
      unreadCountCustomer: 0,
      unreadCountSuperAdmin: 0,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (err) {
    console.debug('Firestore clearConversationMessages note:', err);
  }
}

/**
 * Konuşma odasını ve içindeki tüm mesajları tamamen siler
 */
export async function deleteConversation(conversationId: string): Promise<void> {
  await ensureAuth();

  // 1. Yerel önbellekten ve listeden hemen kaldır
  markConvDeletedLocally(conversationId);
  try {
    localStorage.removeItem(LOCAL_MSG_KEY_PREFIX + conversationId);
    const filtered = getLocalConversations().filter((c) => c.id !== conversationId);
    localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(filtered));
    broadcastChatEvent({ type: 'CONV_DELETED', conversationId });
  } catch (e) {}

  // 2. Firestore'da önce mesajları, ardından konuşma belgesini sil
  try {
    const messagesColRef = collection(db, 'conversations', conversationId, 'messages');
    const snap = await getDocs(messagesColRef);
    const docs = snap.docs;

    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    const convRef = doc(db, 'conversations', conversationId);
    await deleteDoc(convRef);
  } catch (err) {
    console.debug('Firestore deleteConversation note:', err);
  }
}

/**
 * Belirli bir konuşma odasındaki mesajları canlı dinler (Firestore onSnapshot + BroadcastChannel + LocalStorage)
 */
export function subscribeToMessages(
  conversationId: string,
  callback: (messages: ChatMessage[]) => void
): () => void {
  // 1. Hemen yerel mesajları ver (0 ms bekleme)
  const initialLocal = getLocalMessages(conversationId);
  callback(initialLocal);

  // 2. Firestore'u dinle
  let unsubscribeFirestore = () => {};
  try {
    const messagesColRef = collection(db, 'conversations', conversationId, 'messages');
    const q = query(messagesColRef, orderBy('createdAt', 'asc'), limit(200));

    unsubscribeFirestore = onSnapshot(
      q,
      (snapshot) => {
        const remoteMsgs: ChatMessage[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          remoteMsgs.push({
            id: docSnap.id,
            conversationId: d.conversationId || conversationId,
            tenantId: d.tenantId,
            senderType: d.senderType,
            senderId: d.senderId,
            senderName: d.senderName,
            text: d.text,
            attachments: d.attachments,
            isRead: d.isRead ?? false,
            createdAt: toIsoSafe(d.createdAt) || new Date().toISOString(),
          });
        });

        try {
          const currentLocal = getLocalMessages(conversationId);

          if (!snapshot.metadata.fromCache) {
            // Sunucu verisi kesindir; sadece henüz yazılmakta olan son 5 saniyelik geçici yerel mesajları koru
            const now = Date.now();
            const pendingLocal = currentLocal.filter((lm) => {
              if (!lm.id.startsWith('msg_')) return false;
              const lmTime = parseChatDate(lm.createdAt)?.getTime() || 0;
              if (now - lmTime > 5000) return false;
              return !remoteMsgs.some(
                (rm) =>
                  rm.text === lm.text &&
                  Math.abs((parseChatDate(rm.createdAt)?.getTime() || 0) - lmTime) < 5000
              );
            });

            const synced = [...remoteMsgs, ...pendingLocal];
            localStorage.setItem(LOCAL_MSG_KEY_PREFIX + conversationId, JSON.stringify(synced));
            callback(synced);
          } else if (remoteMsgs.length > 0) {
            const merged = [...currentLocal];
            remoteMsgs.forEach((rm) => {
              const existIdx = merged.findIndex(
                (m) =>
                  m.id === rm.id ||
                  (m.text === rm.text &&
                    Math.abs(
                      (parseChatDate(m.createdAt)?.getTime() || 0) -
                        (parseChatDate(rm.createdAt)?.getTime() || 0)
                    ) < 3000)
              );
              if (existIdx >= 0) {
                merged[existIdx] = rm;
              } else {
                merged.push(rm);
              }
            });
            localStorage.setItem(LOCAL_MSG_KEY_PREFIX + conversationId, JSON.stringify(merged));
            callback(merged);
          }
        } catch {
          callback(remoteMsgs);
        }
      },
      (err) => {
        console.debug('Firestore message onSnapshot note:', err);
      }
    );
  } catch (err) {
    console.debug('subscribeToMessages catch:', err);
  }

  // 3. Sekmeler arası ve yerel olayları dinle
  const handleBus = (e: any) => {
    const data = e?.data || e?.detail;
    if (
      data?.conversationId === conversationId &&
      ['MSG_ADDED', 'MSG_DELETED', 'MSGS_CLEARED', 'CONV_DELETED', 'MSG_ID_SYNCED'].includes(
        data?.type
      )
    ) {
      callback(getLocalMessages(conversationId));
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_MSG_KEY_PREFIX + conversationId || e.key === LOCAL_SYNC_PING_KEY) {
      callback(getLocalMessages(conversationId));
    }
  };

  chatBus?.addEventListener('message', handleBus);
  window.addEventListener('tp_live_chat_event', handleBus as any);
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubscribeFirestore();
    chatBus?.removeEventListener('message', handleBus);
    window.removeEventListener('tp_live_chat_event', handleBus as any);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Bir işletmenin tüm konuşma odalarını dinler (Müşteri mesajları ve platform destek)
 */
export function subscribeToTenantConversations(
  tenantId: string,
  callback: (conversations: Conversation[]) => void
): () => void {
  const loadFilteredLocal = (): Conversation[] => {
    const all = getLocalConversations();
    return all
      .filter((c) => matchesTenant(c.tenantId, tenantId) && !isConvRecentlyDeleted(c.id))
      .sort((a, b) => {
        const tA = parseChatDate(a.lastMessageAt || a.createdAt)?.getTime() || 0;
        const tB = parseChatDate(b.lastMessageAt || b.createdAt)?.getTime() || 0;
        return tB - tA;
      });
  };

  // 1. İlk olarak anında yereldeki konuşmaları sun
  callback(loadFilteredLocal());

  // 2. Firestore'u dinle
  let unsubscribeFirestore = () => {};
  try {
    const convColRef = collection(db, 'conversations');
    const q = query(convColRef);

    unsubscribeFirestore = onSnapshot(
      q,
      (snapshot) => {
        const firestoreList: Conversation[] = [];
        snapshot.forEach((docSnap) => {
          if (isConvRecentlyDeleted(docSnap.id)) return;
          const d = docSnap.data();
          if (matchesTenant(d.tenantId, tenantId)) {
            firestoreList.push({
              id: docSnap.id,
              type: d.type || 'customer_tenant',
              tenantId: d.tenantId,
              tenantName: d.tenantName,
              customer: d.customer,
              lastMessage: d.lastMessage || '',
              lastMessageAt: toIsoSafe(d.lastMessageAt),
              lastSenderType: d.lastSenderType || 'customer',
              unreadCountTenant: d.unreadCountTenant || 0,
              unreadCountCustomer: d.unreadCountCustomer || 0,
              unreadCountSuperAdmin: d.unreadCountSuperAdmin || 0,
              status: d.status || 'active',
              createdAt: toIsoSafe(d.createdAt),
              updatedAt: toIsoSafe(d.updatedAt),
            });
          }
        });

        const localList = loadFilteredLocal();
        const mergedMap = new Map<string, Conversation>();

        if (!snapshot.metadata.fromCache) {
          // Sunucu kesin durumu: sadece son 10 saniyede yerel oluşturulmuş bekleyen odaları koru
          const now = Date.now();
          localList.forEach((c) => {
            const createdMs = parseChatDate(c.createdAt || c.lastMessageAt)?.getTime() || 0;
            if (now - createdMs < 10000) {
              mergedMap.set(c.id, c);
            }
          });
          firestoreList.forEach((c) => mergedMap.set(c.id, c));
        } else {
          localList.forEach((c) => mergedMap.set(c.id, c));
          firestoreList.forEach((c) => mergedMap.set(c.id, c));
        }

        const merged = Array.from(mergedMap.values()).sort((a, b) => {
          const tA = parseChatDate(a.lastMessageAt || a.createdAt)?.getTime() || 0;
          const tB = parseChatDate(b.lastMessageAt || b.createdAt)?.getTime() || 0;
          return tB - tA;
        });

        // Yerel depoda sadece bu işletmenin listesini güncelle (diğer işletmeleri koru)
        try {
          const otherTenantsLocal = getLocalConversations().filter(
            (x) => !matchesTenant(x.tenantId, tenantId)
          );
          localStorage.setItem(
            LOCAL_ALL_CONVS_KEY,
            JSON.stringify([...merged, ...otherTenantsLocal])
          );
        } catch {}

        callback(merged);
      },
      (err) => {
        console.debug('Firestore tenant conversations note:', err);
      }
    );
  } catch (err) {
    console.debug('subscribeToTenantConversations catch:', err);
  }

  // 3. Sekmeler arası olay dinleyicisi
  const handleBus = () => {
    callback(loadFilteredLocal());
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ALL_CONVS_KEY || e.key === LOCAL_SYNC_PING_KEY) {
      callback(loadFilteredLocal());
    }
  };

  chatBus?.addEventListener('message', handleBus);
  window.addEventListener('tp_live_chat_event', handleBus);
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubscribeFirestore();
    chatBus?.removeEventListener('message', handleBus);
    window.removeEventListener('tp_live_chat_event', handleBus);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Süper Admin için tüm platform destek konuşmalarını dinler
 */
export function subscribeToSuperAdminConversations(
  callback: (conversations: Conversation[]) => void
): () => void {
  const loadLocalSupport = (): Conversation[] => {
    return getLocalConversations()
      .filter((c) => c.type === 'tenant_superadmin' && !isConvRecentlyDeleted(c.id))
      .sort((a, b) => {
        const tA = parseChatDate(a.lastMessageAt || a.createdAt)?.getTime() || 0;
        const tB = parseChatDate(b.lastMessageAt || b.createdAt)?.getTime() || 0;
        return tB - tA;
      });
  };

  callback(loadLocalSupport());

  let unsubscribeFirestore = () => {};
  try {
    const convColRef = collection(db, 'conversations');
    const q = query(convColRef, where('type', '==', 'tenant_superadmin'));

    unsubscribeFirestore = onSnapshot(
      q,
      (snapshot) => {
        const list: Conversation[] = [];
        snapshot.forEach((docSnap) => {
          if (isConvRecentlyDeleted(docSnap.id)) return;
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            type: 'tenant_superadmin',
            tenantId: d.tenantId,
            tenantName: d.tenantName,
            lastMessage: d.lastMessage || '',
            lastMessageAt: toIsoSafe(d.lastMessageAt),
            lastSenderType: d.lastSenderType || 'tenant',
            unreadCountTenant: d.unreadCountTenant || 0,
            unreadCountCustomer: d.unreadCountCustomer || 0,
            unreadCountSuperAdmin: d.unreadCountSuperAdmin || 0,
            status: d.status || 'active',
            createdAt: toIsoSafe(d.createdAt),
            updatedAt: toIsoSafe(d.updatedAt),
          });
        });

        const localList = loadLocalSupport();
        const mergedMap = new Map<string, Conversation>();
        if (!snapshot.metadata.fromCache) {
          const now = Date.now();
          localList.forEach((c) => {
            const createdMs = parseChatDate(c.createdAt || c.lastMessageAt)?.getTime() || 0;
            if (now - createdMs < 10000) {
              mergedMap.set(c.id, c);
            }
          });
          list.forEach((c) => mergedMap.set(c.id, c));
        } else {
          localList.forEach((c) => mergedMap.set(c.id, c));
          list.forEach((c) => mergedMap.set(c.id, c));
        }

        const merged = Array.from(mergedMap.values()).sort((a, b) => {
          const tA = parseChatDate(a.lastMessageAt || a.createdAt)?.getTime() || 0;
          const tB = parseChatDate(b.lastMessageAt || b.createdAt)?.getTime() || 0;
          return tB - tA;
        });

        try {
          const nonSupportLocal = getLocalConversations().filter(
            (x) => x.type !== 'tenant_superadmin'
          );
          localStorage.setItem(
            LOCAL_ALL_CONVS_KEY,
            JSON.stringify([...merged, ...nonSupportLocal])
          );
        } catch {}

        callback(merged);
      },
      (err) => {
        console.debug('subscribeToSuperAdminConversations note:', err);
      }
    );
  } catch (err) {
    console.debug('subscribeToSuperAdminConversations catch:', err);
  }

  const handleBus = () => callback(loadLocalSupport());
  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ALL_CONVS_KEY || e.key === LOCAL_SYNC_PING_KEY) {
      callback(loadLocalSupport());
    }
  };

  chatBus?.addEventListener('message', handleBus);
  window.addEventListener('tp_live_chat_event', handleBus);
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubscribeFirestore();
    chatBus?.removeEventListener('message', handleBus);
    window.removeEventListener('tp_live_chat_event', handleBus);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Konuşmayı okundu olarak işaretle
 */
export async function markConversationAsRead(
  conversationId: string,
  reader: 'customer' | 'tenant' | 'superadmin'
): Promise<void> {
  // 1. Yerel depoyu güncelle
  try {
    const list = getLocalConversations();
    const conv = list.find((c) => c.id === conversationId);
    if (conv) {
      if (reader === 'tenant') conv.unreadCountTenant = 0;
      if (reader === 'customer') conv.unreadCountCustomer = 0;
      if (reader === 'superadmin') conv.unreadCountSuperAdmin = 0;
      localStorage.setItem(LOCAL_ALL_CONVS_KEY, JSON.stringify(list));
      broadcastChatEvent({ type: 'CONV_UPDATED', conversation: conv });
    }
  } catch {}

  // 2. Firestore'u güncelle
  try {
    const convRef = doc(db, 'conversations', conversationId);
    const updates: Record<string, any> = {};
    if (reader === 'tenant') updates.unreadCountTenant = 0;
    if (reader === 'customer') updates.unreadCountCustomer = 0;
    if (reader === 'superadmin') updates.unreadCountSuperAdmin = 0;
    await updateDoc(convRef, updates);
  } catch {}
}
