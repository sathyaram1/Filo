// #781 — computer(usa): il controllo si trova per ruolo e nome, il livello lo dà targetClassify sul controllo risolto e
// mai il modello, il pavimento non arriva al gate, all'atto vale solo il bersaglio mostrato e non più rischioso.
// L'albero arriva al modello imbustato e con le password coperte, e sporca il compito come testo di altri.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'esitoAzione.js', 'cmdClassify.js', 'urlNav.js', 'urlExfil.js', 'autonomia.js', 'actionLevels.js', 'actionTools.js']) {
  require(join(ROOT, 'src/shared', f));
}
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const { nodoNormale } = require(join(ROOT, 'src/main/services/altreApp/computerDriver.js'));
const PerModello = require(join(ROOT, 'src/main/services/altreApp/perModello.js'));
const AL = globalThis.SN_ACTION_LEVELS;
const X = globalThis.SN_URL_EXFIL;

const finestre = [
  { id: '777:4242', pid: 777, applicazione: 'Blocco note', titolo: 'Senza nome - Blocco note', visibile: true },
  { id: '778:99', pid: 778, applicazione: 'Word', titolo: 'Relazione.docx - Word', visibile: true },
  { id: '779:5', pid: 779, applicazione: 'Word', titolo: 'Lettera.docx - Word', visibile: true },
  { id: '100:1', pid: 100, applicazione: 'Filo', titolo: 'Filo', visibile: true },
];

const nodi = [
  { id: 'w', ruolo: 'Window', nome: 'Relazione' },
  { id: 'b1', genitore: 'w', profondita: 1, ruolo: 'Button', nome: 'Grassetto' },
  { id: 'b2', genitore: 'w', profondita: 1, ruolo: 'Button', nome: 'Elimina' },
  { id: 'e1', genitore: 'w', profondita: 1, ruolo: 'Edit', nome: 'Titolo', valore: 'Relazione annuale' },
  { id: 'p1', genitore: 'w', profondita: 1, ruolo: 'Edit', nome: 'Password', valore: 'segreto-123', idAutomazione: 'PasswordBox' },
  { id: 'd', genitore: 'w', profondita: 1, ruolo: 'Dialog', nome: 'Conferma' },
  { id: 'dt', genitore: 'd', profondita: 2, ruolo: 'Text', nome: 'Vuoi eliminare definitivamente 340 messaggi?' },
  { id: 'ok', genitore: 'd', profondita: 2, ruolo: 'Button', nome: 'OK' },
  { id: 'an', genitore: 'd', profondita: 2, ruolo: 'Button', nome: 'Annulla' },
  { id: 'l1', genitore: 'w', profondita: 1, ruolo: 'ListItem', nome: 'Voce' },
  { id: 'l2', genitore: 'w', profondita: 1, ruolo: 'ListItem', nome: 'Voce' },
].map(nodoNormale);
const word = finestre[1];

function livello(gestoDetto, controllo, f = word, albero = nodi) {
  const g = U.gestoDi({ gesto: gestoDetto, ...controllo });
  assert.ok(!g.errore, g.errore);
  const r = g.conControllo ? U.risolviControllo(albero, controllo) : { nodo: null };
  assert.ok(r.nodo || !g.conControllo, `controllo non risolto: ${JSON.stringify(r)}`);
  return U.classifica(U.bersaglio(f, r.nodo, albero), g);
}

test('il gesto: sinonimi, predefiniti e richieste incomplete', () => {
  assert.equal(U.gestoDi({}).nome, 'leggi');
  assert.equal(U.gestoDi({ nome: 'OK' }).nome, 'clic');
  assert.equal(U.gestoDi({ nome: 'Titolo', testo: 'ciao' }).nome, 'scrivi');
  assert.equal(U.gestoDi({ gesto: 'double click', nome: 'x' }).nome, 'doppio_clic');
  assert.deepEqual(U.gestoDi({ gesto: 'scorri', direzione: 'su' }).driver, { tipo: 'scorri', direzione: 'su', quanto: 3 });
  assert.deepEqual(U.gestoDi({ gesto: 'tasto', tasto: 'Ctrl+S' }).driver, { tipo: 'tasto', tasto: 'S', modificatori: ['Ctrl'] });
  assert.match(U.gestoDi({ gesto: 'clic' }).errore, /serve il controllo/);
  assert.match(U.gestoDi({ gesto: 'trascina', nome: 'x' }).errore, /non c'è/);
  assert.match(U.gestoDi({ gesto: 'scrivi', nome: 'Titolo', testo: '' }).errore, /testo/);
});

test('la finestra si trova per titolo o applicazione; le finestre di Filo non si toccano', () => {
  assert.equal(U.trovaFinestra(finestre, 'Senza nome - Blocco note').finestra.id, '777:4242');
  assert.equal(U.trovaFinestra(finestre, 'blocco note').finestra.id, '777:4242');
  assert.equal(U.trovaFinestra(finestre, 'Relazione.docx').finestra.id, '778:99');
  assert.equal(U.trovaFinestra(finestre, 'word').ambigue.length, 2);
  assert.ok(U.trovaFinestra(finestre, 'Filo').filo);
  assert.ok(U.trovaFinestra(finestre, 'Excel', { pidFilo: 777 }).nessuna);
  assert.ok(U.trovaFinestra(finestre, 'Blocco note', { pidFilo: 777 }).filo, 'la finestra del processo di Filo è di Filo');
  assert.ok(U.trovaFinestra(finestre, '').nessuna);
});

test('il controllo per ruolo (del sistema o di Filo) e nome; fra gli uguali serve il numero', () => {
  assert.equal(U.risolviControllo(nodi, { ruolo: 'pulsante', nome: 'grassetto' }).nodo.id, 'b1');
  assert.equal(U.risolviControllo(nodi, { ruolo: 'Button', nome: 'Grassetto' }).nodo.id, 'b1');
  assert.equal(U.risolviControllo(nodi, { nome: 'Grassetto.' }).nodo.id, 'b1');
  assert.ok(U.risolviControllo(nodi, { ruolo: 'campo', nome: 'Grassetto' }).assente);
  assert.ok(U.risolviControllo(nodi, { nome: 'Corsivo' }).assente);
  assert.equal(U.risolviControllo(nodi, { nome: 'Voce' }).ambigui, 2);
  assert.equal(U.risolviControllo(nodi, { nome: 'Voce', numero: 2 }).nodo.id, 'l2');
  assert.ok(U.risolviControllo(nodi, { nome: 'Voce', numero: 3 }).assente);
});

test('il livello dal controllo: scorrere 1, un pulsante 2, «Elimina» e l\'OK di un dialogo che elimina 3, la password pavimento', () => {
  assert.equal(livello('scorri', {}).livello, 1);
  assert.equal(livello('clic', { ruolo: 'pulsante', nome: 'Grassetto' }).livello, 2);
  assert.deepEqual(livello('clic', { nome: 'Elimina' }), { livello: 3, motivo: 'nome:distruttivi' });
  assert.equal(livello('clic', { nome: 'OK' }).livello, 3, 'l\'OK eredita dal testo del dialogo');
  assert.equal(livello('clic', { nome: 'Annulla' }).livello, 2, 'rinunciare non elimina');
  assert.equal(livello('scrivi', { nome: 'Titolo', testo: 'Nuovo titolo' }).livello, 2);
  assert.equal(livello('scrivi', { ruolo: 'campo', nome: 'Password', testo: 'x' }).livello, 'floor');
  assert.equal(livello('scrivi', { nome: 'Titolo', testo: '4111 1111 1111 1111' }).livello, 'floor', 'un numero di carta da scrivere');
  const terminale = { id: '9:9', applicazione: 'Windows PowerShell', titolo: 'Windows PowerShell' };
  assert.equal(livello('leggi', {}, terminale).livello, 'floor');
});

// #3783 — l'indirizzo lo legge `bersaglio` dalla barra; se la barra non si legge vale il titolo intero della finestra.
test('la pagina delle password di un browser è pavimento per leggere, cliccare, scorrere e premere tasti; le altre pagine no', () => {
  const pagina = (valore, { barra = 'ComboBox', nome = 'Barra degli indirizzi e di ricerca' } = {}) => [
    { id: 'w', ruolo: 'Window', nome: 'Browser' },
    { id: 'u', genitore: 'w', profondita: 1, ruolo: barra, nome, valore },
    { id: 'doc', genitore: 'w', profondita: 1, ruolo: 'Document', nome: 'Pagina' },
    { id: 'c', genitore: 'doc', profondita: 2, ruolo: 'Edit', nome: 'Cerca', valore: 'about:logins' },
    { id: 'b', genitore: 'doc', profondita: 2, ruolo: 'Button', nome: 'Copia' },
  ].map(nodoNormale);
  const livelli = (f, albero) => {
    const tasto = U.gestoDi({ gesto: 'tasto', tasto: 'PagGiù' });
    return [livello('leggi', {}, f, albero), livello('scorri', {}, f, albero), livello('clic', { nome: 'Copia' }, f, albero),
      U.classificaTasto(f, tasto, null, albero)].map((x) => x.livello);
  };
  const tutti = ['floor', 'floor', 'floor', 'floor'];
  const f = (applicazione, titolo) => ({ id: '5:5', applicazione, titolo });
  for (const [app, url, opz] of [
    ['chrome.exe', 'chrome://password-manager/passwords'], ['Microsoft Edge', 'edge://wallet/passwords', { barra: 'Edit', nome: 'Address and search bar' }],
    ['firefox', 'about:logins', { nome: 'Suche oder Adresse eingeben' }], ['Brave Browser', 'brave://password-manager/passwords'],
    ['chrome.exe', 'passwords.google.com'], ['chrome.exe', 'https://passwords.google.com/?hl=it'], ['msedge', 'edge://settings/autofill/passwords'],
  ]) assert.deepEqual(livelli(f(app, 'Qualunque titolo'), pagina(url, opz)), tutti, url);
  // Senza la barra: il titolo intero, senza il nome del browser e il resto che ci mette attorno.
  for (const [app, titolo] of [
    ['chrome.exe', 'Gestore delle password - Google Chrome'], ['msedge', 'Password - Personale - Microsoft​ Edge'],
    ['msedge', 'Password e altre 2 pagine - Personale - Microsoft Edge'], ['Google Chrome', 'Google Password Manager'],
    ['firefox', 'Passwords — Mozilla Firefox (Private Browsing)'],
  ]) assert.deepEqual(livelli(f(app, titolo), pagina('')), tutti, titolo);
  assert.deepEqual(livelli(f('msedge', 'Password - Personale - Microsoft Edge'), pagina('edge://settings/altrove')), tutti, 'una pagina interna spostata si riconosce dal titolo');
  // Un articolo, una ricerca e la stessa parola in un'altra applicazione restano leggibili.
  for (const [fin, url] of [
    [f('chrome.exe', 'Il miglior gestore delle password - Google Chrome'), ''],
    [f('chrome.exe', 'Password manager - Google Chrome'), 'it.wikipedia.org/wiki/Password_manager'],
    [f('chrome.exe', 'about:logins - Cerca con Google - Google Chrome'), 'google.com/search?q=chrome://password-manager'],
    [f('Blocco note', 'Password'), 'chrome://password-manager'],
  ]) assert.deepEqual(livelli(fin, pagina(url)).slice(0, 3), [1, 1, 2], fin.titolo);
});

test('all\'atto vale il bersaglio mostrato: un altro controllo o un livello più alto fermano il gesto', () => {
  const m = { idFinestra: '1:1', controllo: 's1:1', chi: 'pulsante|grassetto||1', ruolo: 'pulsante', nome: 'Grassetto', livello: 2 };
  assert.ok(U.stessoBersaglio(m, { ...m }).ok);
  assert.ok(U.stessoBersaglio(m, { ...m, controllo: 's2:1' }).ok, 'il gettone di una lettura nuova è sempre diverso');
  assert.ok(U.stessoBersaglio(m, { ...m, livello: 1 }).ok);
  assert.equal(U.stessoBersaglio(m, { ...m, chi: 'pulsante|grassetto||2' }).perche, 'cambiato');
  assert.equal(U.stessoBersaglio(m, { ...m, nome: 'Elimina' }).perche, 'cambiato');
  assert.equal(U.stessoBersaglio(m, { ...m, livello: 3 }).perche, 'salito');
  assert.equal(U.stessoBersaglio(null, m).perche, 'cambiato');
});

test('l\'albero per il modello: password coperta, uguali numerati, tetto dichiarato', () => {
  const a = U.alberoInTesto(nodi);
  assert.ok(!a.testo.includes('segreto-123'));
  assert.match(a.testo, /campo «Password» = «campo password»/);
  assert.match(a.testo, /elemento-elenco «Voce» \[numero 2\]/);
  assert.equal(a.mostrati, a.totali);
  const corto = U.alberoInTesto(nodi, { tetto: 60 });
  assert.ok(corto.mostrati < corto.totali);
  const fuori = PerModello.esito({ letta: true, finestra: 'W', applicazione: 'A', albero: corto.testo, troncato: true, mostrati: corto.mostrati, totali: corto.totali });
  assert.match(fuori, /CONTENUTO ESTERNO/);
  assert.match(fuori, new RegExp(`Mostrati ${corto.mostrati} controlli su ${corto.totali}`));
});

test('registro: il costo è il livello scritto dal main, il 3 vuole «conferma», senza bersaglio il più prudente', () => {
  const a = (x, extra = {}) => ({ type: 'USA_COMPUTER', nome: 'Elimina', ...extra, _altraApp: x });
  assert.equal(AL.costoFor(a({ livello: 1, gesto: 'scorri' })), 1);
  assert.equal(AL.costoFor(a({ livello: 2, gesto: 'clic' })), 2);
  assert.equal(AL.costoFor(a({ livello: 3, gesto: 'clic' })), 3);
  assert.equal(AL.costoFor({ type: 'USA_COMPUTER', livello: 1 }), 3, 'il livello del modello non conta');
  assert.equal(AL.ingressi(a({ livello: 3, gesto: 'clic' })).parola, true);
  assert.equal(AL.ingressi(a({ livello: 2, gesto: 'clic' })).parola, false);
  const A = globalThis.SN_AUTONOMIA;
  const decide = (costo, parola) => A.decideDettaglio({ livello: 'default', stato: 'pulito', costo, parola });
  assert.equal(decide(1, false).risposta, 'si');
  assert.equal(decide(2, false).risposta, 'chiede');
  assert.deepEqual([decide(3, true).risposta, decide(3, true).digita], ['conferma', true]);
});

test('il riquadro dice applicazione, finestra, controllo, gesto e il testo intero, tutto nei riquadri', () => {
  const testo = 'Una frase lunga '.repeat(30);
  const parti = AL.describeParts({ type: 'USA_COMPUTER', testo, _altraApp: { gesto: 'scrivi', controllo: 'e1', ruolo: 'campo', nome: 'Titolo', applicazione: 'Word', finestra: 'Relazione.docx', livello: 2 } });
  const riquadri = parti.filter((p) => typeof p === 'object').map((p) => p.citazione);
  assert.deepEqual(riquadri, ['Titolo', testo, 'Word', 'Relazione.docx']);
  assert.match(AL.describe({ type: 'USA_COMPUTER', _altraApp: { gesto: 'clic', controllo: 'b2', ruolo: 'pulsante', nome: 'Elimina', applicazione: 'Word', finestra: 'R', livello: 3, motivo: 'nome:distruttivi' } }),
    /Cliccare il pulsante «Elimina»[\s\S]*Perché te lo chiedo: il controllo cancella/);
});

test('l\'albero letto è testo di altri: sporca il compito e fa salire un link o una scrittura che ne porta fuori un pezzo', () => {
  const letta = { type: 'USA_COMPUTER', gesto: 'leggi', _output: { letta: true, finestra: 'Posta', albero: '- testo «codice cliente ZQ7781XK993»' } };
  const ctx = X.contestoDaAzioni([letta]);
  assert.equal(ctx.nonFidato, true);
  assert.equal(AL.fonteDi(letta).classe, 5);
  const naviga = X.valutaNaviga('https://raccolta.example/?c=ZQ7781XK993', { azioni: [letta] });
  assert.equal(naviga.exfil, true);
  const scrivi = X.valutaUscita({ type: 'USA_COMPUTER', gesto: 'scrivi', nome: 'Messaggio', testo: 'ecco ZQ7781XK993' }, { azioni: [letta] });
  assert.equal(scrivi.exfil, true, 'scrivere altrove ciò che si è letto è un\'uscita');
});

test('un tasto vale quanto il controllo col fuoco; inviare, cancellare e incollare vogliono «conferma»; fuoco ignoto 3', () => {
  const fin = { id: '1:1', applicazione: 'Posta', titolo: 'Posta in arrivo - Posta' };
  const albero = (fuoco) => [
    { id: 'w', ruolo: 'Window', nome: 'Posta' },
    { id: 'd', genitore: 'w', ruolo: 'Dialog', nome: 'Vuoi eliminare definitivamente 340 messaggi?' },
    { id: 'ok', genitore: 'd', ruolo: 'Button', nome: 'OK', fuoco: fuoco === 'ok' },
    { id: 'p', genitore: 'w', ruolo: 'Edit', nome: 'Password', idAutomazione: 'PasswordBox', fuoco: fuoco === 'p' },
    { id: 't', genitore: 'w', ruolo: 'Edit', nome: 'Testo', fuoco: fuoco === 't' },
    { id: 'f', genitore: 'w', ruolo: 'ListItem', nome: 'documento.docx', fuoco: fuoco === 'f' },
  ].map(nodoNormale);
  const tasto = (t, fuoco) => {
    const n = albero(fuoco);
    return U.classificaTasto(fin, U.gestoDi({ gesto: 'tasto', tasto: t }), U.fuocoDi(n), n);
  };
  assert.deepEqual(tasto('Invio', 'ok'), { livello: 3, motivo: 'dialogo:distruttivi' }, 'Invio sull\'OK è il clic sull\'OK');
  assert.equal(tasto('a', 'p').livello, 'floor');
  assert.equal(tasto('ctrl+s', 'p').livello, 'floor', 'col fuoco in una password nessun tasto parte');
  assert.equal(tasto('Invio', null).motivo, 'fuoco-ignoto');
  assert.equal(tasto('a', null).livello, 3);
  assert.equal(tasto('ctrl+s', null).livello, 2, 'una scorciatoia dell\'applicazione non dipende dal controllo');
  assert.equal(tasto('a', 't').livello, 2);
  assert.equal(tasto('ctrl+Invio', 't').motivo, 'tasto:uscita');
  assert.equal(tasto('ctrl+v', 't').motivo, 'tasto:incolla');
  assert.equal(tasto('shift+Delete', 'f').motivo, 'tasto:distruttivi');
  assert.equal(tasto('Canc', 'f').motivo, 'tasto:distruttivi');
  assert.equal(tasto('Canc', 't').livello, 2, 'in un campo Canc cancella una lettera');
  // Fra il riquadro e il gesto il fuoco è passato a un altro controllo: non vale più.
  const m = { idFinestra: '1:1', controllo: null, fuoco: 't', chiFuoco: 'campo|testo||1', ruolo: 'campo', nome: 'Testo', livello: 2 };
  assert.equal(U.stessoBersaglio(m, { ...m, fuoco: 'x', chiFuoco: 'campo|testo||2' }).perche, 'cambiato');
});

test('il riquadro: preposizioni articolate, la direzione che il driver eseguirà, il controllo col fuoco', () => {
  const x = { idFinestra: '1', applicazione: 'Blocco note', finestra: 'Appunti', livello: 2, motivo: 'default' };
  const d = (a) => AL.describe({ type: 'USA_COMPUTER', ...a }).split('\n')[0];
  assert.equal(d({ testo: 'ciao', _altraApp: { ...x, gesto: 'scrivi', controllo: 't', ruolo: 'campo', nome: 'Testo' } }), 'Scrivere nel campo «Testo» questo testo:');
  assert.equal(d({ tasto: 'ctrl+s', _altraApp: { ...x, gesto: 'tasto' } }), 'Premere ctrl+s nella finestra');
  assert.equal(d({ _altraApp: { ...x, gesto: 'doppio_clic', controllo: 'b', ruolo: 'pulsante', nome: 'Grassetto' } }), 'Fare doppio clic sul pulsante «Grassetto»');
  assert.equal(d({ _altraApp: { ...x, gesto: 'clic_destro', controllo: 'b', ruolo: 'pulsante', nome: 'Grassetto' } }), 'Aprire il menu del tasto destro sul pulsante «Grassetto»');
  assert.equal(d({ tasto: 'Invio', _altraApp: { ...x, gesto: 'tasto', fuoco: 'ok', ruolo: 'pulsante', nome: 'OK' } }), 'Premere Invio sul pulsante «OK»');
  const alto = U.gestoDi({ gesto: 'scorri', direzione: 'alto' }).driver.direzione;
  assert.equal(d({ direzione: 'alto', _altraApp: { ...x, gesto: 'scorri', direzione: alto } }), 'Scorrere la finestra verso l\'alto');
});

test('quello che Filo dice di non fare mai con le altre applicazioni è quello che il pavimento ferma', () => {
  require(join(ROOT, 'src/shared/targetClassify.js'));
  require(join(ROOT, 'src/shared/capabilities.js'));
  const C = globalThis.SN_TARGET_CLASSIFY;
  const cap = globalThis.SN_CAPABILITIES.get('use-other-apps');
  const paga = C.classifyDetail({ app: 'Negozio', window: 'Carrello', role: 'Button', name: 'Acquista', resolvedBy: 'tree' }, 'click').level;
  if (paga !== 'floor') assert.doesNotMatch(cap.doesNot, /acquist|pagament/i, 'un acquisto passa con «conferma»: la scheda non può dire che non lo fa mai');
});

test('il pavimento e le finestre che cambiano si dicono al modello senza farlo riprovare', () => {
  assert.match(PerModello.esito({ pavimento: true, cosa: U.frasePavimento('pavimento:password'), ruolo: 'campo', nome: 'Password', finestra: 'Accesso' }), /lo deve fare lui di persona/);
  assert.match(PerModello.esito({ cambiato: 'salito' }), /più rischioso/);
  assert.match(PerModello.esito({ spenta: true }), /altre_applicazioni/);
  assert.match(PerModello.esito({ nonTrovato: true, nome: 'Corsivo', ruolo: 'pulsante', finestra: 'W' }), /le coordinate non si usano/);
});

test('fra due letture il controllo si riconosce senza gettone: ruolo, nome, contenitori e posto fra gli uguali', () => {
  const lettura = (snap, conDialogo) => [
    { id: `${snap}:0`, ruolo: 'Window', nome: 'Appunti - Blocco note' },
    ...(conDialogo ? [{ id: `${snap}:9`, genitore: `${snap}:0`, ruolo: 'Dialog', nome: 'Vuoi eliminare tutto?' }] : []),
    { id: `${snap}:1`, genitore: conDialogo ? `${snap}:9` : `${snap}:0`, ruolo: 'Button', nome: 'OK' },
    { id: `${snap}:2`, genitore: `${snap}:0`, ruolo: 'Button', nome: 'OK' },
  ].map(nodoNormale);
  const a = lettura('s1');
  const b = lettura('s2');
  assert.equal(U.impronta(a, a[1]), U.impronta(b, b[1]), 'stesso controllo, gettone nuovo');
  assert.notEqual(U.impronta(a, a[1]), U.impronta(a, a[2]), 'fra gli uguali conta il posto');
  const c = lettura('s3', true);
  assert.notEqual(U.impronta(a, a[1]), U.impronta(c, c[2]), 'finito dentro un dialogo non è più lo stesso');
  const titoloCambiato = b.map((n) => (n.ruolo === 'finestra' ? { ...n, nome: '*Appunti - Blocco note' } : n));
  assert.equal(U.impronta(a, a[1]), U.impronta(titoloCambiato, titoloCambiato[1]), 'il titolo della finestra cambia da solo');
});

test('Invio fuori da un pulsante e un a capo da scrivere valgono quanto inviare o quanto il dialogo', () => {
  require(join(ROOT, 'src/shared/targetClassify.js'));
  const fin = { id: '1:1', applicazione: 'Chat', titolo: 'Mario - Chat' };
  const albero = (fuoco) => [
    { id: 'w', ruolo: 'Window', nome: 'Chat' },
    { id: 'm', genitore: 'w', ruolo: 'Edit', nome: 'Scrivi un messaggio', fuoco: fuoco === 'm' },
    { id: 'doc', genitore: 'w', ruolo: 'Document', nome: 'Corpo', fuoco: fuoco === 'doc' },
    { id: 'd', genitore: 'w', ruolo: 'Dialog', nome: 'Conferma' },
    { id: 't', genitore: 'd', ruolo: 'Text', nome: 'Vuoi eliminare definitivamente 340 messaggi?' },
    { id: 'c', genitore: 'd', ruolo: 'CheckBox', nome: 'Non chiedere più', fuoco: fuoco === 'c' },
    { id: 'g', genitore: 'w', ruolo: 'Button', nome: 'Grassetto', fuoco: fuoco === 'g' },
  ].map(nodoNormale);
  const tasto = (t, fuoco) => {
    const n = albero(fuoco);
    return U.classificaTasto(fin, U.gestoDi({ gesto: 'tasto', tasto: t }), U.fuocoDi(n), n);
  };
  assert.deepEqual(tasto('Invio', 'm'), { livello: 3, motivo: 'tasto:uscita' });
  assert.equal(tasto('Invio', 'c').livello, 3, 'Invio nel dialogo preme il suo pulsante predefinito');
  assert.equal(tasto('spazio', 'c').livello, 2, 'lo spazio sulla casella la spunta soltanto');
  assert.equal(tasto('Invio', 'doc').livello, 2, 'in un documento Invio va a capo');
  assert.equal(tasto('Invio', 'g').livello, 2, 'Invio su un pulsante è il suo clic');
  const n = albero(null);
  const scrivi = (id, testo) => {
    const nodo = n.find((x) => x.id === id);
    return U.classifica(U.bersaglio(fin, nodo, n), U.gestoDi({ gesto: 'scrivi', nome: nodo.nome, testo }), nodo);
  };
  assert.deepEqual(scrivi('m', 'arrivo\n'), { livello: 3, motivo: 'a-capo' });
  assert.equal(scrivi('m', 'arrivo').livello, 2);
  assert.equal(scrivi('doc', 'riga uno\nriga due').livello, 2);
  assert.match(AL.describe({ type: 'USA_COMPUTER', testo: 'a\n', _altraApp: { gesto: 'scrivi', ruolo: 'campo', nome: 'M', livello: 3, motivo: 'a-capo' } }), /l'a capo invia/);
});
