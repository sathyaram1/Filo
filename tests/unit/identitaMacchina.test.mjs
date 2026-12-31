// L'impronta della macchina sui tre sistemi (#1400): nessuno di noi ha un Mac o un Linux desktop, quindi ogni ramo si
// prova qui con quello che il suo sistema risponde davvero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { calcola, impronta, PIATTAFORME } = require('../../src/main/services/identitaMacchina.js');

const ID = '4C4C4544-0042-3510-8052-B4C04F4D3532';
const SISTEMI = {
  win32: {
    env: { SystemRoot: 'C:\\Windows' },
    comando: async (file, args) => {
      assert.equal(file, 'C:\\Windows\\System32\\reg.exe');
      assert.ok(args.includes('/reg:64'), 'la vista a 64 bit, o un Filo a 32 bit leggerebbe un altro valore');
      return `\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n    MachineGuid    REG_SZ    ${ID}\r\n\r\n`;
    },
  },
  darwin: {
    comando: async (file) => {
      assert.equal(file, '/usr/sbin/ioreg');
      return `+-o Mac  <class IOPlatformExpertDevice>\n    {\n      "IOPlatformSerialNumber" = "C02XL0"\n      "IOPlatformUUID" = "${ID}"\n    }\n`;
    },
  },
  linux: { file: (f) => (f === '/etc/machine-id' ? `${ID}\n` : '') },
};
const niente = { comando: async () => '', file: () => '', env: {}, utente: 'anna' };

test('i tre sistemi hanno ognuno il suo ramo', () => {
  assert.deepEqual([...PIATTAFORME].sort(), ['darwin', 'linux', 'win32']);
});

test('su ogni sistema un\'impronta stabile, che cambia con l\'utente e non contiene i valori da cui nasce', async () => {
  for (const [piattaforma, dip] of Object.entries(SISTEMI)) {
    const con = (altro) => calcola({ ...niente, ...dip, piattaforma, ...altro });
    const h = await con();
    assert.match(h, /^[0-9a-f]{64}$/, piattaforma);
    assert.equal(await con(), h, `${piattaforma}: la stessa macchina e lo stesso utente danno la stessa impronta`);
    assert.notEqual(await con({ utente: 'bruno' }), h, piattaforma);
    assert.ok(!h.includes(ID.toLowerCase()), piattaforma);
  }
});

test('su ogni sistema, senza identificativo l\'impronta manca: non è inventata', async () => {
  const nega = { comando: async () => { throw new Error('negato'); }, file: () => { throw new Error('negato'); } };
  for (const piattaforma of Object.keys(SISTEMI)) {
    assert.equal(await calcola({ ...niente, piattaforma }), '', piattaforma);
    assert.equal(await calcola({ ...niente, piattaforma, ...nega }), '', piattaforma);
  }
});

test('linux senza /etc/machine-id: vale quello di dbus', async () => {
  const h = await calcola({ ...niente, piattaforma: 'linux', file: (f) => (f === '/var/lib/dbus/machine-id' ? ID : '') });
  assert.equal(h, await calcola({ ...niente, ...SISTEMI.linux, piattaforma: 'linux' }));
});

test('su questa macchina si calcola una volta sola', async () => {
  const a = await impronta();
  if (a) assert.equal(impronta(), impronta());
  assert.match(a, /^([0-9a-f]{64})?$/);
});
