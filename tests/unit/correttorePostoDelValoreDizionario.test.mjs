// #2776 giro 6: il posto del valore letto col dizionario di Filo, come nell'app, i pezzi del campo e gli elenchi unici.
// Le stesse forme senza dizionario: correttorePostoDelValore.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');
const Motore = require('../../src/main/services/dizionarioMotore.js');

let motore = null;
const sbagliate = async (parole) => {
  motore = motore || await Motore.carica(['it-IT', 'en-US']);
  return motore.sbagliate(parole);
};
async function pezzi(prima, nuovo, altro = {}) {
  const payload = { prima, nuovo, dopo: '', campo: prima + nuovo, campoDa: 0, ...altro };
  const lessico = await R.lessicoPer(payload, { sbagliate, attesaMaxMs: 20000 });
  assert.ok(lessico || !/pass/i.test(prima + nuovo), 'il dizionario risponde');
  return R.richiestaSenzaRiservati(payload, { lessico });
}
const alCorrettore = async (campo) => (await pezzi('', campo)).nuovo;
const fuori = async (casi) => {
  for (const [f, ...valori] of casi) {
    const o = await alCorrettore(f);
    for (const v of valori) assert.ok(!o.includes(v), `${f} -> ${o}`);
  }
};
const intere = async (frasi) => { for (const f of frasi) assert.equal(await alCorrettore(f), f, f); };

test('la seconda password resta fuori anche dopo il complemento della prima', async () => {
  await fuori([
    ['le password sono gattonero per il pc e micetto per il wifi', 'gattonero', 'micetto'],
    ['la password è gattonero per il pc o micetto per il wifi', 'gattonero', 'micetto'],
    ['la password è micetto per il wifi e topolino per il pc', 'micetto', 'topolino'],
    ['le password sono gattonero (pc) e micetto (wifi)', 'gattonero', 'micetto'],
    ['le password sono gattonero e micetto e topolino', 'gattonero', 'micetto', 'topolino'],
    ['the password is sunshine for the pc and dragon for the wifi', 'sunshine', 'dragon'],
  ]);
});

test('dopo «è» una parola del discorso non lascia uscire la password in fondo', async () => {
  await fuori([
    ['la password è quindi gattonero', 'gattonero'], ['la password è poi micetto', 'micetto'],
    ['la password è allora micetto', 'micetto'], ['la password è con la maiuscola Gattonero', 'Gattonero'],
    ['la password è come il gatto gattonero', 'gattonero'], ['la password è che io sappia gattonero', 'gattonero'],
    ['the password is all lowercase gattonero', 'gattonero'], ['la password è solo Marco', 'Marco'],
    ['la password è solo Franco', 'Franco'], ['la password è senza accento leone', 'leone'],
    ['la password è scritta così leone', 'leone'], ['la password è quella vecchia micetto', 'micetto'],
    ['la password è Secondo', 'Secondo'], ['Qual è la password?\nsegreto', 'segreto'],
  ]);
});

test('una stagione o una festa al posto della password resta fuori, detta come tempo no', async () => {
  await fuori([
    ['password primavera', 'primavera'], ['la password del wifi primavera', 'primavera'], ['usa la password estate', 'estate'],
    ['utente mario password natale', 'natale'], ['la password è pasqua', 'pasqua'], ['my password is summer', 'summer'],
  ]);
  await intere(['ti mando la password a Natale', 'ho cambiato la password questa estate', 'I changed the password this summer']);
});

test('in una riga con la forma del codice la password senza virgolette resta fuori, i nomi no', async () => {
  await fuori([
    ['Server=db;User Id=sa;Password=mioCane;', 'mioCane'], ['DB_PASSWORD=mioCane;', 'mioCane'],
    ['MYSQL_PASSWORD=forza_roma;', 'forza_roma'], ['password = mio_cane;', 'mio_cane'], ['password = passerotto;', 'passerotto'],
    ['login(password=mioCane)', 'mioCane'], ['Accesso (utente mario, password gattonero);', 'gattonero'],
    ['Wifi ospiti (piano 2): utente ospite, password gattonero;', 'gattonero'], ['utente = mario; password gattonero;', 'gattonero'],
    ['password gattonero (minuscolo)', 'gattonero'], ['password gattonero - utente mario', 'gattonero'],
  ]);
  await intere(['const password = form.password.value;', 'if (password !== confirmPassword) return;', 'password: string;',
    'password: integer;', 'password: bytes;', 'private final String password;', "const [password, setPassword] = useState('');",
    '<input type="password" name="password" placeholder="Password">', '<input type="password" id="password" autocomplete="current-password">']);
});

test('una parola che il dizionario conosce, dopo altre parole del discorso, si controlla', async () => {
  await intere(['creare una password robusta richiede fantasia', 'una password lunga protegge meglio',
    'cambio password obbligatorio al primo accesso', 'La password è la data di nascita di mia madre.', 'La password è già stata usata.',
    'Password dimenticata? Scrivici.', 'password protected document', 'The password I sent you yesterday is no longer valid.',
    'Make sure the password is strong enough.', 'ho dimenticato la password del portale scolastico',
    'la password purtroppo è andata persa', 'enter your password below', 'La password è rimasta invariata.', 'La password è un problema.',
    'La password è più lunga del previsto.', 'La password è vostra.', 'gestione password aziendali', 'scadenza password imminente',
    'generatore di password casuali', 'Ho cambiato la password insieme a Marta', 'Send me the password for the shared folder.',
    'La password è il primo livello di difesa.', 'ho ricevuto il pin il 3 marzo 2024', 'il pin è valido fino al 2027']);
  // Le stesse forme quando la parola è la password.
  await fuori([['password palestra giraffa', 'giraffa'], ['la password ho messo giraffa', 'giraffa'], ['reset password giraffa', 'giraffa'],
    ['la password del cane diamante', 'diamante'], ['la password è diventata giraffa', 'giraffa'], ['password for netflix gattonero', 'gattonero'],
    ['il pin è 2024', '2024']]);
});

test('un pezzo del campo letto da solo non è una frase finita', async () => {
  for (const [prima, nuovo] of [['la password arriva ', 'per sms'], ['la password verrà ', 'inviata per email'],
    ['devo aggiornare la password entro ', 'venerdì'], ['Bitwarden è il password ', 'manager'], ['ho perso la password durante ', 'il trasloco']]) {
    const x = await pezzi(prima, nuovo, { candidati: [{ pezzo: prima.trim() }] });
    assert.equal(x.prima + x.nuovo, prima + nuovo);
    assert.equal(x.candidati[0].pezzo, prima.trim());
  }
  // Un numero sì: due pezzi incollati ne farebbero uno che non è più una carta. E la password divisa resta fuori.
  assert.ok(!(await pezzi('la password è ', 'gattonero')).nuovo.includes('gattonero'));
  assert.ok(!(await pezzi('la password è gatto', 'nero')).prima.includes('gatto'));
});

test('una domanda che chiede la password vale come richiesta anche con «quando», «come», «che ho perso»', async () => {
  await fuori([
    ['Quando mi mandi la password del wifi?\ncerto, gattonero', 'gattonero'], ['Come era la password?\ngattonero, tutto minuscolo', 'gattonero'],
    ['Mi ridai la password che ho perso?\ncerto, gattonero', 'gattonero'],
  ]);
  await intere(['Come hai cambiato la password?\nin fretta', 'Quando hai cambiato la password?\nieri sera, mi pare']);
  for (const f of ['Quando mi mandi il pin?\n4829', 'Come era il pin?\n4829', 'Mi ridai il pin che ho perso?\n4829']) {
    assert.ok(!P.oscura(f).includes('4829'), `pavimento: ${f}`);
    assert.ok(!(await R.richiestaSenzaRiservati({ prima: '', nuovo: f, dopo: '', campo: f, campoDa: 0 })).nuovo.includes('4829'), f);
  }
});

test('modali, alternative e requisiti: un elenco solo per le due letture', async () => {
  await intere(['le password dovrebbero essere lunghe', 'le password dovrebbero contenere un numero', 'le password potrebbero scadere',
    'the password could be wrong', 'the password might be wrong']);
  for (const lega of ['oppure', 'altrimenti', 'anzi', 'cioè', 'ovvero']) {
    await fuori([[`la password non va, prova gattonero ${lega} micetto`, 'gattonero', 'micetto']]);
  }
  for (const f of ['Password: tentativi massimi', 'Password: durata massima', 'Password: segni minimi', 'Password: caratteri ammessi']) {
    assert.equal(await alCorrettore(f), f, f);
    assert.equal(P.oscura(f), f, `pavimento: ${f}`);
  }
});
