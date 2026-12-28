// Che dato salvato chiede un campo, come si scrive lì dentro, e il CSV che gli altri browser esportano (#1762).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/campoAccesso.js');
const K = require('../../src/shared/campoCredenziali.js');
const CSV = require('../../src/shared/csvPassword.js');

const campo = (c) => ({ tag: 'INPUT', type: 'text', autocomplete: '', name: '', id: '', placeholder: '', ariaLabel: '', label: '', disabled: false, readOnly: false, ...c });
const tipo = (c) => K.tipoDi(campo(c), 'esempio.it').tipo;
const modulo = (...l) => K.delModulo(l.map((c) => K.tipoDi(campo(c), 'esempio.it')));

test('il tipo di un campo da autocomplete, nome ed etichetta, in più lingue', () => {
  for (const [c, atteso] of [
    [{ type: 'password' }, 'password'],
    [{ type: 'password', autocomplete: 'new-password' }, 'nuova-password'],
    [{ type: 'password', name: 'confirmPassword' }, 'nuova-password'],
    [{ type: 'password', label: 'Ripeti la password' }, 'nuova-password'],
    [{ name: 'username' }, 'utente'], [{ type: 'email' }, 'email'],
    [{ autocomplete: 'shipping street-address', tag: 'TEXTAREA' }, 'indirizzo.via'],
    [{ autocomplete: 'section-a billing country', tag: 'SELECT' }, 'indirizzo.paese'],
    [{ label: 'Città' }, 'indirizzo.citta'], [{ name: 'postalCode' }, 'indirizzo.cap'], [{ label: 'Straße' }, 'indirizzo.via'],
    [{ name: 'address2' }, 'indirizzo.via2'], [{ label: 'Prénom' }, 'indirizzo.nome'], [{ type: 'tel', name: 'phone' }, 'indirizzo.telefono'],
    [{ autocomplete: 'cc-number', type: 'tel' }, 'carta.numero'], [{ name: 'cardNumber' }, 'carta.numero'],
    [{ label: 'Scadenza (MM/AA)' }, 'carta.scadenza'], [{ name: 'exp_month', tag: 'SELECT' }, 'carta.mese'], [{ name: 'cc-exp-year' }, 'carta.anno'],
    [{ label: 'Titolare della carta' }, 'carta.nome'],
  ]) assert.equal(tipo(c), atteso, JSON.stringify(c));
});

test('codici, ricerche e campi spenti non chiedono niente: il codice della carta non è mai un tipo', () => {
  for (const c of [
    { autocomplete: 'one-time-code' }, { autocomplete: 'cc-csc', type: 'password' }, { name: 'cvv', type: 'password' }, { name: 'cvc' },
    { label: 'Codice di sicurezza' }, { type: 'search', name: 'city' }, { name: 'coupon' }, { label: 'Codice fiscale' },
    { type: 'password', disabled: true }, { type: 'checkbox', name: 'address' }, { name: 'commento' }, { tag: 'DIV', name: 'city' },
  ]) assert.equal(tipo(c), '', JSON.stringify(c));
});

test('un nome o una via incerti contano solo in un modulo di quel genere', () => {
  assert.deepEqual(modulo({ name: 'name' }, { type: 'email' }, { name: 'comment', tag: 'TEXTAREA' }), ['', 'email', '']);
  assert.deepEqual(modulo({ name: 'name' }, { type: 'email' }, { name: 'address' }, { name: 'city' }, { name: 'zip' }),
    ['indirizzo.completo', 'indirizzo.email', 'indirizzo.via', 'indirizzo.citta', 'indirizzo.cap']);
  assert.deepEqual(modulo({ name: 'cardnumber' }, { label: 'Scadenza' }, { name: 'cvc' }, { name: 'name' }), ['carta.numero', 'carta.scadenza', '', 'carta.nome']);
  assert.deepEqual(modulo({ label: 'Scadenza' }, { name: 'titolo' }), ['', ''], 'la scadenza di un lavoro non è di una carta');
  assert.deepEqual(modulo({ autocomplete: 'address-level2' }), ['indirizzo.citta'], 'dichiarato dal sito basta da solo');
});

test('la scadenza si scrive come la vuole il campo, e si legge da come l\'ha scritta l\'utente', () => {
  const carta = { numero: '4242424242424242', nome: 'A B', mese: 7, anno: 2029 };
  const scritta = (c) => K.valoriPer('carta.scadenza', carta, K.formaScadenza(c))[0];
  assert.equal(scritta({}), '07/29');
  assert.equal(scritta({ placeholder: 'MM/AAAA' }), '07/2029');
  assert.equal(scritta({ maxLength: 7 }), '07/2029');
  assert.equal(scritta({ maxLength: 4 }), '0729');
  assert.equal(scritta({ type: 'month' }), '2029-07');
  assert.ok(K.valoriPer('carta.mese', carta).includes('luglio'));
  assert.deepEqual(K.valoriPer('carta.anno', carta), ['2029', '29']);
  for (const v of ['07/29', '7/2029', '07 / 29', '0729', '072029', '2029-07']) assert.deepEqual(K.leggiScadenza(v), { mese: 7, anno: 2029 }, v);
  for (const v of ['', '13/29', '7', 'ciao', '00/29']) assert.equal(K.leggiScadenza(v), null, v);
});

test('indirizzo: nome intero, paese a parole o in sigla, niente per ciò che manca', () => {
  const casa = { nome: 'Anna', cognome: 'Bianchi', paese: 'Italia', citta: 'Torino' };
  assert.deepEqual(K.valoriPer('indirizzo.completo', casa), ['Anna Bianchi']);
  const p = K.valoriPer('indirizzo.paese', casa);
  assert.equal(p[0], 'Italia');
  assert.ok(p.includes('IT') && p.includes('Italy'));
  assert.deepEqual(K.valoriPer('indirizzo.cap', casa), []);
  assert.deepEqual(K.valoriPer('password', { password: 'x' }), [], 'la password non passa di qui');
});

test('il CSV di Chrome: virgolette, a capo e virgole nella password, righe di app contate a parte', () => {
  const r = CSV.leggi('\uFEFFname,url,username,password,note\r\nEsempio,https://esempio.it/login,mario,"a,""b""\nc",nota\r\n'
    + 'App,android://hash@com.app/,x,y,\r\nVuota,https://b.it/,z,,\r\nPorta,http://c.it:8080/a,,p4,\r\n');
  assert.deepEqual(r.voci, [
    { origine: 'https://esempio.it', utente: 'mario', password: 'a,"b"\nc', note: 'nota' },
    { origine: 'http://c.it:8080', utente: '', password: 'p4', note: '' },
  ]);
  assert.deepEqual(r.scartate, { senzaSito: 1, senzaPassword: 1 });
});

test('il CSV di altri browser si riconosce dai nomi delle colonne; un altro file si rifiuta', () => {
  assert.equal(CSV.leggi('"url","username","password","httpRealm"\n"https://a.it","u","p",""').voci[0].utente, 'u');
  assert.equal(CSV.leggi('Title,URL,Username,Password,Notes,OTPAuth\nA,https://a.it/,u,p,,').voci[0].origine, 'https://a.it');
  assert.equal(CSV.leggi('url;username;password\nesempio.it;u;p').voci[0].origine, 'https://esempio.it');
  for (const t of ['', 'ciao', 'nome,cognome\na,b', '\u0000\u0001']) assert.equal(CSV.leggi(t).ok, false, JSON.stringify(t));
});

test('le origini: solo http e https, mai un indirizzo inventato', () => {
  assert.equal(CSV.origineDi('Esempio.IT/login'), 'https://esempio.it');
  for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'filo://password/', 'due parole', '', 'https://', 'facebook']) assert.equal(CSV.origineDi(u), '', u);
  for (const [u, o] of [['http://nas', 'http://nas'], ['localhost', 'https://localhost'], ['nas:8080', 'https://nas:8080']]) assert.equal(CSV.origineDi(u), o, u);
});

test('il nome di un sito dice per quale indirizzo vale: il www e il http restano', () => {
  assert.deepEqual(['https://facebook.com', 'https://www.facebook.com', 'http://esempio.it'].map(CSV.nomeDelSito), ['facebook.com', 'www.facebook.com', 'http://esempio.it']);
});

test('un numero di carta vero e il suo circuito, con la regola che copre le carte verso i modelli', () => {
  assert.equal(K.cartaVera('4242 4242 4242 4242'), true);
  assert.equal(K.cartaVera('4242 4242 4242 4241'), false);
  assert.equal(K.cartaVera('0000000000000000'), false);
  assert.equal(K.cartaVera('424242424242'), false, 'dodici cifre buone per la somma, ma una Visa ne ha di più');
  assert.deepEqual(['4242', '5555', '378282', '2720', '3530', '9999'].map(K.circuito), ['Visa', 'Mastercard', 'American Express', 'Mastercard', 'JCB', 'Carta']);
});

test('il campo di testo prima della password è il nome utente anche se il sito lo chiama in un altro modo, o in nessuno', () => {
  const PW = { type: 'password' };
  for (const c of [{ label: 'Codice fiscale' }, { name: 'codiceCliente' }, { label: 'Numero di telefono', type: 'tel' }, { label: 'Matricola' }, { name: 'account' },
    { label: 'Codice titolare' }, { label: 'Codice di accesso' }, {}, { name: 'ctl00_txt1' }, { autocomplete: 'tel', type: 'tel' }]) {
    assert.deepEqual(modulo(c, PW), ['identificativo', 'password'], JSON.stringify(c));
  }
  assert.deepEqual(modulo({ label: 'Codice utente' }, { label: 'Codice azienda' }, PW)[0], 'identificativo', 'chi è conta più di dove sta');
  assert.deepEqual(modulo({ name: 'username' }, { label: 'Dominio' }, PW), ['utente', '', 'password']);
  assert.deepEqual(modulo({ name: 'coupon' }, PW), ['', 'password']);
  assert.deepEqual(modulo({ label: 'Codice di verifica' }, PW), ['', 'password'], 'un codice usa e getta non è un nome');
  // Il primo di due passi: da solo, e solo se il suo nome dice un'identità.
  assert.deepEqual(modulo({ label: 'Codice fiscale' }), ['identificativo']);
  assert.deepEqual(modulo({ name: 'domanda' }), ['']);
  assert.deepEqual(modulo({ label: 'Codice fiscale' }, { label: 'Data di nascita' }), ['', '']);
});

test('la parola che raggruppa i campi di un modulo non decide da sola che dato chiedono', () => {
  const E = { nome: 'Nome', cognome: 'Cognome', completo: 'Nome e cognome', azienda: 'Azienda', telefono: 'Telefono', via: 'Indirizzo', cap: 'CAP', citta: 'Città', provincia: 'Provincia' };
  const NOMI = {
    'order[address][…]': ['first_name', 'last_name', 'full_name', 'company', 'phone', 'line1', 'zip', 'city', 'state'],
    'shippingAddress.…': ['firstName', 'lastName', 'fullName', 'company', 'phone', 'street', 'zipCode', 'city', 'state'],
    'indirizzo_…': ['nome', 'cognome', 'nominativo', 'azienda', 'telefono', 'via', 'cap', 'citta', 'provincia'],
    'enterAddress…': ['FirstName', 'LastName', 'FullName', 'Company', 'PhoneNumber', 'Line1', 'PostalCode', 'City', 'StateOrRegion'],
  };
  for (const [forma, l] of Object.entries(NOMI)) {
    Object.entries(E).forEach(([k, label], i) => {
      const name = forma.replace('…', l[i]);
      if (k !== 'nome' || !/_…/.test(forma)) assert.equal(tipo({ name, label }), `indirizzo.${k}`, `${label} ${name}`);
      if (l[i] !== 'nome' && l[i] !== 'nominativo' && !/^enter/.test(name)) assert.equal(tipo({ name }), `indirizzo.${k}`, name);
    });
  }
  assert.deepEqual(modulo(...['nome', 'cognome', 'via', 'cap'].map((k) => ({ name: `indirizzo_${k}`, label: E[k] }))), ['nome', 'cognome', 'via', 'cap'].map((k) => `indirizzo.${k}`));
});

test('l’etichetta conta più del nome interno, e una spiegazione fra parentesi non cambia il campo', () => {
  for (const [c, atteso] of [
    [{ label: 'Indirizzo', name: 'company[address]' }, 'via'], [{ label: 'Indirizzo azienda' }, 'via'], [{ label: 'Company', name: 'address[company]' }, 'azienda'],
    [{ label: 'Nome', name: 'company_contact_name' }, 'completo'], [{ label: 'Nome della ditta' }, 'azienda'], [{ label: 'Nome del referente' }, 'completo'],
    [{ label: 'Indirizzo, CAP e città', name: 'address' }, 'via'], [{ label: 'Indirizzo (via, piazza, numero)' }, 'via'], [{ label: 'Telefono (con prefisso)' }, 'telefono'],
    [{ label: 'Nome (come sul documento)' }, 'completo'], [{ label: 'Address', name: 'address_2' }, 'via2'], [{ label: 'Indirizzo', name: 'mobile_address' }, 'via'],
    [{ label: 'Country/Region', name: 'countryCode' }, 'paese'], [{ label: 'PLZ / Ort', name: 'ort' }, 'citta'], [{ label: 'PLZ / Ort', name: 'plz' }, 'cap'],
    [{ placeholder: 'Il tuo nome' }, 'completo'], [{ label: 'Comune di residenza' }, 'citta'], [{ label: 'Indirizzo di spedizione' }, 'via'],
  ]) assert.equal(tipo(c), `indirizzo.${atteso}`, JSON.stringify(c));
});

test('un nome, un indirizzo o un posto di un’altra cosa non sono quelli dell’utente', () => {
  for (const c of [{ label: 'Indirizzo IP' }, { label: 'Indirizzo web' }, { label: 'MAC address' }, { name: 'site_address' }, { label: 'Indirizzo PEC' }, { label: 'Nome del progetto' },
    { label: 'Nome del file', name: 'name' }, { label: 'Nome della lista', name: 'list_name' }, { name: 'post_name' }, { label: 'Nome del cane' }, { label: 'Event name' }, { name: 'address_type' },
    { label: 'Comune di nascita' }, { label: 'Provincia di nascita', name: 'provincia' }, { label: 'Comune', name: 'comune_nascita' }, { label: 'Country of birth' }, { label: 'Città di partenza' },
    { label: 'Provincia di rilascio' }, { label: 'Cognome della madre' }, { name: 'phone_country' }, { label: 'Prefisso', name: 'phone_prefix' }]) assert.equal(tipo(c), '', JSON.stringify(c));
  assert.deepEqual(modulo({ label: 'Comune di nascita' }, { label: 'Provincia di nascita' }, { label: 'Indirizzo di residenza' }, { label: 'CAP' }, { label: 'Comune di residenza' }, { label: 'Provincia di residenza' }),
    ['', '', 'indirizzo.via', 'indirizzo.cap', 'indirizzo.citta', 'indirizzo.provincia']);
  assert.deepEqual(modulo({ label: 'Comune di nascita' }, { type: 'password' }), ['', 'password'], 'dove è nato non è il nome utente');
});

test('chi salva le password e chi le tiene lontane dai modelli le riconoscono dagli stessi nomi', () => {
  const { SN_CAMPI_SEGRETI: S } = globalThis;
  const C = S.crea({ document: { querySelectorAll: () => [], getElementById: () => null }, getComputedStyle: () => ({}) }, () => false, { etichette: S.etichette() });
  const riservato = (name) => C.campoSegreto({ nodeType: 1, tagName: 'INPUT', value: 'x', type: 'text', labels: [], name, getAttribute: (a) => (a === 'name' ? name : null) });
  for (const name of ['password', 'pass', 'user_pass', 'userPassword', 'passcode', 'pass_code', 'passwd', 'login_pwd', 'passphrase', 'kennwort', 'contraseña', 'senha', 'wachtwoord', 'пароль', '密码']) {
    assert.equal(tipo({ name }), 'password', name);
    assert.equal(riservato(name), true, name);
  }
  for (const c of [{ label: 'Ski pass' }, { label: 'Numero pass' }, { name: 'password_email' }, { name: 'passo' }, { label: 'Passeggero' }]) assert.notEqual(tipo(c), 'password', JSON.stringify(c));
});

test('una password mostrata in chiaro dal sito resta una password', () => {
  for (const c of [{ autocomplete: 'current-password' }, { name: 'password' }, { id: 'loginPassword' }, { label: 'Kennwort' }, { name: 'x1', eraPassword: true }]) assert.equal(tipo(c), 'password', JSON.stringify(c));
  assert.equal(tipo({ name: 'nuova_password' }), 'nuova-password');
  for (const c of [{ label: 'Suggerimento per la password' }, { label: 'Email per recuperare la password', name: 'email' }, { name: 'cvv', eraPassword: true }]) assert.notEqual(tipo(c), 'password', JSON.stringify(c));
});

test('un codice coperto dai puntini non è la password del sito, in nessuna lingua dell’elenco condiviso', () => {
  for (const label of ['Código de seguridad', 'Code de sécurité', 'Cryptogramme', 'Sicherheitscode', 'Codice di verifica', 'Codice monouso', 'Kartenprüfnummer',
    'CVV', 'Verification code', 'Code reçu par SMS', 'Einmalpasswort']) assert.equal(tipo({ type: 'password', label }), '', label);
  assert.equal(tipo({ type: 'password', name: 'securityCode' }), '');
  for (const label of ['PIN', 'Codice PIN (5 cifre)', 'Password']) assert.equal(tipo({ type: 'password', label }), 'password', label);
});

test('con «Cognome» accanto «Nome» è solo il nome; «Nome e cognome» resta intero', () => {
  const resto = [{ label: 'Indirizzo' }, { label: 'CAP' }];
  assert.deepEqual(modulo({ label: 'Nome' }, { label: 'Cognome' }, ...resto).slice(0, 2), ['indirizzo.nome', 'indirizzo.cognome']);
  assert.equal(modulo({ label: 'Nome e cognome' }, ...resto)[0], 'indirizzo.completo');
  assert.equal(modulo({ label: 'Nome' }, ...resto)[0], 'indirizzo.completo');
});

test('il numero civico in un campo suo: si riconosce, entra nella via e ne esce', () => {
  const con = (c) => modulo({ label: 'Via' }, c, { label: 'CAP' })[1];
  for (const c of [{ label: 'Numero civico' }, { name: 'civico' }, { label: 'N.' }, { label: 'Hausnummer' }, { name: 'street_number' }]) assert.equal(con(c), 'indirizzo.civico', JSON.stringify(c));
  assert.equal(modulo({ label: 'Via e numero civico' }, { label: 'Città' }, { label: 'CAP' })[0], 'indirizzo.via');
  assert.notEqual(modulo({ label: 'Città' }, { label: 'Numero' }, { label: 'Via' }, { label: 'CAP' })[1], 'indirizzo.civico');
  assert.equal(K.conCivico('Via Roma', '128'), 'Via Roma 128');
  assert.equal(K.conCivico('Via Roma 128', '128'), 'Via Roma 128');
  for (const [via, strada, civico] of [['Via Roma 128', 'Via Roma', '128'], ['Via 4 Novembre 12/A', 'Via 4 Novembre', '12/A'], ['Via Roma, 12 bis', 'Via Roma', '12 bis'],
    ['Via Roma n. 7', 'Via Roma', '7'], ['10 rue de la Paix', 'rue de la Paix', '10'], ['Via 25 Aprile', 'Via 25 Aprile', undefined]]) {
    assert.deepEqual([K.valoriPer('indirizzo.via', { via }, 'via')[0], K.valoriPer('indirizzo.civico', { via })[0]], [strada, civico], via);
    assert.equal(K.valoriPer('indirizzo.via', { via })[0], via);
  }
});

test('la provincia italiana si trova in sigla, per nome e nei due modi insieme', () => {
  const p = K.valoriPer('indirizzo.provincia', { provincia: 'FC', paese: 'Italia' });
  assert.equal(p[0], 'FC');
  for (const v of ['Forlì-Cesena', 'Forlì-Cesena FC', 'FC Forlì-Cesena']) assert.ok(p.includes(v), v);
  assert.equal(K.valoriPer('indirizzo.provincia', { provincia: 'Reggio nell\'Emilia' }, 'sigla')[0], 'RE');
  assert.deepEqual(K.valoriPer('indirizzo.provincia', { provincia: 'CA', paese: 'Stati Uniti' }), ['CA'], 'la California non è Cagliari');
  assert.equal(K.valoriPer('indirizzo.paese', { paese: 'Italia' }, 'sigla')[0], 'IT');
});
