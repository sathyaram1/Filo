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

function esegui(sessione, comando, mentreGira) {
  return new Promise((risolvi, rifiuta) => {
    let out = '';
    let err = '';
    const stop = setTimeout(() => rifiuta(new Error(`«${comando}» è rimasto in corso`)), TETTO_MS);
    sessione.exec(comando, {
      onData: ({ chunk, stream }) => { if (stream === 'stderr') err += chunk; else out += chunk; },
      onExit: (e) => { clearTimeout(stop); risolvi({ out, err, ...e }); },
      onError: ({ message }) => { clearTimeout(stop); rifiuta(new Error(message)); },
    });
    if (mentreGira) pausa(400).then(mentreGira).catch(rifiuta);
  });
}

const salta = { skip: process.platform === 'win32' && 'su Windows la shell POSIX è WSL' };

for (const shell of ['sh', 'bash']) {
  test(`${shell}: una riga che il comando non legge non la esegue la shell, e l'esito dice che è stata scartata`, salta, async () => {
    const s = createSession({ shell, cwd: TMP });
    const bersaglio = join(TMP, `${shell}-non-letto`);
    try {
      const r = await esegui(s, 'sleep 1.5', () => {
        assert.equal(s.write(`touch '${bersaglio}'\n`), true, 'col comando in corso il testo parte');
        assert.equal(s.write(`touch '${bersaglio}-2'\n`), true);
      });
      assert.equal(r.code, 0);
      assert.equal(r.avanzi, 2, `le righe non lette si contano: ${JSON.stringify(r)}`);
      assert.doesNotMatch(r.out, /FILO_/, 'i marcatori della sessione non arrivano a chi guarda');
      const dopo = await esegui(s, 'echo dopo');
      assert.equal(dopo.out, 'dopo\n', `la sessione resta viva e pulita: ${JSON.stringify(dopo)}`);
      assert.equal(dopo.avanzi, undefined);
      assert.equal(existsSync(bersaglio), false, 'la riga mandata al comando è diventata un comando della shell');
      assert.equal(existsSync(`${bersaglio}-2`), false);
    } finally { s.kill(); }
  });

  test(`${shell}: il comando che legge riceve il testo, e niente si scarta`, salta, async () => {
    const s = createSession({ shell, cwd: TMP });
    try {
      const r = await esegui(s, 'read x; echo "letto:$x"', () => { s.write('ciao\n'); });
      assert.equal(r.out, 'letto:ciao\n');
      assert.equal(r.avanzi, undefined);
    } finally { s.kill(); }
  });

  test(`${shell}: un testo senza a capo non blocca la sessione e non parte`, salta, async () => {
    const s = createSession({ shell, cwd: TMP });
    const bersaglio = join(TMP, `${shell}-senza-a-capo`);
    try {
      const r = await esegui(s, 'sleep 1', () => { s.write(`touch '${bersaglio}'`); });
      assert.equal(r.avanzi, 1);
      assert.equal((await esegui(s, 'echo dopo')).out, 'dopo\n');
      assert.equal(existsSync(bersaglio), false);
    } finally { s.kill(); }
  });

  test(`${shell}: senza un comando in corso il testo non arriva alla shell`, salta, async () => {
    const s = createSession({ shell, cwd: TMP });
    const bersaglio = join(TMP, `${shell}-senza-comando`);
    try {
      await esegui(s, 'true');
      assert.equal(s.write(`touch '${bersaglio}'\n`), false, 'il rifiuto si dice a chi scrive');
      assert.equal((await esegui(s, 'echo dopo')).out, 'dopo\n');
      assert.equal(existsSync(bersaglio), false);
    } finally { s.kill(); }
  });
}
