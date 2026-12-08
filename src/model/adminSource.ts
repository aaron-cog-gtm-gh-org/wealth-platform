/// <reference types="vite/client" />
/**
 * Slice-007 source for the admin screen: the in-memory archive index built from `virtual:pv-archive` and the
 * seed APP_USER rows (specs/007-admin/plan.md) with Last Login from PvStore (006). Reload rebuilds the index, as ArchiveIndex.Reload does.
 */
import archive from 'virtual:pv-archive';
import { buildPvArchiveIndex } from './pv/archive';
import type { PvArchiveIndex } from './pv/archive';
import { APP_USER } from './pv/seed';
import { browserStore } from './pv/store';
import { listUsers } from './pv/users';

/** The fixture's archive root (vite.config.ts `ARCHIVE`), shown as Archive Root. */
export const ADMIN_ARCHIVE_ROOT = 'fixtures/legacy/archive';

let current: PvArchiveIndex | null = null;
export const adminIndex = () => (current ??= buildPvArchiveIndex(archive, ADMIN_ARCHIVE_ROOT));
export function reloadAdminIndex() { current = buildPvArchiveIndex(archive, ADMIN_ARCHIVE_ROOT); return current; }
export const adminUsers = () => listUsers(APP_USER, browserStore());
