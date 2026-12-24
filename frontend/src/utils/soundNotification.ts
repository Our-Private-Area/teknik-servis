/* =============================================
   Canlı Mesajlaşma Bildirim Sesi (Web Audio API)
   Harici ses dosyası gerektirmez, tarayıcıda anında çalışır.
   ============================================= */

export type ChatSoundScope = 'tenant' | 'superadmin' | 'customer';

const SOUND_PREF_KEY_PREFIX = 'tp_chat_sound_enabled_';
const SOUND_PREF_EVENT = 'tp_chat_sound_pref_changed';

let sharedAudioCtx: AudioContext | null = null;
const lastPlayedAt: Record<ChatSoundScope, number> = {
  tenant: 0,
  superadmin: 0,
  customer: 0,
};

function getPrefKey(scope: ChatSoundScope): string {
  return `${SOUND_PREF_KEY_PREFIX}${scope}`;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockChatAudio(): void {
  getAudioContext();
}

export function isChatSoundEnabled(scope: ChatSoundScope): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(getPrefKey(scope));
    if (raw === null) return true; // Varsayılan olarak açık
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setChatSoundEnabled(scope: ChatSoundScope, enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getPrefKey(scope), String(enabled));
    window.dispatchEvent(
      new CustomEvent(SOUND_PREF_EVENT, { detail: { scope, enabled } })
    );
  } catch {}
}

export function subscribeChatSoundPreference(
  scope: ChatSoundScope,
  callback: (enabled: boolean) => void
): () => void {
  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.scope === scope && typeof detail?.enabled === 'boolean') {
      callback(detail.enabled);
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === getPrefKey(scope)) {
      callback(isChatSoundEnabled(scope));
    }
  };

  window.addEventListener(SOUND_PREF_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(SOUND_PREF_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Yumuşak ve net iki tonlu bildirim zil sesi çalar.
 */
export function playChimeSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    // 1. Nota (E5 - ~659 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.0001, now);
    gain1.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);

    // 2. Nota (A5 - ~880 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.11);
    gain2.gain.setValueAtTime(0.0001, now + 0.11);
    gain2.gain.exponentialRampToValueAtTime(0.16, now + 0.13);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.11);
    osc2.stop(now + 0.47);
  } catch (err) {
    console.debug('Chat notification sound note:', err);
  }
}

/**
 * İlgili panel için ses açıksa (ve kısa süre içinde tekrar çalınmadıysa) bildirim sesi çalar.
 */
export function playChatNotificationSound(scope: ChatSoundScope): void {
  if (!isChatSoundEnabled(scope)) return;

  const nowMs = Date.now();
  if (nowMs - lastPlayedAt[scope] < 600) return;
  lastPlayedAt[scope] = nowMs;

  playChimeSound();
}
