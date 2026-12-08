/**
 * Who is signed in to the migrated PV screens (slice 006): legacy `Session["UserId"|"UserName"|"Role"]`, kept in
 * `sessionStorage` so it survives a reload and ends with the tab, like the non-persistent forms cookie. No idle
 * timeout is ported. Outside `UiState` (phase2-architecture D6).
 */
export type PvRole = 'ADVISER' | 'OPS' | 'ADMIN';
/** `role` is `APP_USER.ROLE_CD` as stored; the role gates compare it ordinally, as `BasePage` does. */
export interface PvSession { userId: number; userName: string; role: PvRole | string }

export const SESSION_KEY = 'pv.session.v1';
export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'clear'>;

const isSession = (v: unknown): v is PvSession => {
  const s = v as Partial<PvSession> | null;
  return !!s && typeof s.userId === 'number' && typeof s.userName === 'string' && s.userName !== '' && typeof s.role === 'string';
};

export function createSessionStore(storage: SessionStorageLike | null) {
  let memory: PvSession | null = null;
  return {
    current(): PvSession | null {
      if (!storage) return memory;
      try {
        const v: unknown = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null');
        return isSession(v) ? { userId: v.userId, userName: v.userName, role: v.role } : null;
      } catch {
        return null;
      }
    },
    start(s: PvSession) { memory = { ...s }; storage?.setItem(SESSION_KEY, JSON.stringify(memory)); },
    /** `Session.Abandon()`: every session value goes (the session key and 002's last client search). */
    abandon() { memory = null; storage?.clear(); },
  };
}

const sessionStorageOrNull = (): SessionStorageLike | null => {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
};
let browser: ReturnType<typeof createSessionStore> | null = null;
const browserSession = () => (browser ??= createSessionStore(sessionStorageOrNull()));

/** The signed-in session, or null before sign-in and after Log out. */
export const currentSession = (): PvSession | null => browserSession().current();
export const startSession = (s: PvSession) => browserSession().start(s);
export const endSession = () => browserSession().abandon();
