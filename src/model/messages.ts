/// <reference types="vite/client" />
/**
 * The message browser's archive and URL: every file of `virtual:pv-archive` indexed as
 * `ArchiveIndex.Files`, and the MessageBrowser.aspx query string (`?type=&date=&file=`) on `?screen=messages`.
 */
import archive from 'virtual:pv-archive';
import { INITIAL_MESSAGE_STATE, loadMessages } from './messageBrowser';
import type { MessageBrowserState, TypeValue } from './messageBrowser';
import { buildArchiveFiles } from './pv/archiveFiles';
import type { ArchiveFileEntry } from './pv/archiveFiles';

let files: ArchiveFileEntry[] | null = null;
export const messageFiles = () => (files ??= buildArchiveFiles(archive));

const pick = (st: MessageBrowserState): MessageBrowserState =>
  Object.fromEntries(Object.keys(INITIAL_MESSAGE_STATE).map(k => [k, st[k as keyof MessageBrowserState]])) as unknown as MessageBrowserState;

/**
 * On `?screen=messages`: the state saved with the history entry (legacy browser history over postbacks),
 * else a fresh GET of the page with the legacy query string.
 */
export function readMessageParams(search = window.location.search, saved: unknown = window.history.state): MessageBrowserState {
  if (new URLSearchParams(search).get('screen') !== 'messages') return INITIAL_MESSAGE_STATE;
  const msg = (saved as { messages?: MessageBrowserState } | null)?.messages;
  return msg ? pick(msg) : loadMessages(messageFiles(), search);
}

/**
 * After List (`type`, always set so a reload lists again, and `date`) or opening a file (`file`): a new history
 * entry carrying the resulting state, so Back/Forward and reload return to the same list, page or file.
 */
export function pushMessages(st: MessageBrowserState, p: { type?: TypeValue; date?: string; file?: string }) {
  const q = new URLSearchParams(window.location.search);
  for (const k of ['type', 'date', 'file']) q.delete(k);
  if (p.type != null) q.set('type', p.type === 'MT535' ? '535' : p.type === 'MT54x' ? '54x' : '');
  if (p.date?.trim()) q.set('date', p.date.trim());
  if (p.file != null) q.set('file', p.file);
  window.history.pushState({ messages: pick(st) }, '', '?' + q.toString());
}

/** Paging is a postback on the same entry: update the saved state without a new history entry. */
export function replaceMessages(st: MessageBrowserState) {
  window.history.replaceState({ ...(window.history.state ?? {}), messages: pick(st) }, '', window.location.href);
}

/** Leaving the screen or arriving from the nav (a plain `MessageBrowser.aspx` link): drop the message query. */
export function stripMessageParams(q: URLSearchParams) {
  for (const k of ['type', 'date', 'file']) q.delete(k);
  return q;
}
