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
// Il giorno si scrive senza anno solo nell'anno in corso: con l'orologio vero queste prove diventano rosse a capodanno.
const ORA = Date.parse('2026-12-21T12:00:00Z');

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

// Righe vere di versioni uscite: parlano di file scaricati, foto, pagine, schede e siti, ma non fanno queste cose.
const RIGHE_VERE = [
  'Se chiedi a Filo un parere su una sua pagina, come la home, ora vede la foto della pagina e non solo la descrizione. Vale con i modelli che accettano immagini.',
  'Un file ripartito con «Riprova» nei Download si mette di nuovo in pausa e riprende da solo dopo un calo di rete. Se l\'avevi scaricato da una scheda aperta da un altro paese, «Riprova» e «Ri-scarica» lo riprendono da quel paese anche dopo aver chiuso la scheda o Filo, invece che dalla tua connessione.',
  'Lo zoom che dai a un sito resta anche dopo aver chiuso Filo: lo imposti una volta e lo ritrovi a ogni avvio. In incognito non si salva, e se cancelli la cronologia di un sito se ne va anche il suo zoom.',
  'In una pagina aperta dal tuo computer i tasti «copia» copiano negli appunti e i video vanno a schermo intero, come nei siti.',
  'Anche un messaggio o un commento scritto negli editor dei siti, quelli col testo formattato, torna dopo una ricarica o una scheda riaperta, come testo semplice.',
  'Nella chat della home una foto già mostrata torna quando la chiedi al messaggio dopo («rimettimi la seconda»), e trascinata nel campo dove scrivi diventa un allegato che Filo vede.',
];
const NON_LE_FANNO = [
  'rinomina il file scaricato', 'converti il file scaricato in pdf', 'comprimi il file scaricato', 'cancella il file scaricato', 'manda il file scaricato per email',
  'scarica tutte le foto della pagina', 'aggiungi una foto alla pagina', 'cambia la foto della pagina', 'togli la foto dalla pagina', 'voglio la mia foto dietro la home',
  'manda la foto della pagina a luca', 'metti la foto nella chat', 'chiudi la scheda dopo dieci minuti', 'chiudi filo alle otto', 'cambia il paese della scheda in giappone',
  'cambia il testo della pagina', 'metti in pausa il video', 'blocca il sito dopo mezz\'ora', 'manda un messaggio a filo dal telefono', 'scarica il sito', 'copia la foto in un documento',
];

test('una riga che parla d\'altro non risponde, anche se le parole della richiesta ci sono sparse', () => {
  const a = N.inArrivo({ dati: { versione: '0.3.37', note: [{ versione: '0.3.37', righe: RIGHE_VERE.map((testo) => ({ testo, segnalazione: [] })) }], capacita: [] }, inUso: '0.3.36', capacita: [] });
  for (const q of NON_LE_FANNO) assert.equal(N.cerca(q, a), null, q);
});

test('la stessa richiesta in altre forme trova la riga che la fa', () => {
  const righe = [FOTO, 'Il calendario si esporta in un foglio di calcolo: chiedilo a Filo.', 'I file scaricati si rinominano dalla chat.'];
  const a = N.inArrivo({ dati: { versione: '0.3.31', note: [{ versione: '0.3.31', righe: righe.map((testo) => ({ testo, segnalazione: [] })) }], capacita: [] }, inUso: '0.3.30', capacita: [] });
  for (const [q, i] of [
    [CHIEDE, 0], ['cambia lo sfondo della home con una mia foto', 0], ['puoi mettere una mia foto come sfondo della home, per favore?', 0], ['mi piacerebbe avere una foto mia come sfondo della home', 0],
    ['vorrei esportare il calendario', 1], ['esportami il calendario in un foglio di calcolo', 1], ['rinomina il file scaricato', 2],
  ]) assert.equal(N.cerca(q, a)?.testo, righe[i], q);
});

test('una segnalazione dell\'utente risolta nella versione nuova si riconosce anche senza una riga col suo numero', () => {
  const chiesta = { id: 'm1', num: '#700', creataIl: '2026-11-22T10:00:00.000Z', titolo: 'Esportare il calendario', testo: 'Vorrei esportare il calendario in Excel.', stato: 'risolta', risposta: 'Adesso trovi il calendario\nfra le cose da salvare.', versione: '0.3.31' };
  const arrivo = (m) => N.inArrivo({ dati: dati(), inUso: '0.3.30', capacita: QUI, mie: [{ ...chiesta, ...m }] });
  const Q = 'esporta il calendario in excel';
  assert.deepEqual(N.cerca(Q, arrivo()), { versione: '0.3.31', testo: 'Adesso trovi il calendario fra le cose da salvare.', chiestaIl: chiesta.creataIl });
  assert.match(N.righePerChat(arrivo(), ORA),/\[0\.3\.31\] Adesso trovi il calendario fra .+ \(l'utente l'aveva chiesto il 22 novembre\)/);
  assert.equal(N.cerca(Q, arrivo({ risposta: '' })).testo, chiesta.titolo, 'senza la frase resta il titolo');
  for (const [perche, m] of [['già installata', { versione: '0.3.30' }], ['oltre quella uscita', { versione: '0.3.32' }], ['versione ignota', { versione: undefined }], ['ancora aperta', { stato: 'inviata' }], ['chiusa senza modifiche', { stato: 'chiusa' }]]) {
    assert.equal(N.cerca(Q, arrivo(m)), null, perche);
  }
  const conRiga = arrivo({ num: '#2649' }).righe.filter((r) => r.mia);
  assert.deepEqual(conRiga.map((r) => r.testo), [FOTO], 'la riga col suo numero basta, una volta sola');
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
  assert.match(N.righePerChat(a, ORA), /\[0\.3\.31\] Ora la home può avere .+ \(l'utente l'aveva chiesto il 22 novembre\)/);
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
