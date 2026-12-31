// #3336: le colonne segrete di una tabella o di un CSV (anche la prima, anche PIN e OTP) e i nomi composti del CVV e del
// PIN non arrivano ai modelli da nessuno dei due cancelli; gli interruttori e le impostazioni sotto un nome da password sì.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/filoContesto.js');
const FC = globalThis.SN_FILO_CONTESTO;
const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

function via(testo, segreti) {
  for (const [nome, fuori] of [['cancello dei modelli', P.oscura(testo)], ['correttore', alCorrettore(testo)]]) {
    for (const s of segreti) assert.ok(!fuori.includes(s), `${nome}: ${testo} -> ${fuori}`);
  }
}
function resta(testo, valore) {
  for (const [nome, fuori] of [['cancello dei modelli', P.oscura(testo)], ['correttore', alCorrettore(testo)]]) {
    assert.ok(fuori.includes(valore), `${nome}: ${testo} -> ${fuori}`);
  }
}

test('la colonna segreta in prima posizione, o da sola, toglie i suoi valori', () => {
  via('| Password | Sito |\n|---|---|\n| Gatto2024 | gmail.com |\n| Cane2023 | x.com |', ['Gatto2024', 'Cane2023']);
  via('| CVV | Nome |\n|---|---|\n| 847 | Mario |', ['847']);
  via('| login_password | Nome |\n|---|---|\n| gattonero | Mario |', ['gattonero']);
  via('| Password |\n|---|\n| gattonero |', ['gattonero']);
  via('| CVV |\n| :---: |\n| 847 |', ['847']);
  via('password,url\ngattonero,https://a.it\ncanebianco,https://b.it', ['gattonero', 'canebianco']);
  via('cvv,nome\n847,Mario\n123,Luca', ['847', '123']);
});

// #2668, #2765: dei due cancelli si guarda il testo intero, perché il guasto era anche togliere quello che password non è.
test('sotto la colonna della password esce coperta solo la sua cella, e il resto della tabella arriva intero', () => {
  const S = P.SEGNAPOSTO;
  for (const [t, atteso] of [
    ['utente;password\nmario.rossi;hunter22\nfine della tabella\nnome;ruolo;altro\nanna;Tulipano!88;x\n', `utente;password\nmario.rossi;${S}\nfine della tabella\nnome;ruolo;altro\nanna;Tulipano!88;x\n`],
    ['Nome utente;Password\nmario99;hunter22\nanna;gattonero', `Nome utente;Password\nmario99;${S}\nanna;${S}`],
    ['mi mandi la password?\n| utente | password |\n|---|---|\n| mario.rossi1 | hunter22 |', `mi mandi la password?\n| utente | password |\n|---|---|\n| mario.rossi1 | ${S} |`],
    ['| Password | Utente |\n|---|---|\n| Nyckel!2024 | mario |', `| Password | Utente |\n|---|---|\n| ${S} | mario |`],
    ['Utente | Password\n---|---\nmario | Nyckel!2024', `Utente | Password\n---|---\nmario | ${S}`],
    ['password | user_name\n:-|-:\ngattonero | mario', `password | user_name\n:-|-:\n${S} | mario`],
    [' utente | password\n--------+----------\n mario | hunter22', ` utente | password\n--------+----------\n mario | ${S}`],
    ['| Password | Utente |\r\n|---|---|\r\n| Nyckel!2024 | mario |\r\n', `| Password | Utente |\r\n|---|---|\r\n| ${S} | mario |\r\n`],
    ['| `Password` | Utente |\n|---|---|\n| Nyckel!2024 | mario |', `| \`Password\` | Utente |\n|---|---|\n| ${S} | mario |`],
    ['👤 Utente | 🔑 Password\n---|---\nmario | Nyckel!2024', `👤 Utente | 🔑 Password\n---|---\nmario | ${S}`],
    ['password;utente\nhunter22;mario.rossi', `password;utente\n${S};mario.rossi`],
    ['password,utente,note\nhunter22,mario.rossi,ok', `password,utente,note\n${S},mario.rossi,ok`],
    ['utente;password;\nmario;gattonero;', `utente;password;\nmario;${S};`],
    ['utente;password\nmario;hunter22\n\nnome;ruolo\nanna;capo', `utente;password\nmario;${S}\n\nnome;ruolo\nanna;capo`],
    ['utente,password\nmario,hunter22\n\nGrazie, ci vediamo domani', `utente,password\nmario,${S}\n\nGrazie, ci vediamo domani`],
    ['utente,password\nmario,hunter22\nanna,gattonero\n\nFammi sapere, grazie.', `utente,password\nmario,${S}\nanna,${S}\n\nFammi sapere, grazie.`],
    ['Ecco i dati: utente,password\nmario,hunter22\nanna,gattonero', `Ecco i dati: utente,password\nmario,${S}\nanna,${S}`],
    ['Ecco: | Password | Utente |\n|---|---|\n| Nyckel!2024 | mario |', `Ecco: | Password | Utente |\n|---|---|\n| ${S} | mario |`],
    ['Utente | Password\n---|---\nmario | hunter22\n | Gatto!77', `Utente | Password\n---|---\nmario | ${S}\n | ${S}`],
    ['Password | gattonero\n---|---\nUtente | mario\nServer | imap.x.it', `Password | ${S}\n---|---\nUtente | mario\nServer | imap.x.it`],
    ['utente,password\nmario,"kP7""xQ!2vR9"\nanna,"Zt5""$wLm8"', `utente,password\nmario,"${S}"\nanna,"${S}"`],
    ['Le mie credenziali:\n\nsito;utente;password\na.it;mario;hunter22\nb.it;anna;Gatto!77', `Le mie credenziali:\n\nsito;utente;password\na.it;mario;${S}\nb.it;anna;${S}`],
    ['Router;Password\nTP-Link;gattonero', `Router;Password\nTP-Link;${S}`],
    ['utente,password\nmario,hunter22\nanna,Gatto!77\nCiao Filo, mi riordini queste righe per nome?', `utente,password\nmario,${S}\nanna,${S}\nCiao Filo, mi riordini queste righe per nome?`],
    ['| Utente | Password |\n|---|---|\n| mario | Tuli|pano!88 |\n| anna | gattonero |', `| Utente | Password |\n|---|---|\n| mario | ${S} |\n| anna | ${S} |`],
  ]) {
    assert.equal(P.oscura(t), atteso);
    assert.equal(alCorrettore(t), atteso);
  }
});

test('una frase con le virgole non è una tabella, e una scheda con la password in testa la copre', () => {
  via('sono arrivato, password\nGatto2024, ci vediamo dopo', ['Gatto2024']);
  via('ciao,password\nGatto2024,grazie', ['Gatto2024']);
  resta('Mi servono email, password\ne magari, se ce l\'hai, il codice cliente', 'se ce l\'hai, il codice');
  resta('Cose da fare: banca, password\nChiamare il dentista, comprare il pane, pagare la luce', 'comprare il pane, pagare la luce');
  resta('- credenziali: password, PIN, chiavi;\n- documento: numeri di documenti, codice fiscale, carte di pagamento, IBAN;', 'documento: numeri di documenti, codice fiscale, carte di pagamento, IBAN');
  resta('- credenziali: password, PIN, chiavi;\n- recapito: indirizzo di casa, telefono, email personale;', 'recapito: indirizzo di casa, telefono, email personale');
  resta('Cambia queste cose: nome, password, foto.\nLa riunione è alle 15,30 in sala 2, porta il portatile, grazie.', '15,30 in sala 2, porta il portatile, grazie');
  via('| Password | gattonero |\n|---|---|\n| Server | imap.esempio.it |', ['gattonero']);
  via('| Password | Nyckel!2024 |\n|---|---|\n| Boh | x |', ['Nyckel!2024']);
  via('| Password | gattonero |\n|---|---|\n| Router | TP-Link |', ['gattonero']);
  via('| Password | Mela Verde 77 |\n|---|---|\n| Codice cliente | 88123 |', ['Mela Verde 77']);
});

test('una riga irregolare non chiude il CSV: né la sua password né quelle sotto escono', () => {
  via('utente,password\nmario,hunter22\nluca,Tuli!pano,88\nanna,Gatto!77', ['hunter22', 'Tuli!pano', 'Gatto!77']);
  via('utente,password\nmario,hunter22\nBianchi, Luca,hunter99\nanna,Gatto!77', ['hunter99', 'Gatto!77']);
  via('sito;utente;password\ngmail;mario;hunter22\nx;Tulipano!88\nx;anna;Gatto!77', ['Tulipano!88', 'Gatto!77']);
  via('utente;password\nuser;user\nmario;Gatto!77\n\nLavoro:\nluca;Mela!99', ['Gatto!77', 'Mela!99']);
});

test('una riga vuota, un titolo o una nota fra le righe non fanno uscire le password sotto', () => {
  via('utente;password\nmario;hunter22\n\nluca;Tuli!pano;88\nanna;Gatto!77', ['hunter22', 'Tuli!pano', 'Gatto!77']);
  via('sito;utente;password\na.it;mario;hunter22\n\nb.it;luca\nc.it;anna;Gatto!77', ['Gatto!77']);
  via('utente,password\nmario,sunflower\n## Ufficio\nluca,bluebird\nanna,tulipano', ['sunflower', 'bluebird', 'tulipano']);
  via('utente;password\nmario;hunter22\n\nCasa\nTitolo due\nluca;Gatto!77', ['hunter22', 'Gatto!77']);
  via('| Utente | Password |\n|---|---|\n| mario | hunter22 |\n\nCasa\n| luca | canebianco |', ['hunter22', 'canebianco']);
  via('utente;password\nmario;hunter22\n\nluca;tulipano;vecchia\nanna;Gatto!77\npaolo;Mela!99', ['hunter22', 'tulipano', 'Gatto!77', 'Mela!99']);
  via('sito,utente,password\na.it,mario,sunflower\n## Ufficio\nb.it,luca,tulipano,vecchia\nc.it,anna,Gatto!77', ['sunflower', 'tulipano', 'Gatto!77']);
  via('utente;password\nmario;hunter22\n\nRossi; Luca;tulipano\nanna;Gatto!77', ['tulipano', 'Gatto!77']);
  via('| Utente | Password |\n|---|---|\n| mario | sunflower |\n\n| luca | tulipano | vecchia |\n| Mela!99 |\n| anna | Gatto!77 |', ['tulipano', 'Mela!99', 'Gatto!77']);
  via('utente;password\nmario;hunter22\nLa password è:\nGatto2024\nluca;Mela!99', ['Gatto2024', 'Mela!99']);
});

test('una tabella incollata nella chat si legge come da sola, con la data e la chat davanti al messaggio', () => {
  for (const [t, segreto, intero] of [
    ['| Password | Utente |\n|---|---|\n| Nyckel!2024 | mario |', 'Nyckel!2024', '| mario |'],
    ['utente;password\nmario.rossi;hunter22\nfine della tabella\nnome;ruolo;altro\nanna;Tulipano!88;x', 'hunter22', 'fine della tabella\nnome;ruolo;altro\nanna;Tulipano!88;x'],
    ['Password\tUtente\tNote\ngattonero\tmario\tcasa', 'gattonero', '\tmario\tcasa'],
  ]) {
    const { content } = FC.rendiMessaggio({ chat: 'ab12', role: 'user', text: t, ts: '2026-12-30T22:50:00.000Z', actions: [] }, null, { tetto: 100000 });
    const fuori = P.oscura(content);
    assert.ok(!fuori.includes(segreto) && fuori.includes(intero), fuori);
  }
});

test('senza la riga di separazione due celle con la password in testa restano una coppia nome-valore', () => {
  resta('| Password | gattonero |\n| Server | imap.esempio.it |', 'imap.esempio.it');
  resta('Password, poi premi invio\nciao, come stai', 'ciao');
  resta('Password,Manager\nBitwarden,gratis', 'Bitwarden');
  via('password,url\nGatto2024!,https://a.it', ['Gatto2024!']);
});

test('le colonne PIN e OTP si tolgono come in riga, in tabella e in CSV', () => {
  via('| Carta | PIN |\n|---|---|\n| Visa | 4829 |\n| Master | 1234 |', ['4829', '1234']);
  via('| Carta | Numero | CVV | PIN |\n|---|---|---|---|\n| Visa | 4111 1111 1111 1111 | 847 | 4829 |', ['847', '4829']);
  via('| Utente | OTP |\n|---|---|\n| mario | 482913 |', ['482913']);
  via('| Utente | Codice OTP |\n|---|---|\n| mario | 482913 |', ['482913']);
  via('| Carta | Codice PIN |\n|---|---|\n| Visa | 4829 |', ['4829']);
  via('carta,codice pin\nVisa,4829\nMaster,1234', ['4829', '1234']);
});

test('sotto la colonna del PIN una parola o un numero di altra misura restano', () => {
  resta('| Luogo | PIN |\n|---|---|\n| Roma | rosso |', 'rosso');
  resta('| Carta | PIN |\n|---|---|\n| Visa | 12 |', '12');
});

test('i nomi composti del CVV e del PIN valgono in riga e in colonna', () => {
  via('cardCvv: 847', ['847']);
  via('CardCVV: 847', ['847']);
  via('| Nome | cardCvv |\n|---|---|\n| Mario | 847 |', ['847']);
  via('pin_code: 4829', ['4829']);
  via('| Carta | pin_code |\n|---|---|\n| Visa | 4829 |', ['4829']);
  resta('pin_count: 1234', '1234');
  resta('cvv_required: true', 'true');
});

test('un interruttore, una scelta del cifrario o una frase sotto un nome da password arrivano interi', () => {
  for (const [t, v] of [['password_kdf: pbkdf2', 'pbkdf2'], ['password_crypt: sha512', 'sha512'],
    ['password_cipher: aes-256-gcm', 'aes-256-gcm'], ['password_weak: Troppo debole', 'Troppo debole'],
    ['password: yes', 'yes'], ['password: off', 'off'], ['password: true', 'true'], ['password: false', 'false'],
    ['| Host | db_password |\n|---|---|\n| server | off |', 'off'], ['| Password: | off |', 'off'],
    ['| Nome | Password cambiata il |\n|---|---|\n| Mario | 12/03/2024 |', '12/03/2024']]) resta(t, v);
});

test('le password vere sotto gli stessi nomi si tolgono ancora', () => {
  via('password: Yes!', ['Yes!']);
  via('DB_PASSWORD=gattonero npm start', ['gattonero']);
  via('password_db: gattonero', ['gattonero']);
  via('| Nome | Password temporanea |\n|---|---|\n| Mario | gattonero |', ['gattonero']);
});
