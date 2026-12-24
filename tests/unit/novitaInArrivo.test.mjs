// #3487 — cosa porta la versione uscita e non installata: l'allegato della release, il confronto con questa copia, quando
// una richiesta ci rientra, e quanto la chat aspetta. Electron e l'updater sono finti, la rete è un server locale.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants', 'patchNotes', 'capabilities', 'autoFeedback', 'novitaInArrivo']) require(join(ROOT, 'src', 'shared', `${f}.js`));
const N = globalThis.SN_NOVITA_IN_ARRIVO;

let inUso = '0.3.30';
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../updater') return { versioneInUso: () => inUso };
  if (request === '../ancoraRilascio') return { richiestaRete: (u, o) => fetch(u, o) };
  return caricaOriginale.call(this, request, parent, isMain);
};
const Main = require(join(ROOT, 'src', 'main', 'services', 'novitaInArrivo.js'));

const FOTO = 'Ora la home può avere una tua foto come sfondo: incollala in chat e chiedilo a Filo.';
const CHIEDE = 'metti questa foto come sfondo della home';
const NOTE = [
  { version: '0.3.31', points: ['Un punto.'], features: [{ testo: FOTO, segnalazione: 2649 }], fixes: ['Il menu non sparisce più.'] },
  { version: '0.3.30', features: ['Cose di prima.'], fixes: [] },
];
const CAPACITA = [
  { id: 'vecchia', title: 'Una voce', desc: 'Fa una cosa. Adesso ne fa un\'altra.' },
  { id: 'nuova', title: 'Stampa un\'etichetta adesiva', desc: 'Prepara etichette adesive da stampare.' },
  { id: 'segreta', title: 'Dietro un cancello', desc: 'Non si vede.', cancello: 'prova' },
];
const dati = () => N.leggi(JSON.parse(JSON.stringify(N.componi({ versione: '0.3.31', note: NOTE, capacita: CAPACITA }))), '0.3.31');
const QUI = [{ id: 'vecchia', title: 'Una voce', desc: 'Fa una cosa.' }];
const MIE = [{ num: '#2649', creataIl: '2026-11-22T10:00:00.000Z', titolo: 'Sfondo', testo: 'vorrei una mia immagine dietro le carte' }];

test('l\'allegato porta righe e manifesto senza le voci dietro un cancello; uno rotto o di un\'altra versione non vale', () => {
  const d = dati();
  assert.deepEqual(d.note[0].righe, [{ testo: FOTO, segnalazione: [2649] }, { testo: 'Il menu non sparisce più.', segnalazione: [] }]);
  assert.deepEqual(d.capacita.map((c) => c.id), ['vecchia', 'nuova']);
  assert.equal(N.leggi(JSON.parse(JSON.stringify(N.componi({ versione: '0.3.31', note: NOTE, capacita: [] }))), '0.3.32'), null);
  for (const x of [null, [], {}, { formato: 2, versione: '0.3.31', note: [], capacita: [] }, { formato: 1, versione: 'x', note: [], capacita: [] }, { formato: 1, versione: '0.3.31', note: 'no', capacita: [] }]) {
    assert.equal(N.leggi(x, '0.3.31'), null);
  }
});

test('in arrivo c\'è solo quello che questa copia non ha: righe più nuove, voci nuove, frasi nuove', () => {
  const a = N.inArrivo({ dati: dati(), inUso: '0.3.30', capacita: QUI, mie: [] });
  assert.deepEqual(a.righe.map((r) => r.versione), ['0.3.31', '0.3.31']);
  assert.deepEqual(a.voci.map((v) => [v.id, v.nuova]), [['vecchia', false], ['nuova', true]]);
  assert.equal(N.inArrivo({ dati: dati(), inUso: '0.3.31', capacita: QUI }), null, 'già aggiornata');
  assert.equal(N.inArrivo({ dati: dati(), inUso: '', capacita: QUI }), null, 'versione ignota');
});

test('la richiesta trova la sua riga, la voce nuova del manifesto, e la segnalazione che l\'utente aveva mandato', () => {
  const a = N.inArrivo({ dati: dati(), inUso: '0.3.30', capacita: QUI, mie: MIE });
  assert.deepEqual(N.cerca(CHIEDE, a), { versione: '0.3.31', testo: FOTO, chiestaIl: MIE[0].creataIl });
  assert.equal(N.cerca('mi stampi un\'etichetta adesiva?', a).testo, 'Stampa un\'etichetta adesiva');
  assert.equal(N.cerca('vorrei una mia immagine dietro le carte', a).testo, FOTO, 'con le parole della segnalazione');
  for (const altro of ['', '   ', 'ciao', 'home', 'apri la home', 'esporta il calendario in un foglio', 'togli lo sfondo del terminale', '<b>foto</b>', 'x'.repeat(5000)]) {
    assert.equal(N.cerca(altro, a), null, altro.slice(0, 40));
  }
});

test('la frase dice la versione, e il giorno in cui l\'utente l\'aveva chiesto', () => {
  const ora = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(N.frase({ versione: '0.3.31', testo: FOTO }, ora), `Arriva con l'aggiornamento: è nella 0.3.31. «${FOTO}»`);
  assert.match(N.frase({ versione: '0.3.31', testo: FOTO, chiestaIl: '2026-11-22T10:00:00Z' }, ora), /^Arriva con l'aggiornamento: l'avevi chiesto il 22 novembre, è nella 0\.3\.31\./);
  assert.match(N.frase({ versione: '0.3.31', testo: FOTO, chiestaIl: '2025-11-08T10:00:00Z' }, ora), /chiesto l'8 novembre 2025/);
  assert.ok(N.detta('Arriva con l’aggiornamento: potrai farlo.') && !N.detta('Ho aggiornato la pagina.'));
});

test('le righe per il modello segnano chi l\'aveva chiesto, stanno su una riga e contano quelle rimaste fuori', () => {
  const a = N.inArrivo({ dati: dati(), inUso: '0.3.30', capacita: QUI, mie: MIE });
  assert.match(N.righePerChat(a), /\[0\.3\.31\] Ora la home può avere .+ \(l'utente l'aveva chiesto il 22 novembre\)/);
  const tante = { versione: '0.4.0', voci: [], righe: Array.from({ length: 400 }, (_, i) => ({ versione: '0.4.0', testo: `Riga ${i} ${'lunga '.repeat(12)}` })) };
  const righe = N.righePerChat(tante);
  assert.ok(righe.length < N.MAX_CARATTERI + 200);
  assert.match(righe, /\(altre \d+ novità, non elencate qui\)$/);
});

test('l\'allegato vero di questo albero si compone e si rilegge', async () => {
  const { allegato } = await import('../../scripts/release-allegato-novita.mjs');
  const a = allegato('v9.9.9');
  assert.equal(a.versione, '9.9.9');
  assert.ok(a.capacita.length > 50 && a.note.length > 10);
  assert.throws(() => allegato('non-una-versione'));
});

test('la release lo allega alla bozza, dopo la costruzione e prima di guardare la bozza', () => {
  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const [costruisce, allega, guarda] = ['Build e upload su GitHub Releases (come bozza)', 'release-allegato-novita.mjs "$VERSIONE"', 'I file per Windows sono davvero nella bozza?'].map((s) => yml.indexOf(s));
  assert.ok(costruisce > 0 && costruisce < allega && allega < guarda);
  assert.equal(Main.indirizzo('0.3.31').endsWith(`/releases/download/v0.3.31/${N.NOME_ALLEGATO}`), true);
  assert.ok(yml.includes(`/${N.NOME_ALLEGATO}" --clobber`));
});

async function conServer(rispondi, prova) {
  const s = createServer(rispondi);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  Main.dimentica();
  try { await prova(`http://127.0.0.1:${s.address().port}/novita.json`); } finally {
    Main.dimentica();
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }
}
const corpo = JSON.stringify(N.componi({ versione: '0.3.31', note: NOTE, capacita: [] }));

test('letto l\'allegato, il «non si può» diventa «Arriva con l\'aggiornamento»; una segnalazione chiesta a parole passa', async () => {
  inUso = '0.3.30';
  await conServer((_q, r) => r.end(corpo), async (url) => {
    Main.scarica('0.3.31', { url });
    const r = await Main.perLaRisposta({ testo: 'Non posso ancora.', richiesta: CHIEDE, mancanza: true });
    assert.equal(r.versione, '0.3.31');
    assert.match(r.testo, /^Non posso ancora\.\n\nArriva con l'aggiornamento/);
    assert.equal(await Main.perLaRisposta({ testo: 'Fatto.', richiesta: CHIEDE }), null, 'una risposta riuscita non si tocca');
    assert.equal((await Main.perLaRisposta({ testo: 'Arriva con l\'aggiornamento.', richiesta: 'x' })).testo, 'Arriva con l\'aggiornamento.', 'detta dal modello: resta sua');
    assert.equal(await Main.risponde([CHIEDE], { richiesta: `segnala che ${CHIEDE}` }), null);
    const c = await Main.perIlContesto();
    assert.equal(c.inUso, '0.3.30');
    assert.equal(c.uscita, '0.3.31');
    const sezione = globalThis.SN_CONST.PROMPTS.filoChatVersione(c);
    const [, detta] = /La risposta comincia con «([^»]+)»/.exec(sezione) || [];
    assert.equal(detta, N.FRASE);
    assert.ok(N.detta(`${detta}: potrai farlo.`), 'la frase chiesta al modello è quella che mette il tasto');
    inUso = '0.3.31';
    assert.equal(await Main.perLaRisposta({ testo: 'Arriva con l\'aggiornamento.', richiesta: 'x' }), null, 'aggiornata: niente da offrire');
    inUso = '0.3.30';
  });
});

test('allegato che non arriva: la chat aspetta al più mezzo secondo, e il contesto non aspetta', async () => {
  assert.ok(Main.ATTESA_CHAT_MS <= 500);
  await conServer(() => {}, async (url) => {
    Main.scarica('0.3.31', { url });
    let da = Date.now();
    assert.equal(await Main.perLaRisposta({ testo: 'Non posso ancora.', richiesta: CHIEDE, mancanza: true }), null);
    assert.ok(Date.now() - da < 800, `${Date.now() - da} ms`);
    da = Date.now();
    assert.deepEqual(await Main.perIlContesto(), { inUso: '0.3.30', uscita: '', righe: '', frase: N.FRASE });
    assert.ok(Date.now() - da < 200);
  });
  await conServer((_q, r) => { r.statusCode = 404; r.end('no'); }, async (url) => {
    Main.scarica('0.3.31', { url });
    assert.equal(await Main.risponde([CHIEDE]), null);
  });
});
