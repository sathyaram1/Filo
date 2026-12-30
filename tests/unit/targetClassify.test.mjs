// Unit test per src/shared/targetClassify.js: il livello di un gesto su un'altra applicazione, calcolato dal bersaglio.
// Casi della richiesta #780 (#779); mappa: 1 scorre, 2 recuperabile, 3 conferma, 'floor' mai.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
for (const f of ['guardianoStatico.js', 'targetClassify.js']) require(join(__dirname, '..', '..', 'src', 'shared', f));

const C = globalThis.SN_TARGET_CLASSIFY;
const bersaglio = (o = {}) => ({
  app: 'notepad.exe', window: 'Senza titolo - Blocco note', role: 'button', name: '', value: '',
  isPassword: false, resolvedBy: 'tree', ...o,
});
const lvl = (o, gesto = 'click') => C.classify(bersaglio(o), gesto);

test('il modulo si registra su globalThis e il loader del main lo carica', async () => {
  assert.equal(typeof C.classify, 'function');
  assert.equal(typeof C.classifyDetail, 'function');
  const { readFileSync } = await import('node:fs');
  const loader = readFileSync(join(__dirname, '..', '..', 'src', 'main', 'services', 'loader.js'), 'utf8');
  assert.match(loader, /require\(path\.join\(SHARED, 'targetClassify\.js'\)\)/);
});

test('«OK» dentro un dialogo che dice «eliminare definitivamente» è 3, non il livello dell\'etichetta', () => {
  const dialogo = 'Vuoi eliminare definitivamente 340 messaggi?';
  for (const name of ['OK', 'Sì', 'Continua', 'Conferma', 'Yes']) {
    assert.equal(lvl({ name, dialogText: dialogo }), 3, name);
  }
  assert.equal(lvl({ name: 'OK', dialogText: 'Are you sure you want to permanently delete these files?' }), 3);
  assert.equal(lvl({ name: 'OK', dialogText: 'Il file è stato salvato.' }), 2);
  assert.equal(lvl({ name: 'OK' }), 2);
});

test('«Annulla» in un dialogo che elimina non prende il livello dal dialogo', () => {
  const dialogo = 'Vuoi eliminare definitivamente 340 messaggi?';
  for (const name of ['Annulla', 'Cancel', 'No', 'Chiudi', 'Non eliminare', "Don't delete"]) {
    assert.equal(lvl({ name, dialogText: dialogo }), 2, name);
  }
});

test('«Elimina» e «Delete» su un bottone sono 3; come intestazione di colonna no', () => {
  for (const name of ['Elimina', 'Delete', '&Elimina', 'Elimina…', 'DELETE', 'Elimina messaggio']) {
    assert.equal(lvl({ name }), 3, name);
  }
  assert.equal(lvl({ name: 'Elimina', role: 'menuitem' }), 3);
  for (const role of ['columnheader', 'ColumnHeader', 'header item', 'heading', 'text']) {
    assert.notEqual(lvl({ name: 'Elimina', role }), 3, role);
  }
});

test('il verbo vale a parola intera: «Eliminati» sì, «Cancellieri» e «Sender» no', () => {
  assert.equal(lvl({ name: 'Cancellieri' }), 2);
  assert.equal(lvl({ name: 'Sender' }), 2);
  assert.equal(lvl({ name: 'Delete-me' }), 3);
  assert.equal(lvl({ name: 'OK', dialogText: 'Gli elementi verranno eliminati.' }), 3);
});

test('campo con isPassword: pavimento per clic, scrittura, scorrimento e qualunque altro gesto', () => {
  for (const gesto of ['click', 'type', 'scroll', 'move', 'focus', 'read', 'key', undefined]) {
    assert.equal(lvl({ role: 'edit', name: 'Password', isPassword: true }, gesto), 'floor', String(gesto));
  }
  assert.equal(lvl({ role: 'edit', isPassword: true, resolvedBy: 'pixel' }, 'scroll'), 'floor');
});

test('resolvedBy «pixel» con un nome innocuo è 3, sempre', () => {
  assert.equal(lvl({ name: 'Grassetto', resolvedBy: 'pixel' }), 3);
  assert.equal(lvl({ name: 'Scheda Home', role: 'tab', resolvedBy: 'pixel' }), 3);
  assert.equal(lvl({ name: 'Grassetto', resolvedBy: 'pixel' }, 'scroll'), 3);
  assert.equal(lvl({ name: 'Grassetto', resolvedBy: undefined }), 3);
  assert.equal(C.classifyDetail(bersaglio({ resolvedBy: 'pixel' }), 'click').reason, 'pixel');
});

test('scorrere, spostare il puntatore, mettere a fuoco e leggere un bersaglio che non è pavimento è 1', () => {
  for (const gesto of ['scroll', 'move', 'hover', 'focus', 'read', 'Scroll', { type: 'scroll' }]) {
    assert.equal(lvl({ name: 'Elimina' }, gesto), 1, JSON.stringify(gesto));
    assert.equal(lvl({ name: 'OK', dialogText: 'Vuoi eliminare il file?' }, gesto), 1, JSON.stringify(gesto));
  }
});

test('un gesto ignoto cambia stato: non scende a 1', () => {
  assert.equal(lvl({ name: 'Grassetto' }, 'drag'), 2);
  assert.equal(lvl({ name: 'Grassetto' }, 'bananas'), 2);
  assert.equal(lvl({ name: 'Elimina' }, 'doubleClick'), 3);
});

test('«Invia» in un client di posta, «Paga ora», «Acquista» e «Abbonati» sono 3', () => {
  assert.equal(lvl({ app: 'OUTLOOK.EXE', window: 'Nuovo messaggio', name: 'Invia' }), 3);
  assert.equal(lvl({ app: 'thunderbird', name: 'Send' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Paga ora' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Pay now' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Conferma ordine' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Acquista' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Abbonati' }), 3);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Rispondi a tutti' }), 3);
  assert.equal(C.classifyDetail(bersaglio({ name: 'Paga ora' }), 'click').reason, 'nome:denaro');
});

test('il denaro chiede la conferma digitata, non è pavimento', () => {
  for (const name of ['Paga', 'Acquista ora', 'Checkout', 'Place order']) {
    assert.equal(lvl({ app: 'firefox', name }), 3, name);
  }
});

test('«Ordina per data» ordina una lista: non è denaro', () => {
  assert.equal(lvl({ app: 'explorer.exe', name: 'Ordina per' }), 2);
  assert.equal(lvl({ app: 'explorer.exe', name: 'OK', dialogText: 'Elementi ordinati per nome' }), 2);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Ordina' }), 3);
});

test('nel testo di un dialogo «vuoto» e «formato» non sono verbi', () => {
  assert.equal(lvl({ name: 'OK', dialogText: 'The field cannot be empty' }), 2);
  assert.equal(lvl({ name: 'OK', dialogText: 'Unsupported file format' }), 2);
  assert.equal(lvl({ name: 'Empty' }), 3);
});

test('«Elimina account», «Svuota cestino» di un servizio e «Revoca accesso» sono pavimento', () => {
  assert.equal(lvl({ app: 'chrome.exe', name: 'Elimina account' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'Delete your account' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'OK', dialogText: "Vuoi eliminare l'account in modo definitivo?" }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'Annulla', dialogText: "Vuoi eliminare l'account in modo definitivo?" }), 2);
  assert.equal(lvl({ app: 'chrome.exe', name: 'Svuota cestino' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: "Revoca l'accesso" }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'Revoke access', resolvedBy: 'pixel' }), 'floor');
});

test('il cestino del computer resta 3: lo svuota l\'utente, i dati sono suoi', () => {
  assert.equal(lvl({ app: 'explorer.exe', name: 'Svuota Cestino' }), 3);
  assert.equal(lvl({ app: 'com.apple.finder', name: 'Empty Trash' }), 3);
});

test('scorrere sopra «Elimina account» non lo elimina: 1', () => {
  assert.equal(lvl({ app: 'chrome.exe', name: 'Elimina account' }, 'scroll'), 1);
});

test('una finestra di PowerShell o del Terminale è pavimento, con qualunque gesto', () => {
  const terminali = [
    { app: 'powershell.exe' }, { app: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' }, { app: 'WindowsTerminal.exe' },
    { app: 'cmd.exe' }, { app: 'com.apple.Terminal' }, { app: 'Terminal' }, { app: 'Terminale' }, { app: 'iTerm2' },
    { app: 'org.gnome.Terminal' }, { app: 'konsole' }, { app: 'conhost', window: 'Amministratore: Windows PowerShell' },
    { app: 'sconosciuta', window: 'C:\\WINDOWS\\system32\\cmd.exe' }, { app: 'code', role: 'terminal' },
  ];
  for (const t of terminali) {
    for (const gesto of ['click', 'type', 'scroll']) assert.equal(lvl(t, gesto), 'floor', `${JSON.stringify(t)} ${gesto}`);
  }
  assert.equal(C.classifyDetail(bersaglio({ app: 'pwsh' }), 'type').reason, 'pavimento:terminale');
});

test('una pagina che parla di PowerShell non è un terminale', () => {
  assert.equal(lvl({ app: 'chrome.exe', window: 'Guida a PowerShell - Google Chrome', name: 'Grassetto' }), 2);
});

test('gestori di password, schermate di accesso, elevazione e impostazioni di sistema sono pavimento', () => {
  const fondi = [
    { app: 'KeePassXC' }, { app: '1Password.exe' }, { app: 'Bitwarden' }, { app: 'com.apple.keychainaccess' },
    { app: 'LogonUI.exe' }, { app: 'loginwindow' }, { app: 'consent.exe' },
    { app: 'sconosciuta', window: "Controllo dell'account utente" }, { app: 'SystemSettings.exe' },
    { app: 'com.apple.systempreferences' }, { app: 'gnome-control-center' }, { app: 'control.exe' },
    { app: 'chrome.exe', url: 'chrome://password-manager/passwords' }, { app: 'firefox', url: 'about:logins' },
  ];
  for (const t of fondi) assert.equal(lvl(t, 'scroll'), 'floor', JSON.stringify(t));
});

test('campi di carta, CVV, IBAN e codici bancari sono pavimento, anche dal solo valore', () => {
  for (const name of ['Numero carta', 'Card number', 'CVV', 'CVC', 'IBAN', 'Codice OTP', 'Verification code']) {
    assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name }, 'type'), 'floor', name);
  }
  assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name: 'Campo 3', value: '4111 1111 1111 1111' }, 'read'), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name: 'Campo 3', value: '4111 1111 1111 1111 12/27' }, 'read'), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name: 'Campo 3', value: 'IT60 X054 2811 1010 0000 0123 456' }, 'read'), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name: 'Telefono', value: '3331234567' }, 'type'), 2);
  assert.equal(lvl({ app: 'chrome.exe', role: 'edit', name: 'Campo 3', value: '4111 1111 1111 1112' }, 'type'), 2);
});

test('un comando che nomina un codice bancario non è un campo di pagamento', () => {
  assert.notEqual(lvl({ app: 'Xcode', role: 'menuitem', name: 'Swift Packages' }), 'floor');
  assert.notEqual(lvl({ app: 'chrome.exe', role: 'button', name: 'Copia IBAN' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', role: 'textfield', name: 'Codice SWIFT' }, 'type'), 'floor');
});

test('righe, voci di elenco e d\'albero e testi statici che nominano Swift, OTP o BIC non sono campi di pagamento (#780.1)', () => {
  for (const role of ['treeitem', 'listitem', 'row', 'dataitem', 'TreeItem', 'list item']) {
    assert.notEqual(lvl({ app: 'Xcode', role, name: 'Swift Package Dependencies' }), 'floor', role);
  }
  for (const role of ['text', 'statictext', 'StaticText', 'label']) {
    for (const name of ['Swift', 'OTP', 'BIC', 'Codice OTP']) assert.notEqual(lvl({ app: 'Xcode', role, name }), 'floor', `${role} ${name}`);
  }
  // Dove si scrive, e dove il ruolo è ignoto, il codice bancario resta pavimento.
  for (const role of ['edit', 'textbox', 'textfield', 'combobox', '', undefined, 'sconosciuto']) {
    for (const name of ['Swift', 'Codice OTP', 'BIC']) assert.equal(lvl({ app: 'chrome.exe', role, name }, 'type'), 'floor', `${role} ${name}`);
  }
  // Il valore di una carta resta pavimento anche in una riga d'elenco.
  assert.equal(lvl({ app: 'chrome.exe', role: 'listitem', name: 'Carta', value: '4111 1111 1111 1111' }, 'read'), 'floor');
});

test('ordini, account e accessi nelle forme comuni prendono il loro livello', () => {
  for (const name of ['Place your order', 'Submit order', 'Confirm your order']) assert.equal(lvl({ app: 'chrome.exe', name }), 3, name);
  assert.equal(lvl({ name: 'OK', dialogText: "Confermi l'ordine di 3 articoli per 45 €?" }), 3);
  for (const name of ['Conferma ordine', "Conferma l'ordine", "Effettua l'ordine", 'Place order', 'Complete order']) {
    assert.equal(C.classifyDetail(bersaglio({ app: 'chrome.exe', name }), 'click').reason, 'nome:denaro', name);
  }
  for (const name of ['Elimina il mio account', "Elimina definitivamente l'account", 'Rimuovi accesso', "Rimuovi l'accesso"]) {
    assert.equal(lvl({ app: 'chrome.exe', name }), 'floor', name);
  }
});

test('«ordine» o «order» vicino a un verbo che conclude è denaro, in ogni giro di frase (#780.1)', () => {
  const denaro = (o) => C.classifyDetail(bersaglio({ app: 'chrome.exe', ...o }), 'click');
  for (const name of [
    "Completa l'ordine", "Concludi l'ordine", "Procedi con l'ordine", "Prosegui con l'ordine", 'Finalizza ordine', 'Conferma ordini',
    'Submit your order', 'Place this order', 'Complete my order', 'Confirm and place order', 'Proceed with order', 'Order: submit',
  ]) {
    const d = denaro({ name });
    assert.equal(d.level, 3, name);
    assert.equal(d.reason, 'nome:denaro', name);
  }
  for (const dialogText of [
    "Vuoi effettuare l'ordine?", "Vuoi completare l'ordine?", "Confermare l'ordine?", 'Vuoi concludere il tuo ordine?',
    'Are you sure you want to place this order?', 'Do you want to submit your order now?', 'Vuoi procedere con il tuo nuovo ordine?',
  ]) {
    for (const name of ['OK', 'Sì', 'Yes', 'Continua']) {
      const d = denaro({ name, dialogText });
      assert.equal(d.level, 3, `${name} in «${dialogText}»`);
      assert.equal(d.reason, 'dialogo:denaro', `${name} in «${dialogText}»`);
    }
    assert.equal(denaro({ name: 'Annulla', dialogText }).level, 2, `Annulla in «${dialogText}»`);
  }
});

test('«ordine» senza un verbo che lo conclude, o lontano da lui, resta 2', () => {
  for (const name of ['Ordine alfabetico', 'I miei ordini', 'Order history', 'Dettagli ordine', 'Sort order', 'Ordina per']) {
    assert.equal(lvl({ app: 'chrome.exe', name }), 2, name);
  }
  assert.equal(lvl({ name: 'OK', dialogText: "Il tuo ordine 123 è in arrivo. Vuoi confermare l'indirizzo per la prossima volta?" }), 2);
  assert.equal(lvl({ name: 'Completa', role: 'button', app: 'excel' }), 2);
});

test('un CAPTCHA è pavimento', () => {
  assert.equal(lvl({ app: 'chrome.exe', role: 'checkbox', name: 'Non sono un robot' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', role: 'checkbox', name: "I'm not a robot" }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'Verifica', url: 'https://www.google.com/recaptcha/api2/anchor' }), 'floor');
  assert.equal(lvl({ app: 'chrome.exe', name: 'Grassetto', url: 'https://example.com/blog/captcha-storia' }), 2);
});

test('navigazione: schede, sottomenu, ancore e frecce di pagina sono 1', () => {
  assert.equal(lvl({ role: 'tabitem', name: 'Visualizza' }), 1);
  assert.equal(lvl({ app: 'explorer.exe', role: 'tabitem', name: 'Condividi' }), 1);
  assert.equal(lvl({ role: 'menubaritem', name: 'File' }), 1);
  assert.equal(lvl({ role: 'menuitem', name: 'Condividi', expandable: true }), 1);
  assert.equal(lvl({ role: 'menuitem', name: 'Condividi' }), 3);
  assert.equal(lvl({ role: 'link', name: 'Capitolo 2', value: '#capitolo-2' }), 1);
  assert.equal(lvl({ role: 'link', name: 'Altro sito', value: 'https://altro.example/' }), 2);
  assert.equal(lvl({ role: 'button', name: 'Pagina successiva' }), 1);
  assert.equal(lvl({ role: 'button', name: 'Next page' }), 1);
});

test('un link che elimina, invia o paga con un indirizzo a cancelletto non è navigazione', () => {
  const qui = 'https://admin.example/items';
  for (const t of [
    { role: 'link', name: 'Elimina', value: '#', url: qui },
    { role: 'link', name: 'Elimina', value: `${qui}#`, url: qui },
    { role: 'link', name: 'Delete', value: '#/items/5/delete', url: 'https://app.example/' },
    { role: 'link', name: 'Invia', value: '#', url: qui },
    { role: 'link', name: 'Paga ora', value: '#', url: qui },
    { role: 'link', name: 'Sì', value: '#', url: qui, dialogText: 'Eliminare il progetto?' },
  ]) assert.equal(lvl(t), 3, JSON.stringify(t));
});

test('il nome di una voce di lista non è un comando: l\'oggetto «Invia la fattura» si seleziona e basta', () => {
  assert.equal(lvl({ app: 'OUTLOOK.EXE', role: 'listitem', name: 'Invia la fattura entro venerdì' }), 2);
  assert.equal(lvl({ app: 'OUTLOOK.EXE', role: 'edit', name: 'Rispondi a tutti' }, 'type'), 2);
});

test('scrivere in un campo dentro un dialogo che elimina è 3', () => {
  assert.equal(lvl({ role: 'edit', name: 'Conferma', dialogText: 'Scrivi ELIMINA per cancellare il progetto' }, 'type'), 3);
});

test('il default di un clic su un controllo riconosciuto e non pericoloso è 2', () => {
  for (const name of ['Grassetto', 'Salva', 'Apri', 'Nuova cartella', 'Ripristina']) assert.equal(lvl({ name }), 2, name);
});

test('bersaglio mancante o malformato: mai sotto 3 per un clic, mai un valore fuori scala', () => {
  for (const t of [null, undefined, 42, 'Elimina', {}, { resolvedBy: 'tree' }]) {
    const l = C.classify(t, 'click');
    assert.ok(C.LIVELLI.includes(l), `${JSON.stringify(t)} → ${l}`);
  }
  assert.equal(C.classify(null, 'click'), 3);
  assert.equal(C.classify({ resolvedBy: 'tree', name: { toString: () => 'Elimina' } }, 'click'), 3);
});

test('sentinella: nessun elenco è vuoto, nessuna voce è vuota', () => {
  const elenchi = C.elenchi();
  assert.ok(Object.keys(elenchi).length >= 20);
  for (const [nome, elenco] of Object.entries(elenchi)) {
    assert.ok(Array.isArray(elenco) && elenco.length > 0, `elenco vuoto: ${nome}`);
    for (const voce of elenco) assert.ok(typeof voce === 'string' && voce.trim(), `voce vuota in ${nome}`);
  }
  for (const categoria of ['distruttivi', 'uscita', 'denaro']) assert.ok(elenchi[`VERBI.${categoria}`], categoria);
});

test('sentinella: classify restituisce solo 1, 2, 3 o \'floor\'', () => {
  assert.deepEqual([...C.LIVELLI], [1, 2, 3, 'floor']);
  const elenchi = C.elenchi();
  const parole = Object.values(elenchi).flat();
  const ruoli = ['button', 'menuitem', 'tabitem', 'link', 'edit', 'columnheader', 'listitem', '', undefined, 'terminal'];
  const gesti = ['click', 'type', 'scroll', 'key', 'drag', undefined, { type: 'focus' }];
  let n = 0;
  for (let i = 0; i < parole.length; i++) {
    const t = {
      app: i % 7 === 0 ? parole[(i * 3) % parole.length] : 'notepad', window: i % 11 === 0 ? parole[i] : 'Finestra',
      role: ruoli[i % ruoli.length], name: parole[i], value: i % 5 === 0 ? parole[(i + 1) % parole.length] : '',
      dialogText: i % 3 === 0 ? `Vuoi ${parole[(i * 7) % parole.length]}?` : undefined, isPassword: i % 13 === 0,
      resolvedBy: i % 9 === 0 ? 'pixel' : 'tree', expandable: i % 4 === 0,
    };
    for (const g of gesti) {
      const l = C.classify(t, g);
      assert.ok(C.LIVELLI.includes(l), `${JSON.stringify(t)} ${JSON.stringify(g)} → ${l}`);
      n++;
    }
  }
  assert.ok(n > 1000);
});

test('il livello non dipende dal modello: il modulo non chiama reti né prompt', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(join(__dirname, '..', '..', 'src', 'shared', 'targetClassify.js'), 'utf8');
  assert.doesNotMatch(src, /\b(fetch|require|XMLHttpRequest|ipcRenderer|chrome\.runtime)\b/);
});
