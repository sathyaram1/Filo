// #2776 — dopo il nome della password una parola di sole lettere è il valore solo dove la frase la mette: le parole del
// discorso («la password dovrebbe essere lunga», «password manager», «Era Natale quando…») arrivano intere al correttore e
// al cancello dei modelli, le password dette restano fuori.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;
const intere = (frasi) => { for (const f of frasi) assert.equal(alCorrettore(f), f, f); };

test('le parole del discorso dopo «password» arrivano intere al correttore (#2678.17, #2691, #2696, #2714.2)', () => {
  intere(['la password resta quella di prima', 'la password dovrebbe essere lunga',
    'nel menu password «Gestisci account» non trovo niente', 'la password "Recupera accesso" non va',
    'la password scade tra tre settimane', 'la password non funziona piu', 'la password dimenticata va reimpostata subito',
    'la password è diventata troppo lunga', 'ho cambiato la password in fretta', 'la password è cambiata in tutti i siti',
    'ho cambiato la password in fretta e furia', 'I changed my password to something stronger', 'ho cambiato la password velocemente']);
});

test('com\'è la password, anche col nome corto e nelle altre lingue, non è il valore (#2695.23)', () => {
  intere(['la pw scade', 'la pass è sbagliata', 'la pass è debole', 'password doesn\'t work anymore', 'the password is outdated',
    'la contraseña caducó', 'das Passwort ist abgelaufen', 'la password è sbagliata', 'la pw scade domani']);
});

test('«password e» non legge la «e» come «è» quando la frase continua (#2695.26)', () => {
  assert.equal(alCorrettore('usa gattonero come password e poi entra'), 'usa [dato riservato] come password e poi entra');
  assert.equal(alCorrettore('gattonero è la password e poi entra nel sito'), '[dato riservato] è la password e poi entra nel sito');
  assert.equal(alCorrettore('la password e gattonero'), 'la password e [dato riservato]');
});

test('le proprietà della password non sono il valore: manager, policy, length (#2695.28)', () => {
  intere(['Bitwarden è il password manager', 'usa Bitwarden come password manager', 'Bitwarden is the password manager',
    'Settembre è la password policy', 'la lunghezza minima è la password length']);
});

test('la risposta che dice com\'era o quando, e la domanda se l\'hai dimenticata, non danno il valore (#1403.109, #2673.31)', () => {
  intere(['Ti ricordi la password? Era lunga', 'Ti ricordi la password? Era Natale quando l\'abbiamo scelta',
    'Ti ricordi la password? Sì, me la ricordo benissimo', '> Password dimenticata?\n> Premi il link.',
    'Password dimenticata?\nPremi qui per recuperarla']);
  for (const [f, v] of [['Ti ricordi la password? Era gattonero', 'gattonero'], ['Ti ricordi la password? sì, è gattonero', 'gattonero'],
    ['Password dimenticata? No, è gattonero', 'gattonero'], ['mi dici la password? certo, gattonero', 'gattonero']]) {
    assert.ok(!alCorrettore(f).includes(v), f);
  }
});

test('codice, comando e numeri che non sono segreti arrivano interi (#2673.31, #2692.10)', () => {
  intere(['```\nsudo passwd mario\n```', 'const password = getPassword();', 'Il pin della carta è arrivato il 4-8-2021',
    'PIN predefinito 0000', 'il pin è arrivato per posta il 12/03/2024', 'PIN di fabbrica 1234']);
  for (const [f, v] of [['pin 4821', '4821'], ['il pin è 4821', '4821'], ['PIN: 0000', '0000'], ['pin: 12-05-1990', '12-05-1990'],
    ['il pin per entrare 4821', '4821']]) assert.ok(!alCorrettore(f).includes(v), f);
});

test('i passi sotto «Per cambiare la password:» e le note di una tabella arrivano interi anche al cancello dei modelli (#2673.31)', () => {
  for (const f of ['Per cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
    'Per cambiare la password:\n1. Apri Impostazioni\n2. Premi Sicurezza', 'How to change your password:\n- Open Settings\n- Click Security',
    '| Utente | Password |\n|---|---|\n| mario | (da impostare) |', '| Requisito | Valore |\n|---|---|\n| Password: lunghezza | 12 |']) {
    assert.equal(P.oscura(f), f, f);
    assert.equal(alCorrettore(f), f, f);
  }
  assert.ok(!P.oscura('| Utente | Password |\n|---|---|\n| mario | Nyckel2024 |').includes('Nyckel2024'));
  assert.ok(!P.oscura('Password:\nNyckel2024').includes('Nyckel2024'));
});

test('le password dette restano fuori, nei giri di frase comuni', () => {
  for (const [f, v] of [['password wifi gattonero', 'gattonero'], ['la password ora è gattonero', 'gattonero'],
    ['la password del wifi è gattonero', 'gattonero'], ['password: gattonero', 'gattonero'], ['password wifi: gattonero', 'gattonero'],
    ['la password del wifi gattonero', 'gattonero'], ['la nuova password è gattonero', 'gattonero'],
    ['la password è stata cambiata in gattonero', 'gattonero'], ['ho cambiato la password in gattonero', 'gattonero'],
    ['ho impostato la password a gattonero', 'gattonero'], ['I changed my password to gattonero', 'gattonero'],
    ['the wifi password is gattonero', 'gattonero'], ['das Passwort ist gattonero', 'gattonero'],
    ['la password gattonero non funziona', 'gattonero'], ['password gattonero', 'gattonero'],
    ['la password è diventata gattonero', 'gattonero'], ['la password è gattonero e poi entra', 'gattonero'],
    ['la pw è gattonero', 'gattonero'], ['la pass è gattonero', 'gattonero'], ['la password «gattonero» non va', 'gattonero'],
    ['la password del wifi è mela verde', 'verde'], ['password: gattonero oppure micetto', 'micetto'],
    ['Per cambiare la password usa gattonero', 'gattonero']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
});

test('la forma della frase, non le parole degli esempi: passi, «e», verbi, cambi, codice (#2776 giro 1)', () => {
  intere(['Ecco come cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
    'Se hai dimenticato la password:\n- Apri Impostazioni\n- Premi Sicurezza', 'Cambiare la password:\n- Apri Impostazioni',
    '| Campo | Regola |\n|---|---|\n| Password: caratteri | 12 |', 'metti la password e premi invio',
    'inserisci la password e premi Accedi', 'Password e sicurezza', 'nel menu Password e sicurezza',
    'Ti ricordi la password? Era difficile', 'Ti ricordi la password? Era facile', 'ho cambiato la password in ufficio',
    'la password è cambiata in questi giorni', 'la password deve restare segreta', 'la password dovrebbe bastare',
    'la password viene rifiutata', 'la password smarrita va recuperata', 'my password was leaked', 'il password reset non arriva',
    "let password = prompt('Scrivi la password');", 'if (password === confirmPassword) salva();',
    'const password = await chiediPassword(utente);']);
  assert.equal(P.oscura('const password = await chiediPassword(utente);'), 'const password = await chiediPassword(utente);');
  assert.ok(!alCorrettore('password wifi gattonero').includes('gattonero'));
  for (const [sopra, campo] of [['Come hai cambiato la password?', 'in fretta'], ['Che password manager usi?', 'Bitwarden'],
    ['Password dimenticata?', 'Premi il link']]) {
    assert.equal(R.richiestaSenzaRiservati({ sopra, campo, campoDa: 0, prima: '', nuovo: campo, dopo: '' }).nuovo, campo, sopra);
  }
});

test('le stesse forme col valore lo tolgono ancora: PIN di fabbrica cambiato, password dimenticata, valore col luogo dopo', () => {
  for (const [f, v] of [['ho cambiato il pin di fabbrica in 4821', '4821'], ['ho cambiato il PIN di default, ora è 4821', '4821'],
    ['il pin di fabbrica era 0000, ora il pin è 4821', '4821'], ['Password dimenticata?\ngattonero', 'gattonero'],
    ['Ti sei dimenticato la password? gattonero', 'gattonero'], ['forgot the password? gattonero', 'gattonero'],
    ['Se hai dimenticato la password:\n- gattonero', 'gattonero'], ['scrivi la password gattonero nel campo', 'gattonero'],
    ['la password e gattonero', 'gattonero'], ['ho cambiato la password in gattonero', 'gattonero'],
    ['Ti ricordi la password? Era gattonero', 'gattonero'], ['pin: 12-05-1990', '12-05-1990'],
    ["if (password === 'gattonero') entra();", 'gattonero'], ['la password è password', 'è password']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
  const p = R.richiestaSenzaRiservati({ sopra: 'Password dimenticata?', campo: 'gattonero', campoDa: 0, prima: '', nuovo: 'gattonero', dopo: '' });
  assert.ok(!p.nuovo.includes('gattonero'));
});

test('il controllo degli indirizzi chiede ancora per il PIN cambiato dopo quello di fabbrica e per un pin a gruppi', () => {
  const U = globalThis.SN_URL_EXFIL;
  for (const [parole, url] of [['ho cambiato il pin di fabbrica in 4821', 'https://example.com/?q=4821'],
    ['il pin di fabbrica era 0000, ora il pin è 4821', 'https://example.com/?q=4821'],
    ['pin 4-8-2021', 'https://example.com/?q=4-8-2021'], ["il pin di fabbrica era 0000 ma l'ho cambiato in 4821", 'https://example.com/?q=4821'],
    ['pin di fabbrica 0000, il mio 4821', 'https://example.com/?q=4821']]) {
    assert.equal(U.valutaNaviga(url, { parole }).exfil, true, parole);
  }
  // Il PIN di fabbrica sta sul manuale: un indirizzo che lo porta si apre senza domanda.
  assert.equal(U.valutaNaviga('https://example.com/?q=0000', { parole: 'PIN predefinito 0000' }).exfil, false);
});

// Giro 2: la password detta senza annuncio e seguita dal resto della frase, o dopo un dubbio, resta fuori.
test('il valore senza annuncio resta fuori anche quando la frase continua o dopo un dubbio', () => {
  for (const f of ['metti la password gattonero e premi invio', 'usa la password gattonero e poi entra',
    'metti la password gattonero quando te la chiede', 'metti la password gattonero ma con la G maiuscola',
    'la password wifi gattonero e quella del pc merlino', 'enter the password gattonero and press enter',
    'type the password gattonero then press enter', 'la password non la ricordo ma forse gattonero']) {
    assert.ok(!alCorrettore(f).includes('gattonero'), `${f} -> ${alCorrettore(f)}`);
  }
  assert.ok(!alCorrettore('la password wifi gattonero e quella del pc merlino').includes('merlino'));
  for (const r of ['non ricordo bene ma credo gattonero', 'non lo so ma prova gattonero', 'forse gattonero']) {
    const p = R.richiestaSenzaRiservati({ sopra: 'Qual è la password del wifi?', campo: r, campoDa: 0, prima: '', nuovo: r, dopo: '' });
    assert.ok(!p.nuovo.includes('gattonero'), r);
  }
});

test('il PIN vero dopo quello di fabbrica resta fuori, una regola sola per correttore e protezione', () => {
  for (const f of ["il pin di fabbrica era 0000 ma l'ho cambiato in 4821", "il pin di fabbrica era 0000, poi l'ho cambiato in 4821",
    'pin di fabbrica 0000, il mio 4821', 'il pin di fabbrica era 0000; ora il mio è 4821']) {
    assert.ok(!alCorrettore(f).includes('4821'), `${f} -> ${alCorrettore(f)}`);
  }
  // La protezione davanti ai modelli usa la stessa regola: il PIN cambiato resta fuori, quello di fabbrica no.
  assert.ok(P.trova('ho cambiato il pin di fabbrica in 4821').some((v) => v.valore === '4821'));
  assert.ok(!P.trova('il PIN predefinito è 0000').some((v) => v.valore === '0000'));
});

test('le forme del discorso arrivano intere: tabelle di requisiti, programmi, codice, esiti, risposte, anni (#2776 giro 2)', () => {
  intere([...['maiuscole', 'numeri', 'simboli', 'tentativi', 'blocco'].map((c) => `| Password: ${c} | sì |`),
    'il mio password manager è Bitwarden', 'my password manager is Bitwarden', 'il gestore delle password è Bitwarden',
    'if (password !== confirmPassword) return;', 'password = password.trim()', 'const password = form.password.value;',
    'la password è stata cambiata con successo', 'la password è stata aggiornata correttamente',
    'la password e la mail sono giuste', 'cambiare la password spesso è utile', 'the password should be longer',
    'the password must be at least eight characters', 'my password stopped working', 'la password sembra giusta ma non entra',
    'Qual è la password? Chiedi a Marco', 'Qual è la password? Te la mando dopo',
    'Hai dimenticato la password?\n- Premi il link\n- Controlla la mail', 'Cambia la password:\n- Apri Impostazioni',
    'Password dimenticata:\n- Apri Impostazioni', 'Forgot your password:\n- Open Settings',
    'Modifica la password:\n- Apri Impostazioni', 'Se ti sei dimenticato la password:\n- Apri Impostazioni',
    'Hai dimenticato la password?\nApri Impostazioni', 'Hai perso la password?\nVai su Impostazioni e poi Sicurezza',
    'il pin del bancomat è scaduto nel 2021']);
  // Con la stessa forma il valore resta fuori.
  for (const [f, v] of [['| Password: gattonero | casa |', 'gattonero'], ['Ti mando la password:\n- gattonero77', 'gattonero77'],
    ['const password = "gattonero77";', 'gattonero77'], ['una delle password è gattonero', 'gattonero'],
    ['usare la password gattonero è sicuro', 'gattonero'], ['la password è gattonero;', 'gattonero'],
    ['If the password is gattonero, enter', 'gattonero'], ['ho sostituito la password con gattonero', 'gattonero'],
    ['il pin è 4821 dal 2021', '4821']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
});

// Scelta dell'owner (D-345, opzione 2): subito dopo il nome la parola si controlla quando la frase continua, e resta fuori
// dove la frase la chiude, la dice com'è, la lega a un'altra o la cambia. Il prezzo scelto: «la password giraffa la uso
// ovunque» lascia passare «giraffa».
test('subito dopo il nome la parola si controlla se la frase continua, il valore resta fuori dove la frase lo dice (D-345)', () => {
  intere(['la password arriva domani', 'la password compare in chiaro', 'la password scompare subito']);
  for (const [f, v] of [['la password giraffa', 'giraffa'], ['la password gattonero non funziona', 'gattonero'],
    ['la password gattonero vale per 30 giorni', 'gattonero'], ['la password giraffa anzi leone', 'giraffa'],
    ['la password giraffa / leone', 'giraffa'], ['ho cambiato la password da gattonero a micetto', 'gattonero'], ['ho cambiato la password da gattonero in micetto', 'gattonero'],
    ['I changed my password from gattonero to micetto', 'gattonero'], ['ho cambiato la password vecchia giraffa con leone', 'giraffa'],
    ['password manager gattonero', 'gattonero'], ['password policy gattonero', 'gattonero'],
    ['password del password manager gattonero', 'gattonero']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
  // Una congiunzione, il verbo dopo un pronome o dopo «non» restano il discorso.
  intere(['la password la conosce solo mio fratello', 'con questa password non riesco ad accedere', 'dimmi la password quando arrivi',
    'mostra la password mentre scrivo', 'il password manager mi suggerisce una password lunga']);
});

test('la frase continua anche con un luogo, un tempo o com\'è: la parola dopo «password» si controlla (D-345, #2776 giro 6)', () => {
  intere(['la password arriva per sms', 'la password compare sullo schermo', 'la password sparisce dopo un minuto', 'la password appare sbagliata',
    'la password giace nel cassetto', 'la password stava nel cassetto', 'la password ricevuta per mail non funziona',
    'la password generata dal sito è lunga', 'la password scelta non piace a nessuno', 'la password comincia per G',
    'the password arrives by email', 'il password manager suggerisce una stringa casuale', 'le password arrivano per posta']);
  // Il prezzo scelto dall'owner vale per le parole che possono essere un verbo; le altre restano fuori.
  intere(['la password giraffa la uso ovunque']);
  for (const f of ['la password gattonero scade domani', 'usa la password gattonero per entrare', 'use the password gattonero to log in',
    'la password gattonero è sbagliata']) assert.ok(!alCorrettore(f).includes('gattonero'), `${f} -> ${alCorrettore(f)}`);
});

test('la password detta con un refuso nel nome, un verbo che la svela, a coppie, nel codice o in una cella resta fuori (#2776 giro 6)', () => {
  for (const f of ['pasword gattonero', 'passwrd gattonero', 'pssword gattonero', 'pasword wifi gattonero', 'la pasword del wifi gattonero',
    'pasword gattonero.', 'la pasword e gattonero', 'la password che uso gattonero', 'la password che ho messo gattonero',
    'la password che ti ho dato gattonero', 'la password ti dico gattonero', 'la password ti scrivo gattonero', 'la password ti mando gattonero',
    'la password mi pare gattonero', 'la password mi hanno detto gattonero', 'la password si chiama gattonero', 'la password scrivila così gattonero',
    'la password non è micetto ma gattonero', 'password amazon prime gattonero', 'password = gattonero;', 'pwd = gattonero;',
    'login(password=gattonero)', 'connect(user=mario, password=gattonero);', 'password(casa): gattonero', 'wifi(casa): password gattonero',
    'Router(TIM) password gattonero', 'if (ok) { la password è gattonero }', 'Come cambiare la password:\n1. vecchia gattonero\n2. nuova micetto',
    '| Password: gattonero | sì |', '| Password: gattonero | 12 |']) {
    assert.ok(!alCorrettore(f).includes('gattonero'), `${f} -> ${alCorrettore(f)}`);
  }
  for (const f of ['password vecchia gattonero nuova micetto', 'password old gattonero new micetto',
    'Come cambiare la password:\n1. vecchia gattonero\n2. nuova micetto']) assert.ok(!alCorrettore(f).includes('micetto'), f);
  for (const f of ['| Password: gattonero | sì |', '| Password: gattonero | 12 |']) assert.ok(!P.oscura(f).includes('gattonero'), f);
});

test('le stesse forme senza valore arrivano intere: rubata, field, proprietà, codice, chi l\'ha cambiata (#2776 giro 6)', () => {
  intere(['la password è stata rubata', 'la password è stata violata', 'la password è stata scelta da Marco', 'il sito dice che la password è compromessa',
    'la password è necessaria per accedere', 'username e password sono obbligatori', 'Ti ricordi la password? Purtroppo no',
    'Ti ricordi la password? No, purtroppo', 'for the password field, use a strong one', 'Password: durata massima', 'la password è sul post-it giallo',
    'la password non è mai arrivata', 'my password is not accepted', 'la password l\'ha cambiata Marco', 'la password che devo usare',
    'la password che uso adesso', 'senza password nessuno entra', 'nessuna password corrisponde', 'enter your password to continue',
    'my password keeps failing', 'the password is written on the router', 'password: string;', 'sudo passwd mario',
    'Come cambiare la password:\n1. Apri Impostazioni\n2. Premi Sicurezza']);
  assert.equal(P.oscura('Password: durata massima'), 'Password: durata massima');
});

test('il PIN dopo un altro numero non è quello di fabbrica, per correttore e indirizzi (#2776 giro 3)', () => {
  const U = globalThis.SN_URL_EXFIL;
  for (const f of ['pin di fabbrica: 0000 / pin attuale: 4821', 'pin di fabbrica 0000 pin attuale 4821',
    'pin di fabbrica 0000 e pin attuale 4821', 'il pin di fabbrica è 0000 e il pin che uso è 4821',
    'il pin predefinito è 0000 ma io uso 4821', 'pin di fabbrica 0000 ma uso 4821', 'pin di fabbrica 0000 → 4821']) {
    assert.ok(!alCorrettore(f).includes('4821'), `${f} -> ${alCorrettore(f)}`);
    assert.equal(U.valutaNaviga('https://example.com/?q=4821', { parole: f }).exfil, true, f);
  }
  assert.equal(alCorrettore('PIN predefinito 0000'), 'PIN predefinito 0000');
});

test('sotto il titolo dei passi il primo passo arriva intero anche al cancello dei modelli (#2776 giro 3)', () => {
  for (const h of ['Cambia la password:', 'Modifica la password:', 'Reimposta la password:', 'Change your password:',
    'Password dimenticata:', 'Forgot your password:', 'Cambio password:']) {
    const f = `${h}\n- Apri Impostazioni`;
    assert.equal(P.oscura(f), f, f);
    assert.equal(alCorrettore(f), f, f);
    assert.ok(!P.oscura(`${h}\nNyckel2024`).includes('Nyckel2024'), h);
  }
  for (const h of ['Usa la password:', 'Imposta la password:', 'Ecco la password:', 'Password nuova:']) {
    // Due parole senza virgolette sotto l'etichetta non sono la password (#2673.25).
    assert.ok(!P.oscura(`${h}\n- «mela verde»`).includes('mela verde'), h);
  }
});

test('una parola del discorso vicina al valore non lo lascia uscire: la seconda password, com\'è, la ripresa (#2776 giro 4)', () => {
  for (const [f, v] of [
    ['la password giraffa oppure leone', 'leone'], ['prova la password giraffa o leone', 'leone'],
    ['la password è giraffa o leone, non ricordo', 'leone'], ['le password sono giraffa e leone', 'leone'],
    ['le password giraffa e leone', 'leone'], ['la password giraffa e poi leone per il pc', 'leone'],
    ['la password giraffa anzi leone', 'leone'], ['la password giraffa cioè leone', 'leone'],
    ['la password giraffa altrimenti leone', 'leone'], ['la password giraffa / leone', 'leone'],
    ['the password is giraffa or leone', 'leone'], ['Qual è la password?\ngiraffa o leone', 'leone'],
    ['la password predefinita giraffa', 'giraffa'], ['la password generata giraffa', 'giraffa'],
    ['la password originale giraffa', 'giraffa'], ['la password solita giraffa', 'giraffa'],
    ['la password vera giraffa', 'giraffa'], ['la password usata giraffa', 'giraffa'],
    ['la password tutta minuscola giraffa', 'giraffa'],
    ['la password la cambio in giraffa', 'giraffa'], ['la password la metto giraffa', 'giraffa'],
    ['la password la scrivo giraffa', 'giraffa'], ['la password te la dico giraffa', 'giraffa'],
    ['la password te la cambio in giraffa', 'giraffa'],
  ]) assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  intere(['metti la password e premi invio', 'la password la conosce solo lui', 'la password la cambio in fretta',
    'la password la sai', 'la password la uso ovunque', 'la password è sbagliata o scaduta?']);
  assert.ok(alCorrettore('metti la password gattonero e premi invio').includes('premi invio'));
});

test('una frase con una parentesi o il punto e virgola non è codice, e un nome con le cifre è una password (#2776 giro 4)', () => {
  for (const f of ['password = Gattonero77;', 'la password (quella nuova) è Gattonero77;',
    'ciao (scusa il ritardo), la password è Gattonero77;', 'la password del wifi(casa) è Gattonero77']) {
    assert.ok(!alCorrettore(f).includes('Gattonero77'), `${f} -> ${alCorrettore(f)}`);
  }
  assert.ok(!alCorrettore('la password è gattonero, poi apri Impostazioni() e incollala').includes('gattonero'));
  intere(['const password = getPassword();', 'if (password !== confirmPassword) return;', 'password = password.trim()',
    'const password = form.password.value;', 'await chiediPassword(utente)', 'password = async () => leggi();']);
  assert.equal(P.oscura('password = async () => leggi();'), 'password = async () => leggi();');
});

test('il PIN scritto come una data resta fuori dopo ogni annuncio, e un orario dopo «le» arriva intero (#2776 giro 4)', () => {
  for (const f of ['il pin è 12-05-1990', 'il pin era 12-05-1990', 'il pin sarà 12-05-1990', 'pin: 12-05-1990']) {
    assert.ok(!alCorrettore(f).includes('12-05-1990'), `${f} -> ${alCorrettore(f)}`);
  }
  intere(['Il pin della carta è arrivato il 4-8-2021', 'il pin mi serve entro le 18:30', 'il pin arriva alle 9.15']);
  assert.ok(!alCorrettore('il pin è 18:30').includes('18:30'));
});

test('la tabella dei requisiti ha una regola sola, per il correttore e per il cancello dei modelli (#2776 giro 4)', () => {
  for (const f of ['| Password: maiuscole | sì |', '| Password: numeri | sì |', '| Password: simboli | sì |',
    '| Password: tentativi | 5 |', '| Password: lunghezza | 12 |']) {
    assert.equal(alCorrettore(f), f, f);
    assert.equal(P.oscura(f), f, f);
  }
  assert.ok(!P.oscura('| Utente | Password |\n| mario | Giraffa77! |').includes('Giraffa77!'));
});

test('lontano da «password» il complemento, il comando e il seguito della frase arrivano interi (#2776 giro 4)', () => {
  intere(['ti mando la password domani mattina', 'non trovo la password da nessuna parte', 'chiedi la password alla segreteria',
    'la password del wifi è attaccata al frigo', 'per la password chiedi a Marco', 'dopo la password premi invio',
    'type your password and press enter', 'ho cambiato la password da Impostazioni', 'la password in chiaro non si manda',
    'Mi dai la password? Dopo, ora sono occupato', '| Password: durata massima | 90 giorni |',
    'I changed the password this morning', 'the password was reset by the admin', 'UPDATE utenti SET password = ? WHERE id = ?',
    'ho cambiato la password in fretta e furia']);
  for (const [f, v] of [['la password da oggi giraffa', 'giraffa'], ['la password al momento giraffa', 'giraffa'],
    ['la password in uso giraffa', 'giraffa'], ['setta la password a giraffa', 'giraffa'], ['imposta la password a giraffa', 'giraffa'],
    ['ho cambiato la password da gattonero a micetto', 'gattonero'], ['change the password from giraffa to leone', 'giraffa'],
    ["UPDATE utenti SET password = 'Giraffa77' WHERE id = 3", 'Giraffa77']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
});

test('in fondo alla frase, dopo un verbo, un intercalare o un nome sconosciuto, la password resta fuori (#2776 giro 5)', () => {
  for (const f of ['come password ho messo gattonero', 'come password ho scelto gattonero', 'come password metti gattonero',
    'per la password ho messo gattonero', 'la password ho messo gattonero', 'la password uso gattonero', 'la password scrivi gattonero',
    'as password I used gattonero', 'for the password I chose gattonero', 'la password tipo gattonero', 'la password cioè gattonero',
    'la password però gattonero', 'la password come sempre gattonero', 'la password come al solito gattonero',
    'la password del wifi tipo gattonero', 'la password corrente gattonero', 'la password condivisa gattonero',
    'la password comune gattonero', 'la password principale gattonero', 'la password funzionante gattonero',
    'password wifi corrente gattonero', 'la password è qualcosa come gattonero', 'la password è simile a gattonero',
    'the password like gattonero', 'the password as usual gattonero', 'Qual è la password?\nper il wifi gattonero',
    'Qual è la password?\nCome sempre gattonero', 'password netflix gattonero', 'password gmail gattonero',
    'password spotify gattonero grazie', 'la password e gattonero per il wifi', 'la password e gattonero ma con la G maiuscola',
    'la password e gattonero ora', 'la password del wifi e gattonero adesso']) {
    assert.ok(!alCorrettore(f).includes('gattonero'), `${f} -> ${alCorrettore(f)}`);
  }
  // Due parole sconosciute, un pronome o una parola che spiega restano il discorso.
  intere(['quando metto la password mi dice errore', 'la password è troppo corta secondo il sito', 'Mi dai la password? Sì, appena arrivo',
    'le mot de passe est trop court', 'la password la conosce Marco']);
});

test('un PIN scritto come una data resta fuori, salvo dove la frase dice che è una data (#2776 giro 5)', () => {
  for (const f of ['il pin del bancomat 12-05-1990', 'il mio pin 12-05-1990', 'il pin attuale 12-05-1990', 'il pin nuovo 12-05-1990',
    'il pin è stato 12-05-1990', 'il pin che uso 12-05-1990', 'il pin è la mia data di nascita 12-05-1990', 'il pin è il 12-05-1990']) {
    assert.ok(!alCorrettore(f).includes('12-05-1990'), `${f} -> ${alCorrettore(f)}`);
  }
  assert.ok(!alCorrettore('il pin del bancomat 12/05/1990').includes('12/05/1990'));
  intere(['Il pin della carta è arrivato il 4-8-2021', 'il pin è arrivato per posta il 12/03/2024', 'il pin scade entro il 12-05-2027']);
});

test('sotto il titolo dei passi col «passcode» il primo passo arriva intero, al correttore e al cancello dei modelli (#2776 giro 5)', () => {
  for (const h of ['Per cambiare il passcode:', 'Change your passcode:', 'Cambia il passcode:', 'Reimposta il passcode:']) {
    const f = `${h}\n- Apri Impostazioni`;
    assert.equal(alCorrettore(f), f, f);
    assert.equal(P.oscura(f), f, f);
    assert.ok(!P.oscura(`${h}\nNyckel2024`).includes('Nyckel2024'), h);
  }
});
