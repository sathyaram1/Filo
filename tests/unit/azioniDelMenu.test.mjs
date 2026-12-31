// #2555 — il tasto destro è a icone e si costruisce da un elenco unico: ogni azione ha icona e nome, e in uno stesso menu
// due azioni non hanno la stessa icona né lo stesso tasto. Le voci scritte delle pagine di Filo si riconoscono dal verbo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['i18n', 'icons', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const ICONS = globalThis.SN_ICONS;

test('ogni azione dell\'elenco ha un\'icona che esiste, un nome breve e un tasto singolo', () => {
  for (const [id, a] of Object.entries(D.VERBI)) {
    assert.equal(typeof ICONS[a.icona], 'function', `${id}: senza icona («${a.icona}» non c'è)`);
    assert.ok(typeof a.nome === 'string' && a.nome.trim(), `${id}: senza nome`);
    assert.ok(a.nome.trim().split(/\s+/).length <= 3, `${id}: il nome «${a.nome}» supera tre parole`);
    assert.match(a.tasto, /^[a-z0-9]$/, `${id}: il tasto «${a.tasto}» non è un tasto singolo`);
  }
  for (const [id, a] of Object.entries(D.AZIONI)) {
    assert.ok(a.nome && typeof ICONS[a.icona] === 'function', `${id}: senza icona o senza nome`);
    for (const o of a.oggetti) assert.ok(Object.prototype.hasOwnProperty.call(D.OGGETTI, o), `${id}: l'oggetto «${o}» non ha la sua frase`);
  }
});

test('in uno stesso menu due azioni diverse non hanno la stessa icona né lo stesso tasto', () => {
  for (const [ctx, c] of Object.entries(D.CONTESTI)) {
    const azioni = [...c.fila, ...c.altro];
    assert.equal(new Set(azioni).size, azioni.length, `${ctx}: un'azione compare due volte`);
    const icone = new Map();
    const tasti = new Map();
    for (const a of azioni) {
      const { icona, tasto } = D.VERBI[a];
      assert.ok(!icone.has(icona), `${ctx}: «${a}» e «${icone.get(icona)}» hanno la stessa icona «${icona}»`);
      assert.ok(!tasti.has(tasto), `${ctx}: «${a}» e «${tasti.get(tasto)}» hanno lo stesso tasto «${tasto}»`);
      icone.set(icona, a);
      tasti.set(tasto, a);
    }
  }
});

// #2555.2 — le voci scritte delle pagine e dei menu del main stanno nello stesso menu in combinazioni che nessuna tabella
// elenca: un disegno vale un'azione sola in tutto l'elenco, e quello generico non è di nessuna.
test('ogni azione dell\'elenco ha un disegno suo, diverso da tutte le altre', () => {
  const di = new Map();
  for (const [id, a] of Object.entries(D.VERBI)) {
    assert.ok(!di.has(a.icona), `«${id}» e «${di.get(a.icona)}» hanno lo stesso disegno «${a.icona}»`);
    di.set(a.icona, id);
  }
});

test('la voce scritta tiene le sue parole nel nome, e il verbo dichiarato vince sull\'etichetta', () => {
  assert.deepEqual(D.voceScritta({ label: 'Pausa' }), { verbo: 'pause', nome: 'Pausa', oggetto: '', icona: 'pause', tasto: 'p' });
  const s = D.voceScritta({ label: 'Spegni: tema scuro' });
  assert.deepEqual([s.verbo, s.nome, s.oggetto], ['switchOff', 'Spegni', 'tema scuro']);
  assert.equal(D.voceScritta({ label: 'Annulla' }).verbo, 'undo');
  const c = D.voceScritta({ label: 'Annulla', verbo: 'cancel' });
  assert.deepEqual([c.verbo, c.nome, c.icona], ['cancel', 'Annulla', 'cancel']);
  assert.deepEqual([D.voceScritta({ label: 'Esporta…' }).nome, D.voceScritta({ label: 'Esporta…' }).oggetto], ['Esporta', '']);
  assert.equal(D.voceScritta({ label: 'Duplica', verbo: 'duplicate', oggetto: 'la scheda' }).oggetto, 'la scheda');
  assert.equal(D.voceScritta({ label: 'Copiature' }), null);
});

test('un tasto per icona: quello del verbo, poi una lettera libera del nome; nessuno a chi è spenta', () => {
  const v = D.tastiUnici([{ nome: 'Duplica', tasto: 'u' }, { nome: 'Blocca', tasto: 'u' }, { nome: 'Chiudi', tasto: 'c', disabled: true },
    { kind: 'overflow', tasto: 'z' }]);
  assert.deepEqual(v.map((x) => x.tasto), ['u', 'b', '', 'z']);
});

test('su un\'immagine dentro un collegamento: apri apre il collegamento, salva salva l\'immagine, copia copia l\'immagine', () => {
  const o = D.CONTESTI.immagine.oggetti;
  assert.deepEqual(o.openTab, ['link']);
  assert.equal(o.save[0], 'immagine');
  assert.deepEqual(o.copy, ['immagine'], 'i due fogli copiano solo la cosa stessa (#3069.5)');
  assert.deepEqual(o.share, ['link', 'indirizzoImmagine'], 'l\'indirizzo dell\'immagine è fra le varianti di Condividi');
  for (const ctx of ['testo', 'campo', 'scrivibile']) assert.equal(D.CONTESTI[ctx].oggetti.copy[0], 'selezione', ctx);
});

// #3069.5: prendere l'indirizzo di qualcosa è Condividi, i due fogli solo quando la cosa stessa va negli appunti.
test('filmato e collegamento: l\'aeroplanino nella fila, nessun Copia dell\'indirizzo', () => {
  const { media, link } = D.CONTESTI;
  assert.ok(media.fila.includes('share') && !media.fila.includes('copy') && !media.altro.includes('copy'));
  assert.equal(media.fila.indexOf('share'), media.fila.indexOf('openTab') + 1, 'al posto dei due fogli');
  assert.ok(link.fila.includes('share') && !link.fila.includes('copy') && !link.altro.includes('copy'));
  for (const s of ['Copia l\'indirizzo', 'Copia link', 'Copia il link', 'Copia URL']) {
    assert.equal(D.voceScritta({ label: s }).icona, 'share', `«${s}» prende un indirizzo: aeroplanino`);
    assert.equal(D.voceScritta({ label: s }).nome, s);
  }
  assert.equal(D.voceScritta({ label: 'Copia il messaggio' }).verbo, 'copy');
});

test('la disposizione salvata prima: l\'aeroplanino prende il posto dei due fogli, «Chiedi a Filo» quello di «Chiedi»', () => {
  const vecchia = D.migra({ bar: [], secondary: [] }).layout;
  vecchia['fila:media'] = ['media:playPause', 'media:copy', 'media:mute'];
  vecchia['altro:media'] = ['media:loop', 'media:share'];
  vecchia['fila:immagine'] = ['immagine:ask', 'immagine:save', 'immagine:help'];
  const { layout, scrivi } = D.migra(vecchia);
  assert.ok(scrivi);
  assert.deepEqual(layout['fila:media'].slice(0, 3), ['media:playPause', 'media:share', 'media:mute']);
  assert.ok(!layout['altro:media'].includes('media:share'));
  assert.deepEqual(layout['fila:immagine'].slice(0, 2), ['immagine:help', 'immagine:save']);
  assert.equal(layout['fila:immagine'].filter((id) => id === 'immagine:help').length, 1);
});

test('dietro il «+» per scelta dell\'owner: dimensione reale, controlli del filmato, red-team', () => {
  for (const [ctx, c] of Object.entries(D.CONTESTI)) {
    for (const a of ['zoom', 'redteam']) assert.ok(c.altro.includes(a) && !c.fila.includes(a), `${ctx}: ${a}`);
  }
  assert.ok(D.CONTESTI.media.altro.includes('controls'));
});

test('un\'etichetta scritta si riconosce dal verbo, e il resto è l\'oggetto', () => {
  assert.deepEqual(D.verboDellEtichetta('Copia il messaggio'), { verbo: 'copy', oggetto: 'il messaggio' });
  assert.deepEqual(D.verboDellEtichetta('Annulla · aggiunta del tema'), { verbo: 'undo', oggetto: 'aggiunta del tema' });
  assert.deepEqual(D.verboDellEtichetta('Togli la conversazione dal filo'), { verbo: 'remove', oggetto: 'la conversazione dal filo' });
  assert.equal(D.verboDellEtichetta('Mostra nella cartella').verbo, 'folder');
  assert.equal(D.verboDellEtichetta('Tieni aperto il pannello').verbo, 'lock');
  assert.equal(D.verboDellEtichetta('Copiature'), null);
  assert.equal(D.verboDellEtichetta(''), null);
});

test('le voci che le pagine di Filo scrivono per i loro menu si riconoscono, e diventano un\'icona vera', () => {
  // Le etichette dei menu propri e delle voci date al tasto destro (dashboard, Mazzi, Editor, Scaricamenti, Gestione,
  // pannello di destra, correttore): un verbo nuovo va nell'elenco, o la voce avrebbe l'icona generica.
  const SCRITTE = ['Rispondi a questo passo', 'Copia il messaggio', 'Cita a questo passo', 'Nascondi la conversazione',
    'Cancella la conversazione per sempre', 'Cancella dal filo per sempre', 'Annulla · tema scuro', 'Rifai · tema scuro', 'Salta l\'accoglienza', 'Riprendi dopo',
    'Rimetti nella casella', 'Ferma', 'Srotola', 'Riavvolgi', 'Annulla invio', '✓ Invia da solo', 'Lascia testo',
    'Riapri la pagina', 'Mostra le pagine', 'Chiudi lo scambio', 'Vai a questo punto del filo', 'Collega', 'Scollega',
    'Dimentica la rete', 'Togli la chiave', 'Torna alla partenza', 'Spiega cosa fa', 'Cambia la scorciatoia di «Cerca»',
    'Tienila', 'Non tenerla', 'Cancella per sempre', 'Mostra nella cartella', 'Metti nel messaggio', 'Rinomina',
    'Esegui', 'Avvia', 'Sposta', 'Aggiungi sito…', 'Rileggi dal server',
    'Tieni aperto il pannello', 'Sblocca il pannello', 'Regola il pannello…', 'Spiegami di più', 'Duplica', 'Esporta…',
    'Elimina…', 'Svuota la chat…', 'Rimuovi', 'Imposta come commander', 'Rimanda', 'Scarica', 'Non scaricare', 'Pausa',
    'Apri cartella', 'Rigenera titolo', 'Storico versioni', 'Cestino (2)', 'Regala crediti', 'Ricarica il conto…',
    'Sposta in…', 'Ignora', 'Aggiungi al dizionario', 'Apri la fonte', 'Invia feedback', 'Spegni Filo su questo sito'];
  const ignote = SCRITTE.filter((s) => !D.verboDellEtichetta(s));
  assert.deepEqual(ignote, [], 'voci senza un verbo dell\'elenco');
});

// Le voci che il codice scrive davvero per un menu (le forme con cui le danno), lette dai sorgenti: una voce nuova senza
// verbo prenderebbe l'icona generica, uguale a ogni altra (#2555 giro 1). Le carte della home (`etichetta`/`fai`) e i
// pulsanti degli avvisi (`actions`/`azioni`) finiscono nel tasto destro come le altre (#2555.2). Fuori: i valori di un
// elenco («Partita ${formato}»), e la riga di una carta della home che non è una voce («altri ${n} nell'Editor»).
const DATI = new Set(['(gruppo naturale)', 'per tipo', 'per tag', 'per costo di mana', 'per colore', 'Invitato da', 'Partita',
  'altri', 'altre']);
const S = String.raw`(['"\x60])((?:(?!\1).)+?)\1`;
const FORME = [
  new RegExp(String.raw`type:\s*'item'[^}\n]*?label:\s*${S}`, 'g'),
  new RegExp(String.raw`\b(?:acts|voci|items|azioni)\.push\(\[\s*${S}`, 'g'),
  new RegExp(String.raw`\bvoci\.push\(\{\s*testo:\s*${S}`, 'g'),
  new RegExp(String.raw`\{\s*label:\s*${S},\s*run:`, 'g'),
  /^\s*\[\s*(['"`])([^'"`\n]{2,60})\1,\s*[a-zA-Z_]+\s*\],?\s*$/gm,
  new RegExp(String.raw`\{\s*etichetta:\s*${S},(?:\s*\w+:\s*[^,{}]+,)*?\s*fai:`, 'g'),
  new RegExp(String.raw`\b(?:actions|azioni):\s*\[\s*\{\s*label:\s*${S}`, 'g'),
];
// `etichetta: cond ? 'Mostra X' : 'Nascondi X'` con la sua azione sulla stessa riga: tutte e due le voci.
const DUE = /\{\s*etichetta:\s*[^'"`{}\n]+\?\s*(['"`])((?:(?!\1).)+?)\1\s*:\s*(['"`])((?:(?!\3).)+?)\3,\s*fai:/g;
const DOVE = ['pages', 'renderer', 'main', 'shared', 'content'].map((d) => join(ROOT, 'src', d));
function sorgenti(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sorgenti(join(dir, e.name))
    : e.name.endsWith('.js') ? [join(dir, e.name)] : []));
}
function vociScritte() {
  const out = [];
  for (const f of DOVE.flatMap(sorgenti)) {
    const testo = readFileSync(f, 'utf8');
    const riga = (i) => testo.slice(testo.lastIndexOf('\n', i) + 1, (testo.indexOf('\n', i) + 1 || testo.length + 1) - 1);
    // Una parte variabile non esime (#2555.3): il verbo sta nella parte scritta davanti («Solo ${nome}»). Una voce che
    // comincia dalla parte variabile è un dato.
    const conta = (etichetta, i) => {
      const scritta = etichetta.split('${')[0].trim();
      if (/\p{L}/u.test(scritta) && !DATI.has(scritta)) out.push({ f: f.slice(ROOT.length + 1), etichetta: scritta, riga: riga(i) });
    };
    for (const re of FORME) for (const m of testo.matchAll(re)) conta(m[2], m.index + m[0].lastIndexOf(m[2]));
    for (const m of testo.matchAll(DUE)) { conta(m[2], m.index); conta(m[4], m.index); }
  }
  return out;
}
test('ogni voce che il codice scrive per un menu ha il suo verbo nell\'elenco', () => {
  const voci = vociScritte();
  assert.ok(voci.some((v) => v.etichetta === 'Preferenze sugli aggiornamenti'), 'le carte della home non si leggono più');
  assert.ok(voci.some((v) => v.etichetta === 'Apri cartella' && /shell\.js$/.test(v.f)), 'i pulsanti degli avvisi non si leggono più');
  const ignote = voci.filter((v) => !D.verboDellEtichetta(v.etichetta) && !verboAccanto(v.riga)).map((v) => `${v.f}: «${v.etichetta}»`);
  assert.deepEqual([...new Set(ignote)], [], 'voci di menu senza un verbo dell\'elenco: avrebbero l\'icona generica');
});

// Il verbo dichiarato sulla riga della voce: `verbo: 'cancel'`, o il terzo posto di una voce `[etichetta, fai, verbo]`.
function verboAccanto(riga) {
  const m = /verbo:\s*'(\w+)'/.exec(riga) || /,\s*'(\w+)'\s*\]/.exec(riga);
  return !!(m && D.VERBI[m[1]]);
}
test('un\'etichetta che nomina due azioni («Annulla») porta il suo verbo, scritto accanto', () => {
  const senza = vociScritte().filter((v) => D.AMBIGUE.includes(v.etichetta.toLowerCase()))
    .filter((v) => !verboAccanto(v.riga)).map((v) => `${v.f}: ${v.riga.trim()}`);
  assert.deepEqual(senza, [], 'voci ambigue senza verbo: prenderebbero l\'azione sbagliata');
});

test('una voce scritta prende il verbo che fa, non quello di una prima parola simile', () => {
  const ATTESI = {
    'Regala crediti a questa persona': 'gift', 'Ricarica il conto su OpenRouter': 'topUp', 'Imposta come commander': 'setAs',
    'Metti nel «+»': 'move', 'Metti nel messaggio': 'put',
    'Metti muto': 'mute', 'Togli il muto': 'mute', 'Metti fra i preferiti': 'keep', 'Metti come sfondo': 'setAs', 'Metti in fila': 'move', 'Riprendi': 'resume', 'Riprendi dopo': 'later',
    'Riprendi da dove si era fermato': 'resume', 'Riprova': 'retry', 'Ri-scarica': 'redownload', 'Dai un nome sensato': 'rename',
    'Non rispondere': 'remove', 'Non tenerlo più aperto': 'remove', 'Avvia adesso': 'run', 'Nuovo compito': 'add',
    'Archivia senza azioni': 'archive', 'Segna fidata…': 'trust', '🤝 Segna fidato': 'trust', 'Applica il consiglio: Sì': 'apply',
    '⏳ Aspetta un altro feedback…': 'wait', '⏳ Non aspettare più': 'stop', 'Discutiamone': 'discuss', '✓ Invia da solo': 'sendIt',
    'Guarda questa finestra': 'show', 'Restringi la finestra a questo periodo': 'narrow', 'Torna all’ultimo': 'back',
    // #2555.2: la pastiglia non è «Spegni Filo», la pausa non è «Ferma», riaprire non è aprire.
    'Spegni: tema scuro': 'switchOff', 'Accendi: terminale': 'switchOn', 'Spegni Filo su questo sito': 'filoOff', 'Pausa': 'pause',
    'Riapri': 'reopen', 'Riapri la pagina': 'openTab','Annulla il compito': 'cancel', 'Ritira': 'cancel',
    'Preferenze': 'settings', 'Preferenze sugli aggiornamenti': 'settings', 'Apri la voce in Preferenze': 'settings',
    'Installa': 'install', 'Riavvia e aggiorna': 'install', 'Decidi': 'decide', 'Cartella': 'folder',
    'Assegna una lettera': 'shortcut', 'Cambia lettera (AA)': 'shortcut', 'Chiudi tutti': 'closeAll', 'Riduci': 'narrow',
    // #2555.3: «Sblocca e chiudi» chiude (non blocca); le voci con una parte variabile hanno il loro verbo.
    'Sblocca e chiudi': 'close', 'Sblocca': 'lock', 'Solo owner': 'only', 'Sostituisci con "Rampa"': 'replace',
  };
  for (const [etichetta, verbo] of Object.entries(ATTESI)) assert.equal(D.verboDellEtichetta(etichetta)?.verbo, verbo, etichetta);
  assert.deepEqual(D.voceScritta({ label: 'Sblocca e chiudi' }), { verbo: 'close', nome: 'Sblocca e chiudi', oggetto: '', icona: 'close', tasto: 'c' });
});

test('un\'icona della barra nel tasto destro tiene il suo nome intero e prende il tasto del verbo che fa (#2555.3)', () => {
  const I18n = globalThis.SN_I18N;
  const di = (id) => D.voceDellIcona(id, I18n.t(D.ICONE[id].etichetta));
  assert.deepEqual(di('saveForLater'), { verbo: 'saveForLater', nome: 'Salva per dopo', oggetto: '', tasto: 'd' });
  assert.deepEqual(di('newTab'), { verbo: '', nome: 'Nuova scheda', oggetto: '', tasto: '' });
  assert.equal(di('closeTab').tasto, D.VERBI.close.tasto);
  for (const [id, d] of Object.entries(D.ICONE)) if (d.verbo) assert.ok(D.VERBI[d.verbo], `${id}: il verbo «${d.verbo}» non è nell'elenco`);
  // La barra laterale e il menu delle pagine la chiedono qui, senza farla indovinare all'etichetta.
  assert.match(readFileSync(join(ROOT, 'src', 'main', 'barraLaterale.js'), 'utf8'), /barra:esegui', \.\.\.globalThis\.SN_DISPOSIZIONE_ICONE\.voceDellIcona\(id,/);
  assert.match(readFileSync(join(ROOT, 'src', 'content', 'menuIcons.js'), 'utf8'), /Disp\.voceDellIcona\(id, r\.label\)/);
});

test('la forma del menu a icone vive in un posto: cella, righe pareggiate e riga del nome (#2555.3)', () => {
  assert.equal(D.cellaDelMenu(14), 32);
  assert.equal(D.cellaDelMenu(20), 34);
  assert.equal(D.cellaDelMenu(28), 42);
  assert.equal(D.colonneDelMenu(7, 6), 4);
  assert.equal(D.colonneDelMenu(12, 6), 6);
  assert.equal(D.colonneDelMenu(2, 6), 2);
  assert.equal(D.colonneDelMenu(5, 3), 3);
  assert.equal(D.rigaDelNome({ nome: 'Duplica', oggetto: 'la scheda', tasto: 'u' }), 'Duplica · la scheda · U');
  assert.equal(D.rigaDelNome({ nome: 'Nuova scheda', tasto: '' }), 'Nuova scheda');
  // I due menu che la disegnano (le pagine e la finestra) la chiedono qui e non ne tengono una copia.
  const finestra = readFileSync(join(ROOT, 'src', 'main', 'popup-menu.js'), 'utf8');
  const pagine = readFileSync(join(ROOT, 'src', 'content', 'menu.js'), 'utf8');
  const css = readFileSync(join(ROOT, 'src', 'styles', 'menu.css'), 'utf8');
  for (const [nome, testo] of [['popup-menu.js', finestra], ['menu.js', pagine]]) {
    for (const f of ['cellaDelMenu', 'colonneDelMenu', 'rigaDelNome']) assert.match(testo, new RegExp(`\\.${f}\\(`), `${nome}: non chiede ${f}`);
    assert.doesNotMatch(testo, /Math\.ceil\(\w+ \/ Math\.ceil\(/, `${nome}: pareggia le righe per conto suo`);
    assert.doesNotMatch(testo, /Math\.max\(32,|\+ 14\)/, `${nome}: calcola la cella per conto suo`);
    assert.doesNotMatch(testo, /join\(SEP_NOME\)|\]\.filter\(Boolean\)\.join\(' · '\)/, `${nome}: compone la riga del nome per conto suo`);
  }
  assert.doesNotMatch(css, /--sn-cella:\s*max\(/, 'menu.css: calcola la cella per conto suo');
  assert.doesNotMatch(finestra, /cella - \d/, 'popup-menu.js: stringe la cella rispetto alle pagine');
});

// #2555.4 — ogni menu che il main compone sopra una vista (avvisi, pillola dello schermo intero, proposta dell'email,
// barra laterale) è a icone. Fuori: chi passa le voci della barra (`ipc.js`, le decide la shell) e il menu di riserva,
// che dà le azioni del browser quando quello di Filo non parte.
test('i menu che il main compone sono a icone', () => {
  const FUORI = new Set(['popup-menu.js', 'ipc.js', 'menuDiRiserva.js']);
  const dir = join(ROOT, 'src', 'main');
  const chi = sorgenti(dir).filter((f) => /\bshowPopupMenu\(/.test(readFileSync(f, 'utf8')))
    .filter((f) => !FUORI.has(f.slice(dir.length + 1).replace(/\\/g, '/')));
  assert.ok(chi.length >= 5, `chiamanti trovati: ${chi.length}`);
  const testo = chi.filter((f) => !/\{\s*type:\s*'griglia'/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(ROOT.length + 1));
  assert.deepEqual(testo, [], 'menu ancora a voci scritte');
});

test('le voci dei menu del main a icone prendono il verbo dichiarato, coi disegni dell\'elenco', () => {
  assert.deepEqual(D.voceScritta({ label: 'Inserisci l\'email', verbo: 'insertEmail' }),
    { verbo: 'insertEmail', nome: 'Inserisci l\'email', oggetto: '', icona: 'mailOpen', tasto: 'i' });
  assert.equal(D.voceScritta({ label: 'Non aprire', verbo: 'back' }).nome, 'Non aprire');
});
