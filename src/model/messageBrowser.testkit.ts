// Node-only helpers shared by the message browser tests and scripts/legacy-parity/check-message-browser.ts:
// the archive read from disk the way `virtual:pv-archive` builds it, legacy capture steps replayed through
// the reducers, and a page rendered into the field-level shape `parsePage` (capture-baseline.mjs) produces.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ARCHIVE_ROOT, INITIAL_MESSAGE_STATE, buildMessageBrowserPage, listMessages, loadMessages, pageMessages } from './messageBrowser';
import type { MessageBrowserPage, MessageBrowserState, TypeValue } from './messageBrowser';
import { buildArchiveFiles } from './pv/archiveFiles';
import type { ArchiveSourceFile } from './pv/archiveFiles';

export function readArchive(root = ARCHIVE_ROOT): ArchiveSourceFile[] {
  const walk = (dir: string): string[] => readdirSync(dir).sort().flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  return walk(root).filter(f => f.endsWith('.txt')).map(f => {
    const path = relative(root, f).split('\\').join('/');
    return { path, name: path.slice(path.lastIndexOf('/') + 1), size: statSync(f).size, text: readFileSync(f, 'utf8') };
  });
}

let cached: ReturnType<typeof buildArchiveFiles> | null = null;
export const archiveFiles = () => (cached ??= buildArchiveFiles(readArchive()));

export type Step = { get: string } | { list: { type: TypeValue; date: string; safe: string } } | { page: number };

/** One captured request replayed against the modern state (a pager step posts the form as rendered). */
export function replay(st: MessageBrowserState, step: Step): MessageBrowserState {
  const files = archiveFiles();
  if ('get' in step) return loadMessages(files, step.get ? '?' + step.get : '');
  if ('list' in step) return listMessages(files, st, step.list);
  return pageMessages(files, st, { type: st.msgType ?? '', date: st.msgDate.trim(), safe: st.msgSafe.trim() }, step.page);
}

export const replayAll = (steps: Step[]) => steps.reduce<MessageBrowserState[]>((acc, s) => [...acc, replay(acc[acc.length - 1] ?? INITIAL_MESSAGE_STATE, s)], []);

/** True when `page` is a link the rendered pager offers (legacy rejects any other `Page$n` postback). */
export const pagerOffers = (p: MessageBrowserPage, page: number) => !!p.grid?.pager?.some(i => !i.current && i.page === page);

/** The legacy root is the PV install's absolute archive path; compare the part below it. */
export const legacyPath = (s: string) => s.replace(/^.*?\/archive\//, ARCHIVE_ROOT + '/');

/** A modern page as `parsePage` sees legacy HTML (without the shell's title, nav and `lblUser`). */
export function legacyView(p: MessageBrowserPage) {
  const g = p.grid;
  return {
    heading: p.heading,
    labels: { lblMsg: p.note, lblPath: p.path },
    inputs: { txtDate: p.form.date.trim(), txtSafe: p.form.safe.trim() },
    selects: { ddlType: p.typeOptions.map(o => ({ value: o.value, label: o.label, selected: o.value === p.form.type })) },
    grids: g ? {
      gv: {
        header: [...g.header],
        rows: [
          ...g.rows.map(r => [{ text: r.fileName, href: `MessageBrowser.aspx?file=${r.fileName}` }, { text: r.msgType }, { text: r.date }, { text: r.size }]),
          ...(g.pager ? [{ pager: g.pager.map(i => ({ text: i.label, current: i.current })) }] : []),
        ],
      },
    } : {},
    raw: p.raw.trim(),
  };
}

/** A captured legacy page, normalised the same way (`lblUser` belongs to the shell, slice 006). */
export function normaliseLegacy(page: { labels: Record<string, string>; [k: string]: unknown }) {
  const { title: _t, nav: _n, ...rest } = page as Record<string, unknown> & { labels: Record<string, string> };
  const { lblUser: _u, ...labels } = page.labels;
  return { ...rest, labels: { ...labels, lblPath: legacyPath(labels.lblPath ?? '') } };
}

export const view = (st: MessageBrowserState) => legacyView(buildMessageBrowserPage(archiveFiles(), st));
