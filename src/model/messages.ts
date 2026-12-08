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

/** A fresh GET of the page: the legacy query string read only on the messages screen. */
export function readMessageParams(search = window.location.search): MessageBrowserState {
  return new URLSearchParams(search).get('screen') === 'messages' ? loadMessages(messageFiles(), search) : INITIAL_MESSAGE_STATE;
}

/** After List (`type`, `date`) or opening a file (`file`), so reload/back replay the same legacy GET. */
export function pushMessageParams(p: { type?: TypeValue; date?: string; file?: string }) {
  const q = new URLSearchParams(window.location.search);
  for (const k of ['type', 'date', 'file']) q.delete(k);
  if (p.type === 'MT535') q.set('type', '535');
  else if (p.type === 'MT54x') q.set('type', '54x');
  if (p.date?.trim()) q.set('date', p.date.trim());
  if (p.file != null) q.set('file', p.file);
  window.history.pushState(null, '', '?' + q.toString());
}
