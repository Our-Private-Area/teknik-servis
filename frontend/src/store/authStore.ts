import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  updatePassword,
  signOut,
} from 'firebase/auth';
import { useTenantStore, getTenantDefaultEmail, INITIAL_TENANTS } from './tenantStore';
import { useStaffStore } from './staffStore';
import { Tenant } from '../types';
import { auth, db } from '../services/firebase';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'superadmin' | 'tenant' | 'staff';
  tenantId?: string;
  tenantSlug?: string;
}

export interface SuperAdminCredentialMeta {
  email: string;
  updatedAt?: string;
}

interface SuperAdminCredentialRecord {
  email: string;
  passwordHash: string;
  updatedAt: string;
}

interface AuthState {
  currentUser: AuthUser | null;
  isAuthenticated: boolean;
  loginAsTenant: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  loginAsSuperAdmin: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  changeSuperAdminPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; message?: string; updatedAt?: string }>;
  getSuperAdminCredentialMeta: () => Promise<SuperAdminCredentialMeta>;
  logout: () => Promise<void>;
}

const DEFAULT_SUPERADMIN_EMAIL = (
  import.meta.env.VITE_SUPERADMIN_EMAIL || 'admin@teknikpro.com'
).toLowerCase();
const DEFAULT_SUPERADMIN_PASSWORD = import.meta.env.VITE_SUPERADMIN_PASSWORD || 'Admin2026!';
const LOCAL_SA_CACHE_KEY = 'tp_superadmin_cred_cache_v1';

// =============================================
// SHA-256 Şifre Özetleme (Web Crypto + Saf JS Yedeği)
// Şifre veritabanında asla düz metin saklanmaz.
// =============================================

function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);

      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function hashSuperAdminPassword(email: string, password: string): Promise<string> {
  const payload = `tp_sa_v1::${email.trim().toLowerCase()}::${password}`;
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(payload);
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to pure JS SHA-256
  }
  const utf8 = unescape(encodeURIComponent(payload));
  return sha256Fallback(utf8);
}

// =============================================
// Firestore Oturum & Süper Admin Kayıt Yardımcıları
// =============================================

async function ensureAnonymousOrAuthSession() {
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch {
      // ignore
    }
  }
}

function readCachedSuperAdminRecord(): SuperAdminCredentialRecord | null {
  try {
    const raw = localStorage.getItem(LOCAL_SA_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.email && parsed?.passwordHash) return parsed;
  } catch {}
  return null;
}

function writeCachedSuperAdminRecord(rec: SuperAdminCredentialRecord) {
  try {
    localStorage.setItem(LOCAL_SA_CACHE_KEY, JSON.stringify(rec));
  } catch {}
}

async function loadSuperAdminRecordFromDb(): Promise<SuperAdminCredentialRecord> {
  await ensureAnonymousOrAuthSession();

  // 1. Ana koleksiyon: platformSettings/superadmin
  try {
    const primarySnap = await getDoc(doc(db, 'platformSettings', 'superadmin'));
    if (primarySnap.exists()) {
      const d = primarySnap.data();
      if (d?.email && d?.passwordHash) {
        const rec: SuperAdminCredentialRecord = {
          email: String(d.email).toLowerCase(),
          passwordHash: String(d.passwordHash),
          updatedAt: d.updatedAt || new Date().toISOString(),
        };
        writeCachedSuperAdminRecord(rec);
        return rec;
      }
    }
  } catch {
    // Kurallar henüz yayında değilse yedek koleksiyona bak
  }

  // 2. Yedek koleksiyon: platformTransactions/__superadmin_auth__
  try {
    const fallbackSnap = await getDoc(doc(db, 'platformTransactions', '__superadmin_auth__'));
    if (fallbackSnap.exists()) {
      const d = fallbackSnap.data();
      if (d?.email && d?.passwordHash) {
        const rec: SuperAdminCredentialRecord = {
          email: String(d.email).toLowerCase(),
          passwordHash: String(d.passwordHash),
          updatedAt: d.updatedAt || new Date().toISOString(),
        };
        writeCachedSuperAdminRecord(rec);
        return rec;
      }
    }
  } catch {
    // Çevrimdışıysa yerel önbelleğe düş
    const cached = readCachedSuperAdminRecord();
    if (cached) return cached;
  }

  // 3. Veritabanında henüz kayıt yoksa varsayılan şifreyi özetleyip veritabanına ilk kez kaydet
  const cached = readCachedSuperAdminRecord();
  if (cached) return cached;

  const initialRecord: SuperAdminCredentialRecord = {
    email: DEFAULT_SUPERADMIN_EMAIL,
    passwordHash: await hashSuperAdminPassword(DEFAULT_SUPERADMIN_EMAIL, DEFAULT_SUPERADMIN_PASSWORD),
    updatedAt: new Date().toISOString(),
  };

  await persistSuperAdminRecordToDb(initialRecord).catch(() => {});
  return initialRecord;
}

async function persistSuperAdminRecordToDb(rec: SuperAdminCredentialRecord): Promise<void> {
  await ensureAnonymousOrAuthSession();

  let savedToFirestore = false;
  let lastError: unknown = null;

  try {
    await setDoc(doc(db, 'platformSettings', 'superadmin'), {
      email: rec.email,
      passwordHash: rec.passwordHash,
      updatedAt: rec.updatedAt,
    });
    savedToFirestore = true;
  } catch (err) {
    lastError = err;
  }

  try {
    await setDoc(doc(db, 'platformTransactions', '__superadmin_auth__'), {
      id: '__superadmin_auth__',
      isSystemAuthConfig: true,
      email: rec.email,
      passwordHash: rec.passwordHash,
      updatedAt: rec.updatedAt,
    });
    savedToFirestore = true;
  } catch (err) {
    lastError = err;
  }

  if (!savedToFirestore) {
    console.error('Firestore superadmin password save failed:', lastError);
    throw lastError || new Error('Firestore save failed');
  }

  // Yerel önbelleği yalnızca Firestore kaydı BAŞARILI olduktan sonra güncelle
  writeCachedSuperAdminRecord(rec);
}

// Helper to authenticate session with Firebase Auth to satisfy Firestore Security Rules
async function syncFirebaseAuth(email: string, pass: string) {
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (fbErr: any) {
    if (
      fbErr.code === 'auth/user-not-found' ||
      fbErr.code === 'auth/invalid-credential' ||
      fbErr.code === 'auth/invalid-login-credentials'
    ) {
      try {
        await createUserWithEmailAndPassword(auth, email, pass);
      } catch {
        try {
          await signInAnonymously(auth);
        } catch {
          // ignore
        }
      }
    } else {
      try {
        await signInAnonymously(auth);
      } catch {
        // ignore
      }
    }
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      currentUser: null,
      isAuthenticated: false,

      loginAsTenant: async (inputEmail: string, inputPass: string) => {
        const cleanEmail = inputEmail.trim().toLowerCase();
        const cleanPass = inputPass.trim();

        if (!cleanEmail || !cleanPass) {
          return { success: false, message: 'Lütfen e-posta ve şifrenizi girin.' };
        }

        const storeTenants = useTenantStore.getState().tenants || [];
        const { staffMembers } = useStaffStore.getState();

        // 1. Birleştirilmiş işletme listesi
        const allTenantsMap = new Map<string, Tenant>();
        for (const it of INITIAL_TENANTS) {
          allTenantsMap.set(it.id, { ...it });
        }
        for (const st of storeTenants) {
          const existing = allTenantsMap.get(st.id);
          allTenantsMap.set(st.id, {
            ...existing,
            ...st,
            loginEmail: st.loginEmail || existing?.loginEmail || getTenantDefaultEmail(st.slug),
            password:
              st.password ||
              existing?.password ||
              (st.slug === 'bursa-bilisim'
                ? 'Bursa2026!'
                : st.slug === 'kadikoy-cep'
                ? 'Kadikoy2026!'
                : 'Teknik2026!'),
          });
        }
        const allTenants = Array.from(allTenantsMap.values());

        // 2. İşletme e-posta ve slug eşleşmesi
        const matchedTenant = allTenants.find((t) => {
          const loginMatch = t.loginEmail?.toLowerCase() === cleanEmail;
          const contactMatch = t.email?.toLowerCase() === cleanEmail;
          const defaultEmailMatch = getTenantDefaultEmail(t.slug).toLowerCase() === cleanEmail;
          const cleanSlug = t.slug.toLowerCase().replace(/[^a-z0-9]/g, '');
          const emailPrefix = cleanEmail.split('@')[0].replace(/[^a-z0-9]/g, '');
          const prefixMatch =
            emailPrefix.length >= 4 && (cleanSlug.includes(emailPrefix) || emailPrefix.includes(cleanSlug));
          return loginMatch || contactMatch || defaultEmailMatch || prefixMatch;
        });

        if (matchedTenant) {
          const expectedPassword =
            matchedTenant.password ||
            (matchedTenant.slug === 'bursa-bilisim'
              ? 'Bursa2026!'
              : matchedTenant.slug === 'kadikoy-cep'
              ? 'Kadikoy2026!'
              : 'Teknik2026!');

          if (cleanPass !== expectedPassword) {
            return {
              success: false,
              message: 'E-posta adresi veya şifre hatalı.',
            };
          }

          await syncFirebaseAuth(cleanEmail, cleanPass);

          const user: AuthUser = {
            id: matchedTenant.id,
            email: cleanEmail,
            name: matchedTenant.brandName || matchedTenant.name,
            role: 'tenant',
            tenantId: matchedTenant.id,
            tenantSlug: matchedTenant.slug,
          };

          useTenantStore.getState().setCurrentTenant(matchedTenant);
          set({ currentUser: user, isAuthenticated: true });
          return { success: true };
        }

        // 3. Personel hesabı kontrolü
        const matchedStaff = staffMembers.find((s) => s.email?.toLowerCase() === cleanEmail);
        if (matchedStaff) {
          if (cleanPass !== 'Personel2026!') {
            return { success: false, message: 'E-posta adresi veya şifre hatalı.' };
          }

          await syncFirebaseAuth(cleanEmail, cleanPass);

          const staffTenant = allTenants.find((t) => t.id === matchedStaff.tenantId);
          if (staffTenant) {
            useTenantStore.getState().setCurrentTenant(staffTenant);
          }

          const user: AuthUser = {
            id: matchedStaff.id,
            email: cleanEmail,
            name: matchedStaff.name,
            role: 'staff',
            tenantId: matchedStaff.tenantId,
            tenantSlug: staffTenant?.slug,
          };

          set({ currentUser: user, isAuthenticated: true });
          return { success: true };
        }

        return {
          success: false,
          message: 'E-posta adresi veya şifre hatalı.',
        };
      },

      loginAsSuperAdmin: async (inputEmail: string, inputPass: string) => {
        const cleanEmail = inputEmail.trim().toLowerCase();
        const cleanPass = inputPass.trim();

        if (!cleanEmail || !cleanPass) {
          return { success: false, message: 'Lütfen e-posta ve şifrenizi girin.' };
        }

        const record = await loadSuperAdminRecordFromDb();
        const inputHash = await hashSuperAdminPassword(record.email, cleanPass);

        if (cleanEmail === record.email.toLowerCase() && inputHash === record.passwordHash) {
          await syncFirebaseAuth(cleanEmail, cleanPass);

          const user: AuthUser = {
            id: 'superadmin-root',
            email: record.email,
            name: 'Platform Süper Yöneticisi',
            role: 'superadmin',
          };

          set({ currentUser: user, isAuthenticated: true });
          return { success: true };
        }

        return { success: false, message: 'Süper Admin e-posta veya şifresi hatalı!' };
      },

      changeSuperAdminPassword: async (currentPass: string, newPass: string) => {
        const cleanCurrent = currentPass.trim();
        const cleanNew = newPass.trim();

        if (!cleanCurrent || !cleanNew) {
          return { success: false, message: 'Lütfen mevcut ve yeni şifrenizi girin.' };
        }

        if (cleanNew.length < 6) {
          return { success: false, message: 'Yeni şifre en az 6 karakter olmalıdır.' };
        }

        const record = await loadSuperAdminRecordFromDb();
        const currentHash = await hashSuperAdminPassword(record.email, cleanCurrent);

        if (currentHash !== record.passwordHash) {
          return { success: false, message: 'Mevcut şifreniz hatalı.' };
        }

        if (cleanCurrent === cleanNew) {
          return { success: false, message: 'Yeni şifre mevcut şifrenizle aynı olamaz.' };
        }

        const updatedAt = new Date().toISOString();
        const newHash = await hashSuperAdminPassword(record.email, cleanNew);
        const nextRecord: SuperAdminCredentialRecord = {
          email: record.email,
          passwordHash: newHash,
          updatedAt,
        };

        try {
          await persistSuperAdminRecordToDb(nextRecord);
        } catch {
          return {
            success: false,
            message: 'Şifre veritabanına kaydedilirken bağlantı hatası oluştu.',
          };
        }

        // Firebase Auth kullanıcısı e-posta/şifre ile açıksa orada da şifreyi güncelle
        try {
          if (auth.currentUser && !auth.currentUser.isAnonymous) {
            await updatePassword(auth.currentUser, cleanNew);
          }
        } catch {
          // ignore if re-auth required
        }

        return { success: true, updatedAt };
      },

      getSuperAdminCredentialMeta: async () => {
        const rec = await loadSuperAdminRecordFromDb();
        return { email: rec.email, updatedAt: rec.updatedAt };
      },

      logout: async () => {
        try {
          await signOut(auth);
        } catch {
          // ignore
        }
        set({ currentUser: null, isAuthenticated: false });
      },
    }),
    {
      name: 'teknikpro-auth-storage',
    }
  )
);

// Sayfa yenilendiğinde veya oturum hafızadayken Firebase Auth bağlantısını canlı tut
if (typeof window !== 'undefined') {
  auth.onAuthStateChanged((firebaseUser) => {
    if (!firebaseUser && useAuthStore.getState().isAuthenticated) {
      signInAnonymously(auth).catch(() => {});
    }
  });
}
