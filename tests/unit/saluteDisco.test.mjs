// #4270 — la lettura lunga del disco su cartelle vere: si ferma e riprende senza contare due volte, due file sono copie
// solo se hanno lo stesso contenuto, e di ogni insieme uno resta sempre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { linkSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const D = require('../../src/main/services/salute/disco.js');
const MB = 1024 ** 2;
const pieno = (n, seme) => { const b = Buffer.alloc(n, seme); b.write(`inizio ${seme}`); return b; };

function casaFinta() {
  const casa = cartellaTemporanea('filo-disco-');
  const scrivi = (p, b) => { const x = join(casa, p); mkdirSync(join(x, '..'), { recursive: true }); writeFileSync(x, b); return x; };
  for (let i = 0; i < 3; i++) for (const d of ['Foto', 'Desktop/Foto backup']) scrivi(`${d}/2023/img${i}.jpg`, pieno(2 * MB, `a${i}`));
  // Stessa misura e stesso inizio, ma la fine è diversa: non sono copie.
  const quasi = pieno(3 * MB, 'q');
  scrivi('Documenti/uno.bin', quasi);
  quasi[quasi.length - 1] ^= 1;
  scrivi('Documenti/due.bin', quasi);
  linkSync(scrivi('Documenti/originale.bin', pieno(2 * MB, 'h')), join(casa, 'Documenti', 'collegato.bin'));
  for (const d of ['progetto', 'progetto2']) { scrivi(`${d}/.git/HEAD`, 'x'); scrivi(`${d}/dati.bin`, pieno(2 * MB, 'g')); }
  // Due giochi con lo stesso motore, due ambienti con la stessa libreria: servono tutti e due.
  for (const d of ['Giochi/Strada', 'Giochi/Corsa']) { scrivi(`${d}/gioco.exe`, d); scrivi(`${d}/dati/motore.pak`, pieno(2 * MB, 'm')); }
  for (const d of ['tesi', 'foto-ai']) { scrivi(`${d}/venv/pyvenv.cfg`, d); scrivi(`${d}/venv/lib/torch/pesi.bin`, pieno(2 * MB, 't')); }
  return { casa, L: { ...D.luoghi({ casa, env: {}, piattaforma: 'linux' }), escluse: [] } };
}

test('fermata di continuo riprende da dov\'era, e trova solo le copie vere', async () => {
  const { casa, L } = casaFinta();
  const intero = D.nuovoStato();
  assert.equal(await D.cammina(intero, { L, radici: [casa] }), true);
  let st = D.nuovoStato();
  let giri = 0;
  for (let finito = false; !finito; giri++) {
    // Ogni ripresa è un Filo riaperto: lo stato passa dal disco, e si fa una cartella per volta.
    st = JSON.parse(JSON.stringify(st));
    const stop = new AbortController();
    let letture = 0;
    const passo = { get aborted() { return stop.signal.aborted || letture++ > 3; } };
    finito = await D.cammina(st, { L, radici: [casa], segnale: passo });
    assert.ok(giri < 200);
  }
  assert.ok(giri > 3);
  assert.deepEqual([st.file, st.letti], [intero.file, intero.letti], 'niente contato due volte');
  const stop = new AbortController();
  stop.abort();
  assert.equal(await D.copie(st, { segnale: stop.signal }), false);
  assert.equal(st.insiemi.length, 0);
  assert.equal(await D.copie(st), true);
  const gruppi = D.gruppi(st.insiemi, { minimo: 1 });
  assert.equal(gruppi.length, 1, 'le tre foto sono una domanda sola; quasi uguali, collegati, progetti e pezzi di programmi non contano');
  assert.deepEqual([gruppi[0].insiemi.length, gruppi[0].peso], [3, 6 * MB]);
  assert.equal(gruppi[0].tieni, join(casa, 'Foto'), 'si tiene quella fuori dalla scrivania');
  for (const s of D.scelta(gruppi[0])) { assert.ok(s.resta.p.startsWith(join(casa, 'Foto'))); assert.equal(s.via.length, 1); }
  togliCartella(casa);
});

test('un file di password si riconosce dal nome, e una guida che ne parla no', () => {
  for (const [n, k] of [['banca password.txt', 'appunto'], ['Password Wi-Fi casa nuova di mamma e papà.txt', 'appunto'], ['password.pdf', 'appunto'], ['codici accesso.txt', 'appunto'], ['github-recovery-codes.txt', 'appunto'], ['chiave privata.txt', 'chiave'],
    ['bitwarden_export_20260101.csv', 'esportato'], ['1PasswordExport.csv', 'esportato'], ['lastpass_export.csv', 'esportato'], ['password.txt', 'appunto'], ['Le mie password.docx', 'appunto'], ['Chrome Passwords.csv', 'esportato'], ['id_rsa', 'chiave'], ['server.pem', 'chiave']]) assert.equal(D.segreto(n), k, n);
  for (const n of ['come cambiare la password.pdf', 'password policy aziendale.docx', 'reset password.txt', 'id_rsa.pub', 'passaporto.pdf', 'login.html', 'password.js']) assert.equal(D.segreto(n), '', n);
});

test('chi ha preso lo spazio: la cartella più precisa che lo spiega', () => {
  const GB = 1024 ** 3;
  const p = (...x) => join('/casa', ...x);
  const prima = { [p()]: { d: 50 * GB }, [p('.config')]: { d: 10 * GB }, [p('.config', 'chrome')]: { d: 2 * GB } };
  const dopo = { [p()]: { d: 60 * GB }, [p('.config')]: { d: 15 * GB }, [p('.config', 'chrome')]: { d: 7 * GB }, [p('.local')]: { d: 5 * GB } };
  assert.deepEqual(D.differenza(prima, dopo), [{ p: p('.config', 'chrome'), g: 5 * GB }, { p: p('.local'), g: 5 * GB }]);
  // Una parte sparsa non fa perdere il nome di chi si è preso il resto.
  dopo[p('.config')].d = 17 * GB;
  assert.deepEqual(D.differenza(prima, { [p('.config')]: dopo[p('.config')], [p('.config', 'chrome')]: dopo[p('.config', 'chrome')] }), [{ p: p('.config', 'chrome'), g: 5 * GB }, { p: p('.config'), g: 2 * GB }]);
});

test('di «Foto» e «Download/Foto» si dicono quelle due, e di partenza resta quella che si sincronizza', () => {
  const g = (...dirs) => D.gruppi([{ d: 1, h: 'x', f: dirs.map((d, i) => ({ p: join('/casa/mario', d, 'a.zip'), m: 100 - i, c: 1 })) }], { minimo: 1 })[0];
  const foto = g('Foto', 'Downloads/Foto');
  assert.deepEqual(Object.values(foto.nomi).sort(), [join('/casa/mario', 'Downloads', 'Foto'), join('/casa/mario', 'Foto')]);
  assert.equal(foto.nomi[foto.tieni], join('/casa/mario', 'Foto'));
  const nuvola = g('OneDrive/Salvate', 'Foto 2023');
  assert.equal(nuvola.nomi[nuvola.tieni], join('/casa/mario', 'OneDrive', 'Salvate'));
});
