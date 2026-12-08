// #892.3 — il testo della casella «Invio testo al comando…» va al comando in corso: quello che il comando non legge
// la shell non lo esegue quando il comando finisce, e senza un comando in corso non parte niente.
// Spawna /bin/sh e bash veri: ci sono su qualunque Linux e Mac. Su Windows la shell POSIX è WSL, fuori da qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { createSession } = require(join(ROOT, 'src', 'main', 'services', 'shell.js'));

const TETTO_MS = 15_000;
const TMP = cartellaTemporanea('filo-testo-non-letto-');
process.on('exit', () => { try { togliCartella(TMP); } catch (_) {} });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const SHELL = ['sh', 'bash'];
const salta = { skip: process.platform === 'win32' && 'su Windows la shell POSIX è WSL' };

function esegui(sessione, comando, mentreGira) {
  return new Promise((risolvi, rifiuta) => {
    let out = '';
    let err = '';
    const stop = setTimeout(() => rifiuta(new Error(`«${comando}» è rimasto in corso`)), TETTO_MS);
    const voce = sessione.exec(comando, {
      onData: ({ chunk, stream }) => { if (stream === 'stderr') err += chunk; else out += chunk; },
      onExit: (e) => { clearTimeout(stop); risolvi({ out, err, ...e }); },
      onError: ({ message }) => { clearTimeout(stop); rifiuta(new Error(message)); },
    });
    if (mentreGira) pausa(400).then(() => mentreGira(voce)).catch(rifiuta);
  });
}

async function conSessione(shell, fn) {
  const s = createSession({ shell, cwd: TMP });
  try { await fn(s); } finally { s.kill(); }
}

test('le righe che il comando non legge non le esegue la shell, e l\'esito dice quante sono; chi legge le riceve', salta, async () => {
  for (const shell of SHELL) {
    await conSessione(shell, async (s) => {
      const bersaglio = join(TMP, `${shell}-non-letto`);
      const r = await esegui(s, 'sleep 1.5', (voce) => {
        assert.equal(s.write(`touch '${bersaglio}'\n`, voce), true, `${shell}: col comando in corso il testo parte`);
        assert.equal(s.write(`touch '${bersaglio}-2'\n`, voce), true);
      });
      assert.equal(r.code, 0);
      assert.equal(r.avanzi, 2, `${shell}: le righe non lette si contano: ${JSON.stringify(r)}`);
      assert.doesNotMatch(r.out, /FILO_/, 'i marcatori della sessione non arrivano a chi guarda');
      const dopo = await esegui(s, 'echo dopo');
      assert.equal(dopo.out, 'dopo\n', `${shell}: la sessione resta viva e pulita: ${JSON.stringify(dopo)}`);
      assert.equal(dopo.avanzi, undefined);
      assert.equal(existsSync(bersaglio), false, `${shell}: la riga mandata al comando è diventata un comando della shell`);
      assert.equal(existsSync(`${bersaglio}-2`), false);

      const letto = await esegui(s, 'read x; echo "letto:$x"', (voce) => { s.write('ciao\n', voce); });
      assert.equal(letto.out, 'letto:ciao\n', `${shell}: un comando che chiede riceve ancora il testo`);
      assert.equal(letto.avanzi, undefined, 'quello che il comando ha letto non si conta come scartato');
    });
  }
});

test('un testo senza a capo mandato al comando non blocca la sessione e non parte', salta, async () => {
  for (const shell of SHELL) {
    await conSessione(shell, async (s) => {
      const bersaglio = join(TMP, `${shell}-senza-a-capo`);
      const r = await esegui(s, 'sleep 1', (voce) => { s.write(`touch '${bersaglio}'`, voce); });
      assert.equal(r.avanzi, 1, shell);
      assert.equal((await esegui(s, 'echo dopo')).out, 'dopo\n');
      assert.equal(existsSync(bersaglio), false, shell);
    });
  }
});

test('senza un comando in corso il testo della casella non arriva alla shell', salta, async () => {
  for (const shell of SHELL) {
    await conSessione(shell, async (s) => {
      const bersaglio = join(TMP, `${shell}-senza-comando`);
      const finito = await new Promise((risolvi) => { const v = s.exec('true', { onExit: () => risolvi(v) }); });
      assert.equal(s.write(`touch '${bersaglio}'\n`, finito), false, `${shell}: il rifiuto si dice a chi scrive`);
      assert.equal((await esegui(s, 'echo dopo')).out, 'dopo\n');
      assert.equal(existsSync(bersaglio), false, shell);
    });
  }
});

// #892.6 — il testo va al comando a cui appartiene la casella: scritto sotto un comando ancora in coda non arriva a
// quello che gira, e la casella sa quando il suo comando parte davvero.
test('il testo di un comando in coda non arriva a quello che gira; onStart dice quando parte; togli lo leva dalla coda', salta, async () => {
  for (const shell of SHELL) {
    await conSessione(shell, async (s) => {
      const partiti = [];
      const primo = esegui(s, 'sleep 1', null);
      let secondo = null;
      const esitoSecondo = new Promise((risolvi) => {
        secondo = s.exec('read x; echo "secondo:$x"', {
          onStart: () => partiti.push('secondo'),
          onData: ({ chunk }) => { risolvi.out = (risolvi.out || '') + chunk; },
          onExit: (e) => risolvi({ out: risolvi.out || '', ...e }),
        });
      });
      const terzo = s.exec('echo terzo', { onStart: () => partiti.push('terzo'), onExit: () => partiti.push('terzo:fine') });
      await pausa(300);
      assert.deepEqual(partiti, [], `${shell}: in coda nessuno è partito`);
      assert.equal(s.write('per il secondo\n', secondo), false, `${shell}: il testo del secondo non va al primo`);
      assert.equal(s.togli(terzo), true, `${shell}: il terzo esce dalla coda`);
      const r1 = await primo;
      assert.equal(r1.avanzi, undefined, `${shell}: sotto il primo niente di scartato: ${JSON.stringify(r1)}`);
      await pausa(300);
      assert.deepEqual(partiti, ['secondo'], shell);
      assert.equal(s.write('ciao\n', secondo), true, `${shell}: partito il secondo, il testo arriva a lui`);
      const r2 = await esitoSecondo;
      assert.equal(r2.out, 'secondo:ciao\n', shell);
      assert.equal(r2.avanzi, undefined, shell);
      await pausa(300);
      assert.deepEqual(partiti, ['secondo'], `${shell}: il terzo tolto dalla coda non parte`);
      assert.equal(s.togli(secondo), false, `${shell}: un comando già partito non si toglie dalla coda`);
    });
  }
});
