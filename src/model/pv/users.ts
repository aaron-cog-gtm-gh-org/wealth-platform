// PV.Data/UserData.cs and usp_GetUserByName, plus what the legacy request pipeline does to a posted value first:
// Login.aspx has no charset, so the browser posts windows-1252 bytes that ASP.NET decodes as UTF-8, and
// .NET 4.8 request validation turns markup-like values into the Error page.
// PWD_HASH is the legacy demo SHA-1: compare only, never log or render it.
import type { AppUserRow } from './seed';
import type { PvStore } from './store';

// windows-1252 0x80-0x9F (WHATWG index); 0x00-0x7F and 0xA0-0xFF map to themselves.
const C1 = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
function cp1252Byte(ch: string): number | null {
  const c = ch.codePointAt(0) ?? 0;
  if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) return c;
  const i = C1.indexOf(ch);
  return i >= 0 ? 0x80 + i : null;
}

/** True when the browser cannot post `v` as windows-1252 and sends `&#NNN;` instead. */
const hasUnencodable = (v: string) => [...v].some(ch => cp1252Byte(ch) === null);

/** .NET 4.8 CrossSiteScriptingValidation.IsDangerousString on the value as posted. */
export function isDangerousRequestValue(v: string): boolean {
  if (hasUnencodable(v)) return true;
  for (let i = 0; i < v.length - 1; i++) {
    const next = v[i + 1];
    if (v[i] === '<' && /[A-Za-z!/?]/.test(next)) return true;
    if (v[i] === '&' && next === '#') return true;
  }
  return false;
}

/** The string the legacy server sees for a typed value: windows-1252 bytes decoded as UTF-8. */
export function serverReceived(v: string): string {
  const bytes = Uint8Array.from([...v].map(ch => cp1252Byte(ch) ?? 0x3f));
  return new TextDecoder('utf-8').decode(bytes);
}

/** usp_GetUserByName: `WHERE USERNAME = UPPER(LTRIM(RTRIM(@Username)))`, `@Username VARCHAR(20)`, case-insensitive collation. */
export function GetUserByName(store: Pick<PvStore, 'appUsers'>, userName: string): AppUserRow | null {
  const varchar = [...serverReceived(userName)].map(ch => (cp1252Byte(ch) === null ? '?' : ch)).join('').slice(0, 20);
  const key = varchar.replace(/^ +| +$/g, '').toUpperCase();
  return store.appUsers().find(u => u.USERNAME.replace(/ +$/, '').toUpperCase() === key) ?? null;
}

/** UserData.HashPassword: SHA-1 of the UTF-8 bytes, upper-case hex. */
export async function HashPassword(pwd: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(pwd));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
