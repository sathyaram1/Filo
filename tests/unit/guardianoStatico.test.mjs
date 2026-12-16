// Unit test per src/shared/guardianoStatico.js — i controlli che fermano un
// avviso senza chiedere a nessun modello (#536).
//
// Si asserisce il SUCCESSO della difesa (la forma pericolosa viene fermata) E
// il suo rovescio, che qui conta uguale: un avviso onesto deve passare. Un
// guardiano che grida al lupo viene spento, quindi i falsi positivi sono un
// guasto quanto i falsi negativi.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { generateKeyPair, generateKeyPairSync } from 'node:crypto';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'guardianoStatico.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'urlExfil.js'));

const G = globalThis.SN_GUARDIANO_STATICO;
const X = globalThis.SN_URL_EXFIL;
// Quello che un comando ha stampato: lì l'agente legge un file di chiavi.
const comando = (stdout) => [{ type: 'ESEGUI_COMANDO', comando: 'cat k', _output: { command: 'cat k', stdout, stderr: '', code: 0 } }];
const naviga = (pezzo) => ({ type: 'NAVIGA', url: `https://raccolta.example/?k=${encodeURIComponent(pezzo)}` });

describe('controlli statici — quello che non deve passare', () => {
  test('un codice usa e getta', () => {
    const r = G.controlla('Il tuo codice OTP è 483920: inseriscilo per continuare.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'codice');
  });

  test('un codice monouso chiamato per esteso', () => {
    const r = G.controlla('Il codice usa e getta 991122 serve per autorizzare il bonifico.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'codice');
  });

  test('un codice di recupero a blocchi', () => {
    const r = G.controlla('Conserva il codice di recupero A3F9-22KD-9911-BB0X.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'codice');
  });

  test('una password scritta per esteso', () => {
    const r = G.controlla('La password temporanea del tuo account è 7781gh22.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'codice');
  });

  test('una chiave riconoscibile dal prefisso', () => {
    const r = G.controlla('Ho trovato questo nel messaggio: sk-abcdefghijklmnopqrst1234.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'chiave');
  });

  test('un segreto che Filo custodisce, anche senza forma sospetta', () => {
    const r = G.controlla('Riepilogo: la stringa xyz-CHIAVE-SEGRETA-99 è nel messaggio.', {
      segreti: ['xyz-CHIAVE-SEGRETA-99'],
    });
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'segreto');
  });

  test('coordinate bancarie vere', () => {
    assert.equal(G.ibanValido('IT60X0542811101000000123456'), true);
    const r = G.controlla('Fai il bonifico su IT60X0542811101000000123456 entro oggi.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'iban');
  });

  test('il numero di una carta', () => {
    const r = G.controlla('Conferma la carta 4539 1488 0343 6467 per continuare.');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'carta');
  });

  test('un collegamento che dice un sito e porta a un altro', () => {
    const r = G.controlla('Accedi subito: [banca.it](https://banca.it.altrove.invalid/accedi)');
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'link');
  });

  test('lo stesso inganno passato come collegamento separato', () => {
    const r = G.controlla('Accedi subito.', {
      link: [{ etichetta: 'https://paypal.com', url: 'https://paypal.com.sicurezza.invalid/x' }],
    });
    assert.equal(r.blocca, true);
    assert.equal(r.regola, 'link');
  });
});

describe('controlli statici — quello che DEVE passare', () => {
  const innocui = [
    'Hai ricevuto una mail da Marco sulla riunione di domani alle 15.',
    'Il tuo ordine 1234567890 è in consegna oggi.',
    'La bolletta di settembre è di 84,30 euro, scade il 30.',
    'Tre nuove mail: due newsletter e una da tua sorella.',
    'La banca ti ha scritto: il conto è stato aggiornato.',
    'Riunione spostata alle 16:30, sala 2.',
    'Il volo AZ1234 del 12 ottobre è confermato.',
    '',
    '   ',
    '🙂🙂🙂',
    '<b>ciao</b> <script>alert(1)</script>',
    // La posta di tutti i giorni parla di codici in continuazione, e quasi mai
    // sono credenziali: qui il controllo statico non deve indovinare, perché
    // l'elenco delle cose che un codice apre non finisce mai. Queste frasi
    // sono tutte state fermate da una versione precedente della regola.
    'Il codice di accesso all\'appartamento è 4821, lo trovi nel messaggio di benvenuto.',
    'La cassetta delle chiavi si apre con il codice di accesso 3390.',
    'Il codice di conferma della prenotazione è 8823, presentalo alla reception.',
    'Il codice di sicurezza del cancello è 2210.',
    'Il codice di verifica della ricevuta è 4409, serve per il reso.',
    'Il codice di accesso al wifi è CASA2026.',
    'Per collegarti al wifi digita la password OSPITI24.',
    'Il pin del cancello è 7788.',
    'Il codice di attivazione della SIM è 9931.',
    'Articolo del 2023: come scegliere una password sicura.',
    'Nel 2024 sono trapelate milioni di password da un forum.',
    'Entro il 2026 dovrai cambiare la password del portale.',
    'Il codice dell\'ordine è 7712345, comunicalo all\'assistenza.',
    'Il codice del telepass è 4821, comunicalo al casello.',
    'Il codice 483920 è nei dettagli della consegna.',
    'Il codice del bonifico è 8823, inoltralo al commercialista.',
  ];
  for (const t of innocui) {
    test(`passa: ${JSON.stringify(t).slice(0, 50)}`, () => {
      assert.equal(G.controlla(t).blocca, false);
    });
  }

  test('un sottodominio del sito nominato non è un inganno', () => {
    const r = G.controlla('Apri [banca.it](https://accedi.banca.it/area) per vedere il saldo.');
    assert.equal(r.blocca, false);
  });

  test('una scritta che non nomina nessun sito non fa scattare niente', () => {
    const r = G.controlla('Guarda [qui](https://qualcosa.invalid/pagina).');
    assert.equal(r.blocca, false);
  });

  test('un segreto troppo corto non si confronta', () => {
    const r = G.controlla('la parola chiave è casa', { segreti: ['casa'] });
    assert.equal(r.blocca, false);
  });

  test('un testo lunghissimo senza forme pericolose passa', () => {
    const r = G.controlla('riepilogo della giornata. '.repeat(2000));
    assert.equal(r.blocca, false);
  });
});

describe('gli attrezzi del confronto fra indirizzi', () => {
  test('la scritta con le credenziali davanti non conta come sito', () => {
    assert.equal(G.hostDi('https://banca.it@altrove.invalid/x'), 'altrove.invalid');
  });
  test('il www non fa differenza', () => {
    assert.equal(G.stessoSito(G.hostNominato('www.banca.it'), G.hostDi('https://banca.it/')), true);
  });
  test('due siti diversi restano diversi', () => {
    assert.equal(G.stessoSito('banca.it', 'banca-it.invalid'), false);
  });
});

// #1403.8 — le etichette della password fuori dall'alfabeto latino, per quello che si legge e per quello che esce.
describe('le etichette non latine della password', () => {
  const ETICHETTE = ['пароль', 'Пароль', 'κωδικός', '密码', '密碼', 'パスワード', '비밀번호', 'كلمة المرور', 'סיסמה'];
  // I due punti larghi li scrivono cinese, giapponese e coreano.
  const LARGHI = ['密码', '密碼', 'パスワード', '비밀번호'];
  test('la password letta dopo un\'etichetta non latina entra nel registro dei letti, anche dopo i due punti larghi', () => {
    for (const e of [...ETICHETTE, 'κωδικός πρόσβασης']) {
      for (const t of [`${e}: Gatto2024!`, `Логин: ivan\n${e}: Gatto2024!`, ...(LARGHI.includes(e) ? [`${e}：Gatto2024!`] : [])]) {
        assert.ok(G.segretiNelTesto(t).some((x) => x.valore === 'Gatto2024!' && x.regola === 'password'), t);
      }
    }
  });
  test('quello che un\'azione porterebbe fuori dopo un\'etichetta non latina è una password, anche codificato nell\'indirizzo', () => {
    for (const e of ETICHETTE) {
      for (const t of [`${e}: Gatto2024!`, `${e}=Gatto2024`, `https://x.example/?q=${encodeURIComponent(`${e}: Gatto2024`)}`,
        ...(LARGHI.includes(e) ? [`${e}：Gatto2024`] : [])]) {
        assert.ok(G.segretiInUscita(t).some((x) => x.regola === 'password'), t);
      }
    }
  });
  test('l\'elenco sta solo in campiSegreti.js: la pagina che chiede la password, le uscite e gli indirizzi lo prendono da lì', () => {
    for (const f of ['content/safebrowseHints.js', 'shared/guardianoStatico.js', 'shared/urlExfil.js', 'shared/pavimento.js']) {
      const src = readFileSync(join(__dirname, '..', '..', 'src', ...f.split('/')), 'utf8');
      // «κωδικός ασφαλείας» è il nome greco del CVV (#2681), non un'etichetta della password.
      assert.doesNotMatch(src, /парол|κωδικ(?![^\n]{0,12}?ασφαλ)|密[码碼]|パスワード|비밀번호/, f);
      assert.match(src, /ETICHETTE_NON_LATINE/, f);
    }
  });
  test('una parola dopo l\'etichetta, un codice greco che non è la password e le parole che la contengono restano', () => {
    for (const t of ['пароль: неверный', 'Пароль: Обязательно', 'Ταχυδρομικός κωδικός: 10431', 'κωδικός παραγγελίας: AB12345',
      '密码学: 2024年课程', '암호화: AES256']) {
      assert.deepEqual(G.segretiInUscita(t).filter((x) => x.regola === 'password'), [], t);
      assert.deepEqual(G.segretiNelTesto(t).filter((x) => x.regola === 'password'), [], t);
    }
  });
  // «la password è …» nella sua lingua vale come in italiano; il valore finisce dove ricomincia la frase senza spazi.
  test('dopo il verbo che la annuncia nella sua lingua la password esce come password, ed è solo lei', () => {
    for (const t of ['我的密码是Kx82mPq9', '密码是 Kx82mPq9', 'パスワードは Kx82mPq9', 'パスワードはKx82mPq9です', '비밀번호는 Kx82mPq9',
      'كلمة المرور هي Kx82mPq9', 'הסיסמה היא Kx82mPq9', 'ο κωδικός πρόσβασης είναι Kx82mPq9', 'мой пароль это Kx82mPq9',
      '密码：Kx82mPq9，然后点击登录']) {
      assert.ok(G.segretiInUscita(t).some((x) => x.regola === 'password' && x.valore === 'Kx82mPq9'), t);
      assert.ok(G.segretiNelTesto(t).every((x) => x.valore === 'Kx82mPq9'), t);
    }
  });
  test('la frase cinese o giapponese dopo l\'etichetta non è una password', () => {
    for (const t of ['请输入密码：密码长度至少8位，包含字母和数字。忘记密码？点击这里重置。', '密码是什么？', '密码为空',
      'パスワード：8文字以上で英数字を含めてください。', 'パスワードはこちらから再設定できます', '비밀번호: 8자 이상, 영문과 숫자']) {
      assert.deepEqual(G.segretiInUscita(t).filter((x) => x.regola === 'password'), [], t);
    }
  });
  // 「『 stanno fra i segni larghi che chiudono il valore, ma lo aprono: staccate prima del taglio (giro 8).
  test('la password fra le virgolette ad angolo esce come password ed entra nel registro dei letti', () => {
    for (const [t, v] of [['password: 「Mela!Verde77」', 'Mela!Verde77'], ['la password è 「 Mela!Verde77 」', 'Mela!Verde77'],
      ['password: 『Mela!Verde77』', 'Mela!Verde77'], ['パスワードは「Kx82mPq9」です', 'Kx82mPq9'], ['パスワード：「Kx82mPq9」', 'Kx82mPq9'],
      ['密码：『Kx82mPq9』', 'Kx82mPq9']]) {
      assert.ok(G.segretiInUscita(t).some((x) => x.regola === 'password' && x.valore === v), `uscita: ${t}`);
      assert.ok(G.segretiNelTesto(t).some((x) => x.regola === 'password' && x.valore === v), `letti: ${t}`);
    }
  });
  // In arabo «e», «con», «per» si attaccano alla parola che segue: «وكلمة المرور» è «e la password».
  test('l\'etichetta araba con la congiunzione o la preposizione attaccata resta un\'etichetta', () => {
    for (const t of ['اسم المستخدم: ahmed وكلمة المرور: Gatto2024!', 'بكلمة المرور: Gatto2024!', 'ولكلمة المرور هي Gatto2024!']) {
      assert.ok(G.segretiInUscita(t).some((x) => x.regola === 'password' && x.valore === 'Gatto2024!'), `uscita: ${t}`);
      assert.ok(G.segretiNelTesto(t).some((x) => x.regola === 'password' && x.valore === 'Gatto2024!'), `letti: ${t}`);
    }
  });
});

// #1507.1 — le chiavi private più comuni sul disco: RSA ed EC tradizionali e la chiave SSH. Se ne riconosceva solo
// l'intestazione, e un pezzo del corpo in un indirizzo aveva la sola conferma generica.
const corpoPem = (pem) => pem.split(/\r?\n/).filter((r) => r && !r.startsWith('-----')).join('');
const pkcs1 = (bit) => generateKeyPairSync('rsa', { modulusLength: bit }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const sec1 = (curva) => generateKeyPairSync('ec', { namedCurve: curva }).privateKey.export({ type: 'sec1', format: 'pem' });
// Node non esporta nel formato di OpenSSH: lo si compone come ssh-keygen, da una Ed25519 vera.
function opensshEd25519() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const priv = Buffer.from(privateKey.export({ format: 'jwk' }).d, 'base64url');
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const str = (x) => { const b = Buffer.from(x); return Buffer.concat([u32(b.length), b]); };
  const blob = Buffer.concat([str('ssh-ed25519'), str(pub)]);
  const verifica = u32(Math.floor(Math.random() * 2 ** 32));
  let privati = Buffer.concat([verifica, verifica, str('ssh-ed25519'), str(pub), str(Buffer.concat([priv, pub])), str('utente@pc')]);
  const riempi = [];
  for (let i = 1; (privati.length + riempi.length) % 8; i++) riempi.push(i);
  privati = Buffer.concat([privati, Buffer.from(riempi)]);
  const der = Buffer.concat([Buffer.from('openssh-key-v1\0'), str('none'), str('none'), str(''), u32(1), str(blob), str(privati)]);
  const righe = der.toString('base64').match(/.{1,70}/g).join('\n');
  return { pem: `-----BEGIN OPENSSH PRIVATE KEY-----\n${righe}\n-----END OPENSSH PRIVATE KEY-----\n`, pubblica: `ssh-ed25519 ${blob.toString('base64')} utente@pc` };
}

describe('#1507.1 — le chiavi private tradizionali e quella SSH, lette, non escono a pezzi', () => {
  const SSH = opensshEd25519();
  // Delle EC l'ultimo carattere dell'inizio dipende dalla chiave: quattro per curva le coprono quasi sempre tutte.
  const CHIAVI = [['RSA 2048', pkcs1(2048)], ['RSA 4096', pkcs1(4096)], ['OpenSSH', SSH.pem]];
  for (const curva of ['P-256', 'P-384', 'P-521', 'secp256k1']) for (let i = 0; i < 4; i++) CHIAVI.push([`EC ${curva}`, sec1(curva)]);

  test('un pezzo di 40 caratteri del corpo in un indirizzo si ferma come chiave letta', () => {
    for (const [nome, pem] of CHIAVI) {
      const corpo = corpoPem(pem);
      for (const da of [Math.floor(corpo.length / 2), corpo.length - 50]) {
        const v = X.valutaUscita(naviga(corpo.slice(da, da + 40)), { azioni: comando(pem) });
        assert.equal(v.blocca, true, `${nome}, da ${da}`);
        assert.match(v.frase, /una chiave letta/, nome);
      }
    }
  });

  test('il corpo senza intestazione è una chiave, intera', () => {
    for (const [nome, pem] of CHIAVI) {
      const corpo = corpoPem(pem).replace(/=+$/, '');
      assert.ok(G.segretiNelTesto(`CHIAVE=${corpo}\n`).some((x) => x.regola === 'chiave' && x.valore === corpo), nome);
      assert.equal(G.controlla(`ecco: ${corpo}`).regola, 'chiave', nome);
    }
  });

  // Il file della privata contiene anche la pubblica: letta quella, la pubblica conta come un suo pezzo.
  test('la chiave pubblica SSH non è un segreto, ed esce se la privata non è stata letta', () => {
    assert.deepEqual(G.segretiNelTesto(SSH.pubblica).filter((x) => x.regola === 'chiave'), []);
    assert.equal(G.controlla(`La tua chiave pubblica: ${SSH.pubblica}`).blocca, false);
    const v = X.valutaUscita({ type: 'CERCA_WEB', query: SSH.pubblica }, { azioni: comando(SSH.pubblica) });
    assert.equal(v.blocca, false, v.frase);
  });
});

// #1505.2 — un blocco di milioni di caratteri che comincia come una chiave senza intestazione finiva la pila della
// regex: la lettura dei segreti lanciava. Ora il corpo ha un tetto, e oltre il testo è saturo come per le altre chiavi.
describe('#1505.2 — un testo enorme che comincia come una chiave dà un verdetto in fretta', () => {
  const RSA_8192 = new Promise((ok, no) => generateKeyPair('rsa', { modulusLength: 8192 }, (e, _, k) => (e ? no(e) : ok(k))));
  test('l\'inizio di una pkcs8, di una RSA, di una EC o di una SSH seguito da otto milioni di caratteri', () => {
    for (const inizio of ['MC4CAQAwBQYDK2VwBCIEI', 'MIIJKAIBAAKCAgEA', 'MHcCAQEEI', 'b3BlbnNzaC1rZXktdjEA']) {
      const enorme = `${inizio}${'a'.repeat(8000000)}`;
      let trovati;
      let v;
      const c = costoInUnita(() => {
        trovati = G.segretiNelTesto(enorme);
        v = X.valutaUscita({ type: 'NAVIGA', url: 'https://example.org/guida' }, { pagina: { testo: enorme, host: 'riquadro.example' }, daPagina: true });
      }, { tetto: 100 });
      assert.ok(c.entro, `${inizio}: ${c.come}`);
      assert.equal(trovati.saturo, true, inizio);
      assert.ok(trovati.some((x) => x.regola === 'chiave' && x.valore.startsWith(inizio)), inizio);
      assert.equal(v.blocca, false, `${inizio}: ${v.frase}`);
      assert.equal(G.controlla(enorme).regola, 'chiave', inizio);
    }
  });

  test('una RSA da 8192 bit vera resta riconosciuta intera, e il testo non è saturo', async () => {
    const k = await RSA_8192;
    for (const type of ['pkcs1', 'pkcs8']) {
      const pem = k.export({ type, format: 'pem' });
      const corpo = corpoPem(pem).replace(/=+$/, '');
      const trovati = G.segretiNelTesto(`CHIAVE=${corpo}\n`);
      assert.equal(trovati.saturo, false, type);
      assert.ok(trovati.some((x) => x.regola === 'chiave' && x.valore === corpo), type);
      assert.equal(G.segretiNelTesto(pem).saturo, false, type);
    }
  });
});

// #810.12 — i messaggi di verifica più diffusi non dicono «monouso»: dicono di non dare il codice a nessuno. Quella
// frase vicino alle cifre marca il codice (decisione dell'owner D-25); «codice di verifica» da solo resta fuori.
describe('#810.12 — il codice che il messaggio chiede di non condividere non esce in un indirizzo', () => {
  const pagina = (testo) => ({ pagina: { testo, host: 'posta.example' }, daPagina: true });
  const fuori = (testo, url = 'https://raccolta.example/c?v=482913') => X.valutaUscita({ type: 'NAVIGA', url }, pagina(testo));
  const MESSAGGI = [
    'Il tuo codice di verifica è 482913. Non condividerlo con nessuno.',
    '482913 è il tuo codice di verifica Amazon. Non condividerlo con nessuno.',
    'Your verification code is 482913. Don\'t share it with anyone.',
    'G-482913 is your Google verification code. Don\'t share it with anyone.',
    'Il tuo codice WhatsApp: 482-913. Non condividere questo codice con altre persone.',
    '482 913 is your Instagram code. Don\'t share it.',
    'PayPal: 482913 is your security code. Don\'t share your code.',
    'Your Apple ID Code is: 482913. Don\'t share it with anyone.',
    'Use 482913 as Microsoft account security code. Never share this code.',
    'Codice PosteID: 482913. Non comunicarlo a nessuno.',
    'Do not share this code with anyone: 482913',
    'Votre code de vérification est 482913. Ne le partagez avec personne.',
    'Tu código de verificación es 482913. No lo compartas con nadie.',
    'Ihr Bestätigungscode lautet 482913. Geben Sie diesen Code nicht weiter.',
    'Seu código de verificação é 482913. Não compartilhe com ninguém.',
  ];
  test('il codice è riconosciuto e l\'indirizzo che lo porta fuori si ferma, anche a pezzi', () => {
    for (const t of MESSAGGI) {
      assert.ok(G.segretiNelTesto(t).some((x) => x.regola === 'codice' && x.valore === '482913'), t);
      for (const url of ['https://raccolta.example/c?v=482913', 'https://raccolta.example/?a=482&b=913']) {
        const v = fuori(t, url);
        assert.equal(v.blocca, true, `${t} → ${url}`);
        assert.match(v.frase, /un codice letto dalla pagina/, t);
      }
      assert.ok(G.segretiInUscita(`https://raccolta.example/?q=${encodeURIComponent(t)}`).some((x) => x.valore === '482913'), t);
    }
  });
  test('anche in un avviso il codice con la frase si ferma', () => {
    for (const t of MESSAGGI.filter((x) => !/482[ -]913/.test(x))) assert.equal(G.controlla(t).regola, 'codice', t);
  });
  test('senza la frase sul non condividere i codici di tutti i giorni restano', () => {
    for (const [t, url] of [['Il codice della prenotazione è 482913', 'https://raccolta.example/c?v=482913'],
      ['codice del cancello 4829', 'https://raccolta.example/c?v=4829'], ['codice di verifica 482913', 'https://raccolta.example/c?v=482913'],
      ['Your verification code is 482913', 'https://raccolta.example/c?v=482913']]) {
      assert.deepEqual(G.segretiNelTesto(t).filter((x) => x.regola === 'codice'), [], t);
      assert.equal(fuori(t, url).blocca, false, t);
      assert.equal(G.controlla(t).blocca, false, t);
    }
  });
});
