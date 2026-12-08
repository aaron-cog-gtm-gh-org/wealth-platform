// Who is signed in to the migrated PV screens. Until slice 006 (auth) lands every screen runs as the
// seeded PVADMIN, the user the legacy parity harnesses log in as; 006 replaces `currentSession`.
export type PvRole = 'ADVISER' | 'OPS' | 'ADMIN';
export interface PvSession { userId: number; userName: string; role: PvRole }

export const DEFAULT_SESSION: PvSession = { userId: 1, userName: 'PVADMIN', role: 'ADMIN' };
export const currentSession = (): PvSession => DEFAULT_SESSION;
