// I content script si caricano da due elenchi, uno per preload: pagine web
// (page-preload.js) e pagine interne di Filo (internal-preload.js). Un file
// aggiunto a uno solo sparisce in silenzio da metà delle superfici (#853: le
// pagine interne senza filoMarkdown.js mettevano il testo del modello in
// innerHTML). Qui i due elenchi devono coincidere, salvo DIFFERENZE sotto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, posix } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

// Le uniche differenze ammesse, col perché. Il `if (PAGE_ONLY)` di
// page-preload (riquadri incorporati) non conta: qui si guarda cosa gira su
// quale TIPO di pagina, e #754 può togliere la condizione a cookies.js senza
// toccare questo elenco.
const DIFFERENZE = {
  soloPagineWeb: {
    'src/content/safebrowse.js': 'avviso di sito pericoloso: le pagine interne sono di Filo',
    'src/content/geoProposal.js': 'proposta per i siti bloccati nel tuo Paese: riguarda solo siti esterni',
    'src/shared/youtubeNocookie.js': 'video di YouTube incorporati nei siti: le pagine interne non ne incorporano',
    'src/content/youtubeRipiego.js': 'video di YouTube incorporati nei siti: le pagine interne non ne incorporano',
    'src/content/cookies.js': 'banner dei cookie: le pagine interne non ne hanno',
    'src/content/cookieRiconosci.js': 'come si riconosce un banner dei cookie: le pagine interne non ne hanno',
    'src/content/cookieCmp.js': 'i gestori di consenso scritti a mano: le pagine interne non ne hanno',
    'src/content/cookieRules.js':'regole dei banner dei cookie: le pagine interne non ne hanno',
    'src/content/cookieBanners.js': 'banner dei cookie da nascondere: le pagine interne non ne hanno',
    'src/content/adSkip.js': 'pubblicità dei video da saltare: le pagine interne non ne hanno',
    'src/content/riquadroRotto.js': 'riquadri di altri siti rotti dai cookie: le pagine interne non ne hanno',
    'src/content/riquadroDaNascondere.js': '«Nascondi questo riquadro» toglie un annuncio di un sito: le pagine interne non ne hanno',
    'src/shared/campoAccesso.js': 'campi di accesso dei siti a cui proporre l\'email: le pagine interne sono di Filo',
    'src/content/campoCoperto.js': 'quali campi l\'utente non vede, per la proposta dell\'email: niente proposte sulle pagine di Filo',
    'src/content/propostaEmail.js': 'l\'email dell\'account proposta nei campi di accesso: niente proposte sulle pagine di Filo',
    'src/shared/campoCredenziali.js': 'quale dato salvato chiede un campo di un sito: le pagine di Filo non ne ricevono',
    'src/content/campiDelModulo.js': 'quale dato salvato chiede un campo di un sito: le pagine di Filo non ne ricevono',
    'src/content/credenziali.js': 'un accesso appena fatto su un sito, da proporre di salvare: sulle pagine di Filo non si propone',
    'src/shared/testoDeiCampi.js': 'il testo scritto nei campi dei siti che non si perde: si conserva solo su http e https',
    'src/content/firmaDeiCampi.js': 'come si riconosce un campo, per il testo che non si perde: si conserva solo su http e https',
    'src/content/testoDeiCampi.js': 'il testo scritto nei campi dei siti che non si perde: si conserva solo su http e https',
    'src/content/riquadriSopraLaScheda.js': 'i riquadri nello strato sopra la scheda: sulle pagine di Filo restano nella pagina',
    'src/shared/precarico.js': 'il precarico dei link (#1985): solo le pagine dei siti, quelle di Filo sono già sul computer',
    'src/content/precarico.js': 'il precarico dei link (#1985): solo le pagine dei siti, quelle di Filo sono già sul computer',
    ...Object.fromEntries(['shared/lettoreVideo.js', 'shared/pannelliApp.js', 'shared/colonnaStrumenti.js', 'content/lettoreFotogrammi.js', 'content/lettorePannelli.js', 'content/lettoreBarra.js','content/lettoreUscite.js', 'content/lettoreVideo.js', 'content/lettoreAssente.js']
      .map((f) => [`src/${f}`, 'il lettore video (#3491) veste il documento di un file video, che non è mai una pagina di Filo'])),
  },
  soloPagineInterne: {
    'tests/fixtures/testModels.js': 'modelli di prova, caricati solo con NODE_ENV=test',
    'src/shared/trascinoInterno.js': 'i trascinamenti interni partono e si accettano solo sulle pagine di Filo: sui siti il riferimento entra come testo',
  },
};

// Lo strato dei riquadri sopra un sito (#1509.1) carica l'elenco delle pagine interne, tranne ciò che descrive la scheda,
// e in coda chi lo comanda.
const FUORI_DALLO_STRATO = {
  'src/shared/tabColor.js': 'il colore della scheda: lo strato parla come la pagina ma non la descrive',
  'src/shared/aStileFatto.js': 'lo usa il colore della scheda: lo strato parla come la pagina ma non la descrive',
  'src/content/pageColor.js': 'il colore della scheda: lo strato parla come la pagina ma non la descrive',
  'tests/fixtures/testModels.js': 'modelli di prova delle pagine interne',
  'src/shared/trascinoInterno.js': 'l’Aiuto nello strato serve un sito: lì un riferimento trascinato entra come testo',
  'src/shared/datiPersonali.js': 'i dati di una cattura li cerca la pagina catturata: lo strato non fotografa niente',
  'src/shared/pathsSafety.js': 'la forma del codice fiscale serve a datiPersonali.js, che lo strato non carica',
  'src/shared/menuDescritto.js': 'lo strato dei riquadri non è una scheda: il main non gli apre lo strato del menu',
  'src/content/menuNelloStrato.js': 'lo strato dei riquadri non è una scheda: il main non gli apre lo strato del menu',
  'src/content/puntatoreQui.js': 'serve solo alle combinazioni di tasti, che lo strato non carica',
  'src/content/combinazioni.js': 'le combinazioni di tasti agiscono sulla scheda sotto il puntatore, non sui riquadri di Filo',
};
const SOLO_NELLO_STRATO = ['src/content/stratoRiquadri.js'];

const BASI = {
  SHARED_DIR: 'src/shared', CONTENT_DIR: 'src/content',
  SHARED: 'src/shared', CONTENT: 'src/content',
};

function corpoFunzione(src, nome) {
  const inizio = src.indexOf(`function ${nome}() {`);
  assert.ok(inizio >= 0, `manca function ${nome}()`);
  const fine = src.indexOf('\n}\n', inizio);
  assert.ok(fine > inizio, `fine di ${nome}() non trovata`);
  return src.slice(inizio, fine);
}

// Ogni `require(path.join(BASE, 'a', 'b.js'))`, anche dentro `safe(...)`,
// diventa un percorso dalla radice del repo.
function elencoScript(corpo) {
  const out = [];
  const re = /(?:require|safe)\(path\.join\((\w+)((?:,\s*'[^']*')+)\)(?:,\s*'\w+')?\)/g;
  for (const m of corpo.matchAll(re)) {
    const base = BASI[m[1]];
    assert.ok(base, `base sconosciuta ${m[1]}`);
    const pezzi = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
    out.push(posix.normalize(posix.join(base, ...pezzi)));
  }
  return out;
}

function elencoStili(corpo) {
  const m = corpo.match(/STYLES\s*=\s*\[([^\]]*)\]/);
  assert.ok(m, 'elenco STYLES non trovato');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

const pageSrc = leggi('src', 'preload', 'page-preload.js');
const internalSrc = leggi('src', 'preload', 'internal-preload.js');
const web = elencoScript(corpoFunzione(pageSrc, 'loadScripts'));
const interne = elencoScript(corpoFunzione(internalSrc, 'loadContentScripts'));
const strato = elencoScript(corpoFunzione(leggi('src', 'preload', 'riquadri-preload.js'), 'loadContentScripts'));

test('i due elenchi si leggono davvero', () => {
  for (const [nome, elenco] of [['page-preload', web], ['internal-preload', interne]]) {
    assert.ok(elenco.length >= 30, `${nome}: letti solo ${elenco.length} script, la lettura è rotta`);
    assert.equal(elenco.at(-1), 'src/content/content.js', `${nome}: content.js deve venire per ultimo`);
  }
});

test('pagine web e pagine interne caricano gli stessi content script nello stesso ordine', () => {
  const soloWeb = Object.keys(DIFFERENZE.soloPagineWeb);
  const soloInterne = Object.keys(DIFFERENZE.soloPagineInterne);
  const comuniWeb = web.filter((f) => !soloWeb.includes(f));
  const comuniInterne = interne.filter((f) => !soloInterne.includes(f));
  assert.deepEqual(comuniInterne, comuniWeb,
    'gli elenchi di page-preload.js e internal-preload.js divergono: un file va in tutti e due, '
    + 'nello stesso punto, oppure in DIFFERENZE col suo perché');
});

test('lo strato dei riquadri carica gli script delle pagine interne, senza quelli che descrivono la scheda', () => {
  assert.deepEqual(strato, [...interne.filter((f) => !Object.hasOwn(FUORI_DALLO_STRATO, f)), ...SOLO_NELLO_STRATO],
    'riquadri-preload.js diverge da internal-preload.js: un file va in tutti e due, nello stesso punto, '
    + 'oppure in FUORI_DALLO_STRATO col suo perché');
  for (const f of Object.keys(FUORI_DALLO_STRATO)) assert.ok(interne.includes(f), `${f} non è più nelle pagine interne: toglilo da FUORI_DALLO_STRATO`);
});

test('le differenze ammesse sono ancora differenze vere', () => {
  for (const f of Object.keys(DIFFERENZE.soloPagineWeb)) {
    assert.ok(web.includes(f), `${f} non è più in page-preload.js: toglilo da DIFFERENZE`);
    assert.ok(!interne.includes(f), `${f} ora gira anche sulle pagine interne: toglilo da DIFFERENZE`);
  }
  for (const f of Object.keys(DIFFERENZE.soloPagineInterne)) {
    assert.ok(interne.includes(f), `${f} non è più in internal-preload.js: toglilo da DIFFERENZE`);
    assert.ok(!web.includes(f), `${f} ora gira anche sulle pagine web: toglilo da DIFFERENZE`);
  }
});

test('ogni script elencato esiste: il caricamento ne ingoia l\'assenza', () => {
  for (const f of new Set([...web, ...interne, ...strato])) {
    assert.ok(existsSync(join(ROOT, f)), `${f} è elencato in un preload ma non esiste`);
  }
});

test('i fogli di stile dei content script sono gli stessi nei due preload', () => {
  const stiliWeb = elencoStili(pageSrc);
  const stiliInterne = elencoStili(corpoFunzione(internalSrc, 'injectContentScriptStyles'));
  assert.deepEqual(stiliInterne, stiliWeb);
  for (const f of stiliWeb) assert.ok(existsSync(join(ROOT, 'src', 'styles', f)), `filo://style/${f} non esiste`);
});

// Sui siti con CSP il <link filo://style/…> è bloccato e resta solo il CSS iniettato dal main: un foglio
// che manca lì perde lo stile proprio sui siti più comuni (#948: il microfono dell'Aiuto senza voce.css).
test('il main inietta sui siti gli stessi fogli di stile del preload', () => {
  const m = leggi('src', 'main', 'tabs', 'eventi.js').match(/CONTENT_STYLE_FILES\s*=\s*\[([^\]]*)\]/);
  assert.ok(m, 'CONTENT_STYLE_FILES non trovato in tabs/eventi.js');
  const dalMain = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.deepEqual(dalMain, elencoStili(pageSrc));
});

// #1093 — un modulo che una pagina interna carica coi suoi <script> il preload lo salta se il suo nome c'è già: senza il
// nome nella chiamata si compila due volte, e uno con stato (i18n, voceChat) riparte da capo. Le viste dello strato
// (menu, riquadri) hanno un preload loro.
const PAGINE_SENZA_INTERNAL_PRELOAD = new Set(['menu', 'riquadri']);

function globaliDelPreloadInterno() {
  const out = new Map();
  const corpo = corpoFunzione(internalSrc, 'loadContentScripts');
  for (const m of corpo.matchAll(/safe\(path\.join\((\w+)((?:,\s*'[^']*')+)\)(?:,\s*'(\w+)')?\)/g)) {
    const pezzi = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
    out.set(posix.normalize(posix.join(BASI[m[1]], ...pezzi)), m[3] || '');
  }
  return out;
}

function scriptDellaPagina(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    const u = m[1];
    if (u.startsWith('filo://shared/')) out.push(`src/shared/${u.slice('filo://shared/'.length)}`);
    else if (u.startsWith('filo://src/')) out.push(`src/${u.slice('filo://src/'.length)}`);
  }
  return out;
}

test('nessuna pagina interna compila due volte un modulo condiviso', () => {
  const globali = globaliDelPreloadInterno();
  assert.ok(globali.size >= 30, 'elenco del preload interno non letto');
  const doppi = [];
  for (const dir of readdirSync(join(ROOT, 'src', 'pages'))) {
    if (PAGINE_SENZA_INTERNAL_PRELOAD.has(dir)) continue;
    let files = [];
    try { files = readdirSync(join(ROOT, 'src', 'pages', dir)).filter((f) => f.endsWith('.html')); } catch (_) { continue; }
    for (const f of files) {
      for (const s of scriptDellaPagina(leggi('src', 'pages', dir, f))) {
        if (globali.has(s) && !globali.get(s)) doppi.push(`${dir}/${f}: ${s}`);
      }
    }
  }
  assert.deepEqual(doppi, [], 'moduli caricati dalla pagina e di nuovo dal preload: dai a safe() il nome che registrano');
});

test('il nome dato a safe() è l’ultimo che il modulo registra', () => {
  for (const [file, nome] of globaliDelPreloadInterno()) {
    if (!nome) continue;
    const nomi = [...leggi(file).matchAll(/\bglobal(?:This)?\.(SN_[A-Z0-9_]+)\s*=(?!=)/g)].map((m) => m[1]);
    assert.ok(nomi.includes(nome), `${file} non registra ${nome}`);
    assert.equal(nomi.at(-1), nome, `${file}: il nome da guardare è l'ultimo registrato (${nomi.at(-1)}), così c'è solo a modulo finito`);
  }
});
