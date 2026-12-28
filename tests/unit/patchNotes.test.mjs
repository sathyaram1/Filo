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
  for (const fn of ['since', 'countBehind', 'latestVersion', 'cmpVersion', 'fotografia', 'recap', 'riquadro', 'apriDi']) {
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

test('chi ha la 0.2.228 vede al prossimo aggiornamento le righe scritte dopo la sua uscita (#860)', () => {
  const dopo = PN.NOTES.filter((n) => PN.cmpVersion(n.version, '0.2.228') > 0);
  assert.ok(dopo.length, 'nessun blocco dopo la 0.2.228: le righe dall\'11/09 in poi sono ancora sotto una versione uscita');
  for (const successiva of ['0.2.229', '0.3.0']) {
    const viste = righeDi(PN.recap('0.2.228', successiva, null));
    for (const attesa of [/anche per Linux/, /Un programma scaricato da un sito/, /Un invito adesso è un link/,
      /aprire un sito da un altro paese/]) {
      assert.ok(viste.some((r) => attesa.test(r)), `aggiornando da 0.2.228 a ${successiva} manca la riga ${attesa}`);
    }
    assert.ok(!viste.some((r) => righeDi(PN.NOTES.filter((n) => PN.cmpVersion(n.version, '0.2.228') <= 0)).includes(r)),
      `aggiornando da 0.2.228 a ${successiva} torna una riga che la 0.2.228 aveva già`);
  }
  assert.ok(!PN.NOTES.some((n) => n.version === '0.2.228'),
    'il blocco 0.2.228 non esisteva quando la 0.2.228 è uscita: una riga lì non la vede nessuno che aggiorna');
});

test('una riga non arriva a chi ha una versione che non la contiene', () => {
  const inArrivo = PN.NOTES.filter((n) => PN.cmpVersion(n.version, pkg.version) > 0);
  const recap = righeDi(PN.recap('0.2.225', pkg.version, null));
  for (const r of righeDi(inArrivo)) assert.ok(!recap.includes(r), `annunciata prima di uscire: ${r.slice(0, 80)}`);
});

test('il conteggio delle novità regge anche se le ultime versioni non hanno voci', () => {
  const oldest = PN.NOTES[PN.NOTES.length - 1].version;
  assert.equal(PN.countBehind(oldest), PN.NOTES.length - 1);
  assert.equal(PN.countBehind(PN.latestVersion()), 0);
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

test('since() include le note delle versioni attraversate (recap dopo update)', () => {
  const oldV = '0.0.1';
  const notes = PN.since(oldV, pkg.version);
  assert.ok(notes.length > 0, 'un aggiornamento da 0.0.1 dovrebbe avere note da mostrare');
  for (const n of notes) {
    assert.ok(PN.cmpVersion(n.version, oldV) > 0, `${n.version} non dovrebbe comparire (≤ oldSeen)`);
    assert.ok(PN.cmpVersion(n.version, pkg.version) <= 0, `${n.version} non dovrebbe comparire (> current)`);
  }
});

test('la correzione di sicurezza di 0.2.115 è visibile a chi aggiorna da 0.2.114 (feedback #308)', () => {
  const notes = PN.since('0.2.114', '0.2.116');
  assert.ok(notes.length > 0, 'aggiornando da 0.2.114 a 0.2.116 il recap non deve essere vuoto');
  const v115 = notes.find((n) => n.version === '0.2.115');
  assert.ok(v115, 'manca il blocco 0.2.115 (la correzione di sicurezza uscita in quella versione)');
  assert.ok(righe(v115).join(' ').toLowerCase().includes('sicurezza'),
    'il blocco 0.2.115 dovrebbe descrivere la correzione di sicurezza');
});

// Una versione si costruisce dal commit provato dalla suite: una riga fusa mentre la suite girava sta nel blocco di
// quella versione ma arriva con la seguente. Chi aveva quella versione la deve vedere allora, e solo lei.
test('le righe entrate nel blocco di una versione dopo che era uscita arrivano con la versione seguente', () => {
  const uscita = [
    { version: '0.2.229', date: '2026-09-30', features: ['prima novità'], fixes: ['prima correzione'] },
    { version: '0.2.225', date: '2026-09-10', features: ['vecchia'], fixes: [] },
  ];
  const foto = conNote(uscita, () => PN.fotografia('0.2.229'));
  assert.equal(foto.righe.length, 3, 'la fotografia tiene tutte le righe della versione, non solo il blocco in cima');
  assert.ok(!JSON.stringify(foto).includes('prima novità'), 'la fotografia salva impronte, non il testo');

  const dopo = [
    { version: '0.2.230', date: '2026-10-01', features: ['novità della 0.2.230'], fixes: [] },
    { version: '0.2.229', date: '2026-09-30', features: ['prima novità', 'fusa durante la suite'],
      fixes: ['prima correzione', 'correzione fusa durante la suite'] },
    { version: '0.2.225', date: '2026-09-10', features: ['vecchia'], fixes: [] },
  ];
  conNote(dopo, () => {
    const notes = PN.recap('0.2.229', '0.2.230', foto);
    assert.deepEqual(notes.flatMap((n) => n.features),
      ['novità della 0.2.230', 'fusa durante la suite']);
    assert.deepEqual(notes.flatMap((n) => n.fixes), ['correzione fusa durante la suite']);

    // Senza fotografia (chi arriva da una versione di prima) resta il conto per numero di versione.
    assert.deepEqual(righeDi(PN.recap('0.2.229', '0.2.230', null)), ['novità della 0.2.230']);
    // Una fotografia d'un'altra versione non vale: quella salvata insieme a lastSeen è l'unica attendibile.
    assert.deepEqual(righeDi(PN.recap('0.2.229', '0.2.230', { ...foto, versione: '0.2.228' })), ['novità della 0.2.230']);
    // Stessa versione: niente da mostrare.
    assert.deepEqual(PN.recap('0.2.230', '0.2.230', PN.fotografia('0.2.230')), []);
  });

  // Se le righe tardive sono state spostate nel blocco successivo, il blocco fotografato non c'è più: nessuna
  // riga vecchia deve tornare a galla.
  conNote([{ version: '0.2.230', features: ['fusa durante la suite'], fixes: [] }, uscita[1]], () => {
    assert.deepEqual(righeDi(PN.recap('0.2.229', '0.2.230', foto)), ['fusa durante la suite']);
  });
});

// Il cancello fonde un ramo com'era alla verifica: se intanto sono uscite una o due versioni, la sua riga finisce sotto
// una versione che non l'aveva, e nessun test su main se ne accorge. Chi aggiorna la deve vedere lo stesso.
test('una riga fusa dopo che la sua versione è uscita arriva a chi aggiorna, in qualunque blocco stia', () => {
  // Il ramo apre il blocco 0.2.230; la 0.2.230 esce senza blocco suo, e il ramo si fonde dopo.
  const foto230 = conNote([{ version: '0.2.229', features: ['uscita con la 0.2.229'], fixes: [] }],
    () => PN.fotografia('0.2.230'));
  conNote([
    { version: '0.2.232', features: ['in arrivo'], fixes: [] },
    { version: '0.2.231', features: ['scritta dopo'], fixes: [] },
    { version: '0.2.230', features: ['fusa dopo l\'uscita della 0.2.230'], fixes: [] },
    { version: '0.2.229', features: ['uscita con la 0.2.229'], fixes: [] },
  ], () => {
    assert.deepEqual(righeDi(PN.recap('0.2.230', '0.2.231', foto230)),
      ['scritta dopo', 'fusa dopo l\'uscita della 0.2.230']);
  });

  // Il ramo scrive nel blocco in cima 0.2.229 quando è ancora in arrivo; escono la 0.2.229 e la 0.2.230, poi si fonde.
  const alla230 = [{ version: '0.2.230', features: ['della 0.2.230'], fixes: [] },
    { version: '0.2.229', features: ['prima'], fixes: [] }];
  const foto = conNote(alla230, () => PN.fotografia('0.2.230'));
  conNote([
    { version: '0.2.231', features: ['della 0.2.231'], fixes: [] },
    alla230[0],
    { version: '0.2.229', features: ['prima'], fixes: ['fusa dopo due uscite'] },
  ], () => {
    assert.deepEqual(righeDi(PN.recap('0.2.230', '0.2.231', foto)), ['della 0.2.231', 'fusa dopo due uscite']);
    // Riavviare la stessa versione, o tornare indietro, non è un aggiornamento.
    assert.deepEqual(PN.recap('0.2.230', '0.2.230', foto), []);
    assert.deepEqual(PN.recap('0.2.230', '0.2.229', foto), []);
  });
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

test('sei righe di chi ha lavorato: il riquadro ne mostra al massimo cinque, e con la scelta del redattore mostra quella', () => {
  const righe6 = ['uno', 'due', 'tre', 'quattro'];
  conNote([{ version: '0.3.39', date: '2026-12-24', features: righe6, fixes: ['cinque', 'sei'] }], () => {
    assert.deepEqual(testiDi(PN.riquadro('0.3.38', '0.3.39')), ['uno', 'due', 'tre', 'quattro', 'cinque']);
  });
  conNote([{ version: '0.3.39', date: '2026-12-24', features: righe6, fixes: ['cinque', 'sei'], punti: [{ testo: 'Il punto.', segnalazione: 12, apri: 'filo://board/board.html' }] }], () => {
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

test('più versioni saltate: il primo punto di ogni giorno passa prima dei secondi, sempre entro cinque', () => {
  conNote([
    { version: '0.3.41', date: '2026-12-26', features: ['x'], fixes: [], punti: ['a1', 'a2', 'a3'] },
    { version: '0.3.40', date: '2026-12-25', features: ['x'], fixes: [], punti: [] },
    { version: '0.3.39', date: '2026-12-24', features: ['b1'], fixes: ['b2'] },
    { version: '0.3.38', date: '2026-12-23', features: ['già vista'], fixes: [] },
  ], () => {
    assert.deepEqual(testiDi(PN.riquadro('0.3.38', '0.3.41')), ['a1', 'b1', 'a2', 'b2', 'a3']);
  });
});

test('la minor racconta il mese: la scelta scritta, o il primo punto di ogni giorno fino alla minor prima', () => {
  const giorni = [
    { version: '0.3.60', date: '2026-12-31', features: ['x'], fixes: [], punti: ['ultimo giorno', 'dettaglio'] },
    { version: '0.3.59', date: '2026-12-30', features: ['x'], fixes: [], punti: ['penultimo'] },
    { version: '0.3.0', date: '2026-12-01', features: ['x'], fixes: [], punti: ['novembre'] },
    { version: '0.2.9', date: '2026-11-30', features: ['x'], fixes: [], punti: ['vecchio'] },
  ];
  conNote([{ version: '0.4.0', date: '2027-01-01', features: [], fixes: [], punti: ['Il mese in un punto.'] }, ...giorni], () => {
    assert.deepEqual(PN.riquadro('0.3.60', '0.4.0'), { punti: [{ testo: 'Il mese in un punto.', segnalazioni: [] }], mese: 'dicembre' });
  });
  conNote([{ version: '0.4.0', date: '2027-01-01', features: [], fixes: [] }, ...giorni], () => {
    const r = PN.riquadro('0.3.60', '0.4.0');
    assert.deepEqual([testiDi(r), r.mese], [['ultimo giorno', 'penultimo', 'novembre'], 'dicembre']);
  });
});

test('apriDi: dove si prova ciò che ha chiuso una segnalazione, anche di un pacchetto o con la parte dopo il punto', () => {
  conNote([{ version: '0.3.39', features: [{ testo: 'a', segnalazione: [12, 15], apri: 'filo://board/board.html' }, { testo: 'b', segnalazione: 16 }], fixes: [] }], () => {
    assert.equal(PN.apriDi(15), 'filo://board/board.html');
    assert.equal(PN.apriDi('#12.1'), 'filo://board/board.html');
    for (const senza of [16, 99, null, '']) assert.equal(PN.apriDi(senza), '', String(senza));
  });
});
