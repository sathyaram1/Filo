// I content script di un sito partono dopo il primo disegno, una volta sola; un gesto dell'utente li fa partire subito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const appenaDisegnata = createRequire(import.meta.url)('../../src/preload/appena-disegnata.js');

function pagina(visibilityState = 'visible') {
  const ascolti = new Map();
  const timer = [];
  const quadri = [];
  return {
    finestra: {
      document: { visibilityState },
      addEventListener: (t, f) => ascolti.set(t, f),
      removeEventListener: (t) => ascolti.delete(t),
      requestAnimationFrame: (f) => quadri.push(f),
      setTimeout: (f, ms) => timer.push({ f, ms }),
    },
    ascolti,
    disegna: () => { for (const f of quadri.splice(0)) f(); },
    passa: (ms) => { for (const t of timer.filter((x) => x.ms <= ms)) { timer.splice(timer.indexOf(t), 1); t.f(); } },
  };
}
const giro = () => new Promise((r) => setImmediate(r));

test('dopo il disegno arriva il codice, poi partono, una volta sola', async () => {
  const p = pagina();
  const fatti = [];
  appenaDisegnata(p.finestra, { prepara: async () => { fatti.push('codice'); }, fai: () => fatti.push('partiti') });
  assert.deepEqual(fatti, []);
  p.disegna();
  p.passa(0);
  await giro();
  p.passa(1000);
  await giro();
  assert.deepEqual(fatti, ['codice', 'partiti']);
  assert.equal(p.ascolti.size, 0, 'i gesti non si ascoltano più');
});

test('un gesto non aspetta il disegno', async () => {
  const p = pagina();
  let volte = 0;
  appenaDisegnata(p.finestra, { fai: () => { volte += 1; } });
  p.ascolti.get('contextmenu')();
  assert.equal(volte, 1);
  p.disegna();
  p.passa(1000);
  await giro();
  assert.equal(volte, 1);
});

test('una pagina nascosta non disegna mai: partono lo stesso, anche se il codice non arriva', async () => {
  const p = pagina();
  let volte = 0;
  appenaDisegnata(p.finestra, { prepara: () => Promise.reject(new Error('no')), fai: () => { volte += 1; } });
  p.passa(250);
  await giro();
  assert.equal(volte, 1);
});

test('una pagina nascosta non ha un disegno da aspettare: partono subito, in un colpo solo', async () => {
  const p = pagina('hidden');
  const fatti = [];
  appenaDisegnata(p.finestra, { prepara: async () => { fatti.push('codice'); }, fai: () => fatti.push('partiti') });
  await giro();
  assert.deepEqual(fatti, ['codice', 'partiti']);
});
