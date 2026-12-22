// L'elenco chiesto in anticipo da una pagina (src/shared/primaRichiesta.js) vale una volta, e solo se intanto non è cambiato.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CODICE = readFileSync(join(RADICE, 'src/shared/primaRichiesta.js'), 'utf8');

function pagina(manda) {
  const mandati = [];
  const ascolti = [];
  const window = { SN_MSG: { MSG: { ELENCO: 'elenco', CAMBIATO: 'cambiato' } } };
  vm.runInNewContext(CODICE, {
    window,
    document: { currentScript: { dataset: { tipo: 'ELENCO', scade: 'CAMBIATO' } } },
    chrome: { runtime: { sendMessage: (m) => { mandati.push(m.type); return manda(); }, onMessage: { addListener: (f) => ascolti.push(f) } } },
  });
  return { prendi: window.SN_PRIMA_RICHIESTA, mandati, annuncia: (type) => ascolti.forEach((f) => f({ type })) };
}

test('parte da sola e si prende una volta', async () => {
  const p = pagina(async () => ({ items: [1] }));
  assert.deepEqual(p.mandati, ['elenco']);
  assert.deepEqual(await p.prendi(), { items: [1] });
  assert.equal(await p.prendi(), null);
});

test('un cambio arrivato prima o durante l’attesa la butta; un altro messaggio no', async () => {
  const p = pagina(async () => ({ items: [1] }));
  p.annuncia('altro');
  p.annuncia('cambiato');
  assert.equal(await p.prendi(), null);
  let dai;
  const q = pagina(() => new Promise((r) => { dai = r; }));
  const presa = q.prendi();
  q.annuncia('cambiato');
  dai({ items: [1] });
  assert.equal(await presa, null);
});

test('se fallisce, la pagina la rifà come sempre', async () => {
  assert.equal(await pagina(async () => { throw new Error('no'); }).prendi(), null);
});

test('le pagine la mettono dopo messages.js, coi nomi di messaggi che esistono', () => {
  const nomi = readFileSync(join(RADICE, 'src/shared/messages.js'), 'utf8');
  for (const f of ['downloads/downloads.html', 'history/history.html']) {
    const html = readFileSync(join(RADICE, 'src/pages', f), 'utf8');
    const m = html.match(/primaRichiesta\.js" data-tipo="(\w+)" data-scade="(\w+)"/);
    assert.ok(m && html.indexOf('shared/messages.js') < m.index, f);
    for (const n of [m[1], m[2]]) assert.match(nomi, new RegExp(`\\b${n}:`), n);
  }
});
