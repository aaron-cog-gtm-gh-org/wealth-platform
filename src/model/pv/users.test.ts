import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED } from './seed';
import { GetUserByName, HashPassword, isDangerousRequestValue, serverReceived } from './users';

const store = { appUsers: () => [...SEED.APP_USER] };
const id = (name: string) => GetUserByName(store, name)?.USER_ID ?? null;

test('GetUserByName upper-cases and trims spaces only, like usp_GetUserByName', () => {
  assert.equal(id('PVADMIN'), 1);
  assert.equal(id('pvadmin'), 1);
  assert.equal(id('  jsmith  '), 7);
  assert.equal(id('\tPVADMIN'), null);
  assert.equal(id('PVADMIN\u00a0'), null);
  assert.equal(id('PVADMI_'), null);
  assert.equal(id('PV%ADMIN'), null);
  assert.equal(id(''), null);
  assert.equal(id('RMCKAY'), 2);
});

test('GetUserByName cuts the value at VARCHAR(20) before trimming', () => {
  assert.equal(id(`PVADMIN${' '.repeat(13)}X`), 1);
  assert.equal(id(`PVADMIN${' '.repeat(12)}X`), null);
});

test('GetUserByName sees non-ASCII input the way the server decodes it', () => {
  assert.equal(id('PVADMIN\u00e9'), null);
  assert.equal(id('PVADMIN\u20ac'), null);
  const s = { appUsers: () => [{ ...SEED.APP_USER[0], USERNAME: 'CAF\u00c9' }] };
  assert.equal(GetUserByName(s, 'caf\u00c3\u00a9')?.USER_ID, 1);
  assert.equal(GetUserByName(s, 'caf\u00e9'), null);
});

test('serverReceived decodes windows-1252 bytes as UTF-8', () => {
  assert.equal(serverReceived('PVADMIN'), 'PVADMIN');
  assert.equal(serverReceived('a\u00e9'), 'a\ufffd');
  assert.equal(serverReceived('\u00c3\u00a9'), '\u00e9');
  assert.equal(serverReceived('\u20ac'), '\ufffd');
});

test('HashPassword is upper-case SHA-1 hex of the UTF-8 bytes', async () => {
  assert.equal(await HashPassword(''), 'DA39A3EE5E6B4B0D3255BFEF95601890AFD80709');
  assert.equal(await HashPassword('abc'), 'A9993E364706816ABA3E25717850C26C9CD0D89D');
  assert.equal(await HashPassword('\u00e9'), 'BF15BE717AC1B080B4F1C456692825891FF5073D');
});

test('isDangerousRequestValue follows .NET 4.8 request validation', () => {
  for (const v of ['<b', '<B', 'x<a', '<!x', '</x', '<?x', '&#65;', 'x&#', '\u0142', '\uff30', '\u{1F600}']) assert.equal(isDangerousRequestValue(v), true, v);
  for (const v of ['', 'PVADMIN', 'a<1', '< x', 'a<', '<', 'a&b', '&', 'a&b#', '\u00e9', '\u20ac', '\u00a0', '\t']) assert.equal(isDangerousRequestValue(v), false, v);
});
