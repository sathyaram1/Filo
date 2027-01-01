// Sentinella del registro delle novità (src/shared/patchNotes.js): ogni riga arriva a chi installa la versione che la
// contiene, e mai a chi non ce l'ha. Il blocco in cima porta il numero della prossima versione; una riga sotto una
// versione già uscita non la vede chi aggiorna da quella versione (#860, #432, #308).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { prossimaVersione, CAMPO, aggiunteSottoUscite as aggiunte, chiaviDoppie, registroDa, testoChiaviDoppie } from '../../scripts/lib/novita-in-cima.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

require(join(ROOT, 'src', 'shared', 'patchNotes.js'));
const PN = globalThis.SN_PATCH_NOTES;

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

// Il blocco in cima: al massimo uno sopra la versione del manifesto, col numero che il server pubblicherà. [] se va bene.
function problemiInCima(manifesto, notes) {
  const p = prossimaVersione(manifesto);
  if (p.errore) return [p.errore];
  const sopra = notes.filter((n) => PN.cmpVersion(n.version, manifesto.version) > 0);
  if (!sopra.length) return [];
  if (sopra.length > 1) {
    return [`ci sono ${sopra.length} blocchi sopra la versione dell'app (${manifesto.version}): ne serve uno solo, ${p.versione}`];
  }
  if (sopra[0] !== notes[0]) return ['il blocco della prossima versione va in cima al registro'];
  if (sopra[0].version === p.versione) return [];
  return [`il blocco in cima è ${sopra[0].version}, ma la prossima versione dopo ${manifesto.version} è ${p.versione}`
    + (p.dichiarata ? ` (la dichiara «${CAMPO}» nel manifesto)`
      : `. Un salto di versione si dichiara nel manifesto, col campo «${CAMPO}»`)];
}

// #2270: `segnalazione` è un numero o l'elenco dei numeri (la riga di un pacchetto collega ogni assorbito nato da un
// utente). La forma la decide una regola sola, che registro, pubblicazione e redattore chiamano.
test('segnalazione: un numero, o un elenco di numeri diversi entro il tetto; la riga li porta tutti, puliti', () => {
  assert.equal(PN.segnalazioneValida(1956), true);
  assert.equal(PN.segnalazioneValida([1956, 1960]), true);
  for (const storta of [[], [1956, 1956], [0], ['12'], Array.from({ length: PN.SEGNALAZIONI_MAX + 1 }, (_, i) => i + 1), '12', 0, null]) {
    assert.equal(PN.segnalazioneValida(storta), false, JSON.stringify(storta));
  }
  assert.deepEqual(PN.riga({ testo: 'Il menu si apre.', segnalazione: [1956, '#1960', 1956] }), { testo: 'Il menu si apre.', segnalazioni: [1956, 1960] });
  assert.deepEqual(PN.riga({ testo: 'Uno.', segnalazione: 12 }).segnalazioni, [12]);
  assert.deepEqual(PN.riga('Solo testo.').segnalazioni, []);
  for (const n of PN.NOTES) {
    for (const r of [...(n.features || []), ...(n.fixes || [])].filter((x) => x && typeof x === 'object')) {
      assert.ok(PN.segnalazioneValida(r.segnalazione), `${n.version}: «${String(r.testo).slice(0, 60)}» ha una segnalazione storta`);
    }
  }
});

// Una riga può essere { testo, segnalazione }: le guardie confrontano il testo.
const righe = (n) => [...(n.features || []), ...(n.fixes || [])].map(PN.testo);
const righeDi = (notes) => notes.flatMap(righe);

// Il registro com'era a un commit: serve la storia del repo, che in un clone parziale può mancare.
function registroA(ref) {
  const src = execFileSync('git', ['show', `${ref}:src/shared/patchNotes.js`],
    { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  return registroDa(src);
}

// Il confronto delle righe vive con lo strumento che le riporta in cima: qui conta solo blocco e testo.
const aggiunteSottoUscite = (prima, dopo, uscita) => aggiunte(prima, dopo, uscita).map(({ version, riga }) => ({ version, riga }));

function conNote(notes, fn) {
  const salvate = PN.NOTES.splice(0, PN.NOTES.length, ...notes);
  try { return fn(); } finally { PN.NOTES.splice(0, PN.NOTES.length, ...salvate); }
}

test('si registra su globalThis con la sua API', () => {
  assert.ok(PN, 'SN_PATCH_NOTES assente');
  for (const fn of ['latestVersion', 'cmpVersion', 'impronta', 'riquadro', 'apriDi']) {
    assert.equal(typeof PN[fn], 'function', `manca ${fn}()`);
  }
  assert.ok(Array.isArray(PN.NOTES) && PN.NOTES.length > 0);
});

// #2966.1: chi aggiorna Filo non sa cos'è Electron, e un suo difetto lo vedeva solo chi avvia Filo dai sorgenti.
test('nessuna riga di novità nomina Electron', () => {
  const conElectron = righeDi(PN.NOTES).filter((t) => /electron/i.test(t));
  assert.deepEqual(conElectron, []);
});

test('sopra package.json c\'è al massimo il blocco della prossima versione, in cima', () => {
  // Un numero diverso da quello che il server pubblicherà fa aspettare le righe oltre la versione che le porta.
  assert.deepEqual(problemiInCima(pkg, PN.NOTES), []);
});

test('un blocco che salta di versione vale solo se il manifesto lo dichiara, e il campo dichiarato va rispettato', () => {
  const blocco = (version) => ({ version, features: ['riga'], fixes: [] });
  const uscita = blocco('0.2.247');
  const ok = (m, notes) => assert.deepEqual(problemiInCima(m, notes), [], JSON.stringify(m));
  const rosso = (m, notes, motivo) => {
    const p = problemiInCima(m, notes);
    assert.equal(p.length, 1, `doveva essere rosso: ${JSON.stringify(m)}`);
    assert.match(p[0], motivo);
  };
  const senza = { version: '0.2.247' };
  const con = { version: '0.2.247', [CAMPO]: '0.3.0' };

  ok(senza, [blocco('0.2.248'), uscita]);
  rosso(senza, [blocco('0.3.0'), uscita], /prossima versione dopo 0\.2\.247 è 0\.2\.248.*prossimaVersione/);
  ok(con, [blocco('0.3.0'), uscita]);
  ok(con, [uscita]);
  rosso(con, [blocco('0.2.248'), uscita], /in cima è 0\.2\.248.*è 0\.3\.0/);
  rosso(con, [blocco('0.3.0'), blocco('0.2.248'), uscita], /2 blocchi.*0\.3\.0/);

  // Solo a primo livello, come `version`: un omonimo annidato non dichiara niente.
  const annidato = { version: '0.2.247', build: { [CAMPO]: '0.3.0' } };
  ok(annidato, [blocco('0.2.248'), uscita]);
  rosso(annidato, [blocco('0.3.0'), uscita], /è 0\.2\.248/);

  // Un campo che il server rifiuterebbe è rosso anche senza blocchi sopra: dice perché e non ripiega su patch+1.
  for (const v of ['0.3', '0.3.0.1', 'v0.3.0', '0.3.0-alpha', ' 0.3.0', '', null, 3, ['0.3.0'], { a: 1 }]) {
    rosso({ ...senza, [CAMPO]: v }, [uscita], /prossimaVersione.*a\.b\.c/);
    rosso({ ...senza, [CAMPO]: v }, [blocco('0.2.248'), uscita], /prossimaVersione.*a\.b\.c/);
  }
  // Il confronto è fra numeri: 0.2.30 viene prima di 0.2.247, anche se come testo verrebbe dopo.
  for (const v of ['0.2.247', '0.2.30', '0.2.9', '0.1.999']) {
    rosso({ ...senza, [CAMPO]: v }, [uscita], new RegExp(`prossimaVersione.*${v.replace(/\./g, '\\.')}, non più alta della versione 0\\.2\\.247`));
  }
  ok({ version: '0.2.99', [CAMPO]: '0.2.100' }, [blocco('0.2.100'), blocco('0.2.99')]);
  ok({ version: '0.9.9', [CAMPO]: '1.0.0' }, [blocco('1.0.0'), blocco('0.9.9')]);
});

test('nessuna riga nuova sotto una versione già uscita (#432)', (t) => {
  // Il confronto è con il punto in cui questo ramo si è staccato da main: sono le righe scritte qui a contare.
  let base = null;
  for (const ref of ['origin/main', 'main']) {
    try {
      base = execFileSync('git', ['merge-base', 'HEAD', ref],
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (base) break;
    } catch (_) { base = null; }
  }
  let prima = null;
  if (base) { try { prima = registroA(base); } catch (_) { prima = null; } }
  if (!prima) {
    t.skip('storia del repo assente (né origin/main né main raggiungibili): non so quali righe ha aggiunto questo ramo');
    return;
  }
  const sbagliate = aggiunteSottoUscite(prima, PN.NOTES, pkg.version);
  assert.deepEqual(sbagliate, [],
    `righe aggiunte sotto versioni già uscite (l'app è alla ${pkg.version}): chi ha già quella versione non le vedrà mai. `
    + `Spostale nel blocco ${prossimaVersione(pkg).versione || 'della prossima versione'} in cima al registro `
    + '(lo fa `node scripts/novita-in-cima.mjs --commit`):\n'
    + sbagliate.map((s) => `  ${s.version}: ${s.riga.slice(0, 100)}`).join('\n'));
});

test('la guardia riconosce una riga aggiunta sotto una versione uscita, e solo quella', () => {
  const prima = [
    { version: '0.2.229', features: ['in arrivo'], fixes: [] },
    { version: '0.2.228', features: ['uscita'], fixes: ['corretta'] },
  ];
  const conRiga = (v, riga) => prima.map((n) => (n.version === v ? { ...n, fixes: [...n.fixes, riga] } : n));

  assert.deepEqual(aggiunteSottoUscite(prima, conRiga('0.2.228', 'tardiva'), '0.2.228'),
    [{ version: '0.2.228', riga: 'tardiva' }]);
  assert.deepEqual(aggiunteSottoUscite(prima, conRiga('0.2.229', 'nuova'), '0.2.228'), []);
  // Dopo l'uscita della 0.2.229 lo stesso gesto nel suo blocco diventa l'errore.
  assert.deepEqual(aggiunteSottoUscite(prima, conRiga('0.2.229', 'tardiva'), '0.2.229'),
    [{ version: '0.2.229', riga: 'tardiva' }]);
  // Il gesto di prima del fix: un blocco nuovo col numero di package.json, già uscito.
  const bloccoUscito = [{ version: '0.2.228', features: ['tardiva'], fixes: [] }, ...prima.slice(0, 1)];
  assert.deepEqual(aggiunteSottoUscite([prima[0]], bloccoUscito, '0.2.228'), [{ version: '0.2.228', riga: 'tardiva' }]);
  // Riscrivere il testo o spostare una riga nel blocco della prossima versione non è aggiungere.
  const riscritta = prima.map((n) => (n.version === '0.2.228' ? { ...n, fixes: ['corretta meglio'] } : n));
  assert.deepEqual(aggiunteSottoUscite(prima, riscritta, '0.2.228'), []);
  const spostata = [{ version: '0.2.229', features: ['in arrivo', 'uscita'], fixes: [] },
    { version: '0.2.228', features: [], fixes: ['corretta'] }];
  assert.deepEqual(aggiunteSottoUscite(prima, spostata, '0.2.228'), []);
});

test('nessun blocco del changelog è vuoto (almeno una feature o un fix), tranne la minor che racconta il mese', () => {
  for (const n of PN.NOTES) {
    if (/^\d+\.\d+\.0$/.test(n.version)) continue;
    assert.ok(righe(n).length > 0, `il blocco ${n.version} non ha né features né fixes`);
  }
});

test('nessun blocco scrive due volte la stessa chiave: vincerebbe l\'ultima e le righe dell\'altra sparirebbero (#2320)', () => {
  const doppie = chiaviDoppie(readFileSync(join(ROOT, 'src', 'shared', 'patchNotes.js'), 'utf8'));
  assert.deepEqual(doppie, [], `${testoChiaviDoppie(doppie)}. Succede quando un rebase unisce due elenchi aperti nello stesso blocco da strade diverse.`);
});

test('le versioni sono ordinate dalla più recente alla più vecchia, senza duplicati', () => {
  for (let i = 1; i < PN.NOTES.length; i++) {
    const prev = PN.NOTES[i - 1].version;
    const cur = PN.NOTES[i].version;
    assert.ok(
      PN.cmpVersion(prev, cur) > 0,
      `ordine/duplicato errato: ${prev} non è strettamente più recente di ${cur}`);
  }
});

// ── I punti della home (#3487) ─────────────────────────────────────────────

const testiDi = (r) => r.punti.map((p) => p.testo);

test('registro: `punti` è un elenco di righe entro il tetto, e `apri` solo una pagina di Filo', () => {
  for (const n of PN.NOTES) {
    if (n.punti !== undefined) {
      assert.ok(Array.isArray(n.punti) && n.punti.length <= PN.PUNTI_MAX, `${n.version}: punti storti`);
      for (const p of n.punti) assert.ok(PN.testo(p).trim(), `${n.version}: un punto senza testo`);
    }
    for (const r of [...(n.features || []), ...(n.fixes || []), ...(n.punti || [])]) {
      if (r && typeof r === 'object' && r.apri !== undefined) assert.ok(PN.apriValido(r.apri), `${n.version}: «${r.apri}» non è una pagina di Filo`);
    }
  }
  for (const no of ['https://example.com', 'javascript:alert(1)', 'filo:', 'filo://board/" onclick', '', null, 3]) assert.equal(PN.apriValido(no), false, String(no));
  assert.equal(PN.apriValido('filo://options/options.html#sfondo'), true);
});

test('il riquadro mostra i punti del redattore, mai le righe di chi ha lavorato (#4295)', () => {
  const blocco = { version: '0.3.39', date: '2026-12-24', features: ['uno'], fixes: ['due'] };
  conNote([blocco], () => assert.deepEqual(PN.riquadro('0.3.38', '0.3.39'), { punti: [], mese: '' }));
  conNote([{ ...blocco, punti: [{ testo: 'Il punto.', segnalazione: 12, apri: 'filo://board/board.html', importanza: 4 }] }], () => {
    assert.deepEqual(PN.riquadro('0.3.38', '0.3.39'), { punti: [{ testo: 'Il punto.', segnalazioni: [12], apri: 'filo://board/board.html' }], mese: '' });
  });
});

test('giornata senza niente da usare, stessa versione o primo avvio: nessun riquadro', () => {
  conNote([{ version: '0.3.39', date: '2026-12-24', features: ['interna'], fixes: [], punti: [] }], () => {
    assert.deepEqual(PN.riquadro('0.3.38', '0.3.39'), { punti: [], mese: '' });
    assert.deepEqual(PN.riquadro('0.3.39', '0.3.39').punti, []);
    assert.deepEqual(PN.riquadro(null, '0.3.39').punti, []);
  });
});

test('più versioni saltate: i cinque punti più importanti fra tutte; a pari merito il primo di ogni giorno, poi il più recente', () => {
  const p = (testo, importanza) => ({ testo, importanza });
  conNote([
    { version: '0.3.42', date: '2026-12-27', punti: [p('a1', 3), p('a2', 3), p('doppio', 2)] },
    { version: '0.3.41', date: '2026-12-26', features: [], fixes: ['uscita immediata'] },
    { version: '0.3.40', date: '2026-12-25', features: ['x'], fixes: [], punti: ['senza importanza', p('doppio', 1)] },
    { version: '0.3.39', date: '2026-12-24', features: ['x'], fixes: [], punti: [p('b1', 2), p('il più importante', 5)] },
    { version: '0.3.38', date: '2026-12-23', features: ['x'], fixes: [], punti: [p('già visto', 5)] },
  ], () => {
    assert.deepEqual(testiDi(PN.riquadro('0.3.38', '0.3.42')), ['il più importante', 'a1', 'senza importanza', 'a2', 'b1']);
    // Chi si ferma sull'uscita immediata non vede niente, e i punti saltati li ritrova alla notte dopo.
    assert.deepEqual(PN.riquadro('0.3.38', '0.3.41').punti, []);
  });
});

test('il riassunto del mese prende il posto dei giorni che racconta, e quelli dopo si aggiungono', () => {
  const giorni = [
    { version: '0.4.0', date: '2027-01-01', features: ['x'], fixes: [] },
    { version: '0.3.60', date: '2026-12-31', features: ['x'], fixes: [], punti: [{ testo: 'ultimo giorno', importanza: 5 }] },
  ];
  const mese = { version: '0.4.1', date: '2027-01-02', features: [], fixes: ['x'], punti: ['Il mese in un punto.'], riassume: '0.4.0' };
  conNote([mese, ...giorni], () => {
    assert.deepEqual(PN.riquadro('0.3.59', '0.4.1'), { punti: [{ testo: 'Il mese in un punto.', segnalazioni: [] }], mese: 'dicembre' });
  });
  conNote([{ version: '0.4.2', date: '2027-01-03', punti: ['Il giorno dopo.'] }, mese, ...giorni], () => {
    const r = PN.riquadro('0.3.59', '0.4.2');
    assert.deepEqual([testiDi(r), r.mese], [['Il giorno dopo.', 'Il mese in un punto.'], ''], 'non è più solo il mese: il titolo è quello di sempre');
  });
});

test('apriDi: dove si prova ciò che ha chiuso una segnalazione, anche di un pacchetto o con la parte dopo il punto', () => {
  conNote([{ version: '0.3.39', features: [{ testo: 'a', segnalazione: [12, 15], apri: 'filo://board/board.html' }, { testo: 'b', segnalazione: 16 }], fixes: [] }], () => {
    assert.equal(PN.apriDi(15), 'filo://board/board.html');
    assert.equal(PN.apriDi('#12.1'), 'filo://board/board.html');
    for (const senza of [16, 99, null, '']) assert.equal(PN.apriDi(senza), '', String(senza));
  });
});
