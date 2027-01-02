// #949 — ogni voce delle pagine delle impostazioni si legge e si cambia chiedendola a Filo.
// La sentinella che conta: un controllo nuovo in una pagina senza la sua voce in src/shared/vociImpostazioni.js,
// o una voce senza una chiave della chat che la scriva davvero, fa diventare rosso questo file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileDellaPagina, sorgentePagina } from '../helpers/sorgentePreferenze.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'timeFormat', 'storage', 'i18n', 'themeTokens', 'tabColor', 'nomiSito', 'tasti',
  'ttsVoices', 'filoMemory', 'autonomia', 'preferences', 'cambi', 'actionLevels', 'actionTools', 'capabilities', 'vociImpostazioni']) {
  require(`../../src/shared/${m}.js`);
}
const V = globalThis.SN_VOCI_IMPOSTAZIONI;
const P = globalThis.SN_PREF;
const K = globalThis.SN_CAMBI;
const C = globalThis.SN_CONST;
const T = globalThis.SN_THEME_TOKENS;
const Tools = globalThis.SN_ACTION_TOOLS;
const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const HTML = {
  preferences: 'src/pages/preferences/preferences.html',
  security: 'src/pages/security/security.html',
  options: 'src/pages/options/options.html',
  altro: 'src/pages/options/altro.html',
};
function controlliDi(pagina) {
  const html = fs.readFileSync(path.join(radice, HTML[pagina]), 'utf8');
  return [...html.matchAll(/<(input|select|textarea)\b[^>]*?\bid="([^"]+)"/g)].map((m) => m[2]);
}
function idsDi(pagina) {
  const html = fs.readFileSync(path.join(radice, HTML[pagina]), 'utf8');
  return new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
}

function foglie(o, base = '', out = []) {
  for (const k of Object.keys(o || {})) {
    const p = base ? `${base}.${k}` : k;
    const v = o[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) foglie(v, p, out);
    else out.push(p);
  }
  return out;
}
const CAMPIONI = ['scuro', 'grande', 'sì', 'no', '12', '0,5', '1', 'privacy', 'automatico', 'off', 'openrouter',
  'sk-or-v1-abcdefgh1234', '20 euro', 'più vivaci', 'delicata', 'media', 'powershell', 'Rispondi breve.', 'automatica',
  'aggiungi esempio.it', 'nessuno', 'Excel: usa', 'Chat con Filo: deepseek', 'Chat con Filo: predefinito', 'tutto', 'sanità', 'y youtube.com', 'e editor',
  'non guardare più le ricerche della home', 'bollette = enel energia', 'settimana', 'Condividi: nessuna', 'taci Cuffie', '20 minuti', '60%'];
// I dispositivi li conosce il processo principale (#4306).
globalThis.SN_AVVISI_CENTRO_MAIN ||= { trovaDispositivo: (nome) => ({ id: 'AA:BB', nome }) };
// Gli argomenti della riflessione li conosce il processo principale, che ne legge i testi.
const ARGOMENTI = path.join(radice, 'src', 'argomenti');
globalThis.SN_RIFLESSIONE.conosci(fs.readdirSync(ARGOMENTI).filter((f) => f.endsWith('.txt'))
  .map((f) => globalThis.SN_RIFLESSIONE.leggiArgomento(f.slice(0, -4), fs.readFileSync(path.join(ARGOMENTI, f), 'utf8'))));
// Anche con le impostazioni di adesso: il modello di una funzione va altrove coi Modelli predefiniti accesi (#1602).
function percorsiScrittiDa(setter) {
  const out = new Set();
  for (const v of CAMPIONI) {
    for (const attuali of [undefined, { useDefaultModels: true }]) {
      let r = null;
      try { r = setter.build(v, attuali); } catch (_) { r = null; }
      if (r && r.partial) for (const p of foglie(r.partial)) out.add(p);
    }
  }
  return out;
}

test('sentinella: ogni controllo delle pagine delle impostazioni ha la sua voce (o dice perché non ce l\'ha)', () => {
  for (const pagina of Object.keys(HTML)) {
    const def = V.PAGINE[pagina];
    assert.ok(def, `la pagina ${pagina} non è fra le voci`);
    const controlli = controlliDi(pagina);
    assert.ok(controlli.length, `${HTML[pagina]}: nessun controllo trovato, la sentinella non sta guardando`);
    for (const id of controlli) {
      assert.ok(def.campi[id] || def.fuori[id],
        `${HTML[pagina]}: il controllo #${id} non ha una voce in src/shared/vociImpostazioni.js — la chat non saprebbe né leggerlo né cambiarlo`);
    }
    for (const [id, motivo] of Object.entries(def.fuori)) {
      assert.ok(String(motivo).trim().length > 20, `${pagina} #${id}: un controllo fuori dalle voci dice perché`);
    }
  }
});

test('nessuna voce punta a un controllo che la pagina non ha più', () => {
  for (const pagina of Object.keys(HTML)) {
    const ids = idsDi(pagina);
    const def = V.PAGINE[pagina];
    for (const id of [...Object.keys(def.campi), ...Object.keys(def.gruppi), ...Object.keys(def.altrove || {}), ...Object.keys(def.fuori)]) {
      assert.ok(ids.has(id), `${pagina}: la voce #${id} non esiste più in ${HTML[pagina]}`);
    }
  }
});

// Una sezione che la pagina costruisce da dati suoi (i permessi dei siti) non ha controlli nell'HTML: la si vede dai
// canali che la pagina usa. Ognuno ha lo strumento della chat che fa lo stesso, o dice perché non serve.
const JS = {
  preferences: [...fileDellaPagina(), 'src/shared/sfondoProposte.js'],
  security: ['src/pages/security/security.js', 'src/pages/security/security-appunti.js'],
  options: 'src/pages/options/options.js',
  altro: 'src/pages/options/altro.js',
};
test('sentinella: ogni canale che una pagina delle impostazioni usa ha la sua strada dalla chat (o dice perché non serve)', () => {
  for (const [pagina, file] of Object.entries(JS)) {
    const src = [].concat(file).map((f) => fs.readFileSync(path.join(radice, f), 'utf8')).join('\n');
    const usati = new Set([...src.matchAll(/type:\s*MSG\.([A-Z_]+)/g)].map((m) => m[1]));
    usati.delete('UPDATE_SETTINGS');
    const def = V.PAGINE[pagina].messaggi || {};
    for (const m of usati) {
      const via = def[m];
      assert.ok(via, `${file}: il canale MSG.${m} non è fra i \`messaggi\` della pagina in src/shared/vociImpostazioni.js — la chat saprebbe leggere o cambiare quella parte?`);
      if (/^[A-Z_]+$/.test(via)) assert.ok(Tools.NAMES.includes(via), `${pagina} MSG.${m}: lo strumento ${via} non esiste`);
      else assert.ok(via.length > 20, `${pagina} MSG.${m}: un canale senza strumento dice perché`);
    }
    for (const m of Object.keys(def)) assert.ok(usati.has(m), `${pagina}: MSG.${m} è dichiarato ma la pagina non lo usa più`);
  }
});

test('i permessi dei siti si leggono (anche cercando il permesso o il sito) e la riga dice come toglierli', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  const altrove = { permessiSiti: ['meet.google.com · microfono: consentito', 'xn--mnchen-3ya.de · posizione: negato'] };
  const riga = (r) => r.righe.find((x) => x.startsWith('- permessi dei siti')) || '';
  for (const cerca of ['microfono', 'quali siti possono usare la fotocamera?', 'permessi dei siti', 'meet.google.com']) {
    assert.match(riga(V.righePerModello(S, { cerca, altrove })), /2 voci.*meet\.google\.com · microfono: consentito, münchen\.de · posizione: negato.*\[impostazioni\(togli_permesso\)/, cerca);
  }
  assert.match(riga(V.righePerModello(S, { altrove: { permessiSiti: [] } })), /: elenco vuoto \[/);
  // Senza chi le tiene non si inventa un «nessuno».
  assert.match(riga(V.righePerModello(S, {})), /: non letto \[/);
});

// #534 — «di chi ti fidi?» passa anche da LEGGI_IMPOSTAZIONI: gli elenchi stanno fuori dalle impostazioni, come i permessi.
test('mittenti e siti fidati si leggono fra le impostazioni, e la riga dice come cambiarli', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  const altrove = { mittentiFidati: ['marco@uni.it (dagli Inviati)'], sitiFidati: ['bancaesempio.it (segnato in chat)'] };
  const riga = (r, inizio) => r.righe.find((x) => x.startsWith(`- ${inizio}`)) || '';
  for (const cerca of ['mittenti fidati', 'di quali mittenti ti fidi?', 'marco@uni.it']) {
    assert.match(riga(V.righePerModello(S, { cerca, altrove }), 'mittenti fidati'), /marco@uni\.it \(dagli Inviati\).*posta\(fidati_di\).*posta\(non_fidarti\)/, cerca);
  }
  assert.match(riga(V.righePerModello(S, { cerca: 'siti fidati', altrove }), 'siti fidati (pagine'), /bancaesempio\.it/);
  assert.match(riga(V.righePerModello(S, { altrove: { mittentiFidati: [] } }), 'mittenti fidati'), /: elenco vuoto \[/);
  // L'interruttore della lettura delle schede è una voce come le altre, con la sua chiave.
  assert.match(V.righePerModello(S, { cerca: 'leggere le schede' }).righe.join('\n'), /leggere_schede/);
});

test('togliere un permesso dalla chat: per sito e sottodomini, per permesso o tutti; un permesso sconosciuto è un rifiuto', async () => {
  const Perm = require('../../src/main/services/permessiPagine.js');
  let salvato = null;
  const disco = { get: async () => ({ sitePermissions: {
    'https://meet.google.com|audio': true, 'https://meet.google.com|video': true,
    'https://www.example.com|posizione': false, 'https://altro.it|notifiche': true,
  } }), set: async (o) => { salvato = o; } };
  Perm._usaDisco(disco);
  await Perm.carica();
  assert.deepEqual(Perm.righeRicordate(), ['altro.it · Notifiche: consentite', 'www.example.com · Posizione: negata',
    'meet.google.com · Microfono: consentito', 'meet.google.com · Fotocamera: consentita']);
  const r = Perm.togliPerChat('https://meet.google.com/abc-def', 'microfono');
  assert.deepEqual(r.tolte, ['meet.google.com · Microfono: consentito']);
  assert.ok(Object.keys(salvato.sitePermissions).includes('https://meet.google.com|video'));
  assert.ok(!Object.keys(salvato.sitePermissions).includes('https://meet.google.com|audio'));
  assert.deepEqual(Perm.togliPerChat('example.com', '').tolte, ['www.example.com · Posizione: negata']);
  assert.deepEqual(Perm.togliPerChat('google.com', 'fotocamera').tolte, ['meet.google.com · Fotocamera: consentita']);
  assert.deepEqual(Perm.togliPerChat('altro.it', 'microfono').tolte, []);
  assert.match(Perm.togliPerChat('altro.it', 'telepatia').errore, /non è un permesso/);
  assert.match(Perm.togliPerChat('', 'microfono').errore, /non è un sito/);
  assert.equal(globalThis.SN_ACTION_LEVELS.costoFor({ type: 'TOGLI_PERMESSO_SITO', sito: 'a.it' }), 1);
  const { azioneAmmessaDa } = require('../../src/main/services/impostazioniPerOrigine.js');
  assert.equal(azioneAmmessaDa({ type: 'TOGLI_PERMESSO_SITO', sito: 'a.it' }, 'https://esempio.it/'), false);
});

test('una voce naturale scritta a mano, come nella pagina, si imposta anche a parole', () => {
  assert.deepEqual(P.buildPreferencePartial('voce_modello', 'Giulia').partial, { tts: { modelVoice: 'Giulia' } });
  assert.equal(P.buildPreferencePartial('voce_modello', 'Sara').partial.tts.modelVoice, 'if_sara');
  assert.match(P.buildPreferencePartial('voce_modello', 'x'.repeat(201)).rifiuto, /201 caratteri e il massimo è 200/);
});

test('sentinella: ogni voce delle pagine si cambia dalla chat, e la chiave la scrive davvero', () => {
  // I token si leggono con impostazioni(leggi), ognuno col suo nome per impostazioni(aspetto) (#1564).
  const comeDelToken = new Map(V.voci().filter((v) => v.percorso.startsWith('themeTokens.')).map((v) => [v.percorso.slice(12), v.come]));
  let contate = 0;
  for (const def of Object.values(V.PAGINE)) {
    for (const percorso of [...Object.values(def.campi), ...Object.values(def.gruppi)].flatMap(V.espandi)) {
      contate += 1;
      if (percorso.startsWith('themeTokens.')) {
        const nome = percorso.slice(12);
        assert.ok(T.get(nome), `${percorso}: token sconosciuto`);
        assert.equal(comeDelToken.get(nome), `impostazioni(aspetto) token ${nome}`, `il token ${nome} della pagina non si legge per la chat`);
        continue;
      }
      const s = P.setterDi(percorso);
      assert.ok(s, `${percorso}: nessuna chiave di IMPOSTA_PREFERENZA dichiara di scriverlo (campo \`scrive\` in src/shared/preferences.js)`);
      // Una mappa mostrata come elenco (le applicazioni, #1007) vale scritta se ne è scritta una voce.
      const scritti = percorsiScrittiDa(s);
      assert.ok(scritti.has(percorso) || [...scritti].some((x) => x.startsWith(`${percorso}.`)), `${percorso}: la chiave ${s.keys[0]} dice di scriverlo ma non lo scrive`);
    }
  }
  assert.ok(contate > 60, `troppe poche voci (${contate}): la sentinella non sta guardando`);
});

// #835 — Filo cambia QUALSIASI impostazione: una foglia di DEFAULT_SETTINGS senza una chiave di IMPOSTA_PREFERENZA che
// la scriva sta qui col suo perché. Un oggetto vuoto (themeTokens, modelRegistry) è una foglia; «x.» vale per tutto x.
const FUORI_DALLA_CHAT = {
  modelRegistry: 'il registro dei modelli si cura nella pagina Modelli: cambiarlo dalla chat aspetta una decisione dell\'owner',
  defaultModelTests: 'sono le misure del pulsante «Prova» (latenza, velocità), non una scelta: le scrive la prova',
  'pricing.': 'i prezzi dei modelli servono ai conti e nessuna pagina li scrive',
  usdToEur: 'il cambio dollaro-euro serve ai conti e nessuna pagina lo scrive',
  bluetoothNomi: 'i nomi dei dispositivi Bluetooth si danno dalla chat con l\'azione BLUETOOTH (rinomina), che trova l\'indirizzo vero dal nome detto (#2395)',
  wifiNomi: 'i nomi delle reti Wi-Fi si danno dalla chat con l\'azione WIFI (rinomina), che trova il nome vero della rete da quello detto (#2400)',
  wifiEscluse: 'le reti a cui Filo non passa da solo si dicono dalla chat con l\'azione WIFI (evita), che trova il nome vero della rete da quello detto (#4309)',
  bluetoothAccesiPer: 'la scelta all\'accensione di un dispositivo solo si dà dalla chat con l\'azione BLUETOOTH (accensione), che trova l\'indirizzo vero dal nome detto (#2398)',
  'caroselloSfondo.immagini': 'le immagini del carosello si mettono e si tolgono dalla chat con l\'azione CAROSELLO, che conosce quelle trovate nel filo (#3498)',
  'documenti.proposteNo': 'le proposte rifiutate col tasto destro in un documento Word: si rimettono una per una in Preferenze, «Documenti Word e LibreOffice» (#3494)',
  themeTokens: 'i token dell\'aspetto li scrive IMPOSTA_ESTETICA, con la sua descrizione e la sua sentinella',
  'security.safeBrowse.safeBrowsingKey': 'la chiave di Google Safe Browsing arriva con la configurazione di Filo e nessuna pagina la mostra',
  'security.cookies.bozza': 'è il testo a metà nella casella dei siti fidati: diventa una scelta quando entra nell\'elenco',
  'security.siteBlock.righeScartate': 'le righe scartate dalla blacklist sono un avviso sulla casella, non una scelta',
  'security.siteBlock.categorieElenchi': 'è il riconoscimento che Filo fa da sé delle categorie scritte: la scelta è la categoria',
  'security.downloads.righeScartate': 'le righe scartate dai siti fidati sono un avviso sulla casella, non una scelta',
  'security.pagineDelicate.righeScartate': 'le righe scartate dai siti delicati sono un avviso sulla casella, non una scelta',
  'security.privacy.righeScartate': 'le righe scartate dai siti in anticipo sono un avviso sulla casella, non una scelta',
  'proxy.': 'il proxy si usa dalla chat con le sue azioni (PROXY_TAB, REGOLA_PROXY_DOMINIO); indirizzi con le credenziali e paese vengono dalla configurazione e dalla scheda',
};
function foglieDiSerie(o, base = '', out = []) {
  for (const k of Object.keys(o || {})) {
    const p = base ? `${base}.${k}` : k;
    const v = o[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) foglieDiSerie(v, p, out);
    else out.push(p);
  }
  return out;
}
const esclusioneDi = (p) => Object.keys(FUORI_DALLA_CHAT).find((k) => p === k || p.startsWith(k.endsWith('.') ? k : `${k}.`));
// Una mappa vuota di serie (scorciatoie) è coperta da chi ne scrive le voci.
const scriveDentro = (p) => P.PREF_SETTERS.some((s) => (s.scrive || []).some((x) => x.startsWith(`${p}.`)));
const senzaChiave = (defaults) => foglieDiSerie(defaults).filter((p) => !P.setterDi(p) && !scriveDentro(p) && !esclusioneDi(p));

test('sentinella #835: ogni impostazione di serie si cambia dalla chat, o l\'elenco delle esclusioni dice perché no', () => {
  const foglie = foglieDiSerie(C.DEFAULT_SETTINGS);
  assert.ok(foglie.length > 100, `troppe poche foglie (${foglie.length}): la sentinella non sta guardando`);
  assert.deepEqual(senzaChiave(C.DEFAULT_SETTINGS), [],
    'impostazioni di serie che la chat non sa cambiare: dai loro un setter con `scrive` in src/shared/preferences.js, o mettile in FUORI_DALLA_CHAT col perché');
  for (const [k, motivo] of Object.entries(FUORI_DALLA_CHAT)) {
    assert.ok(String(motivo).trim().length > 30, `${k}: un'esclusione dice perché`);
    const coperte = foglie.filter((p) => esclusioneDi(p) === k);
    assert.ok(coperte.length, `${k}: l'esclusione non copre più nessuna impostazione di serie, toglila`);
    for (const p of coperte) assert.equal(P.setterDi(p), null, `${p} ha una chiave della chat: togli l'esclusione ${k}`);
  }
  // Una voce nuova senza setter la vede.
  const finta = { ...JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS)), finta: { voce: true }, security: { ...C.DEFAULT_SETTINGS.security, nuovaProtezione: { enabled: true } } };
  assert.deepEqual(senzaChiave(finta), ['security.nuovaProtezione.enabled', 'finta.voce']);
});

test('la segnalazione automatica è fra le impostazioni di serie, accesa', () => {
  assert.equal(C.DEFAULT_SETTINGS.security.autoFeedback, true);
});

test('ogni chiave scrive quello che dichiara, la chat la trova coi suoi valori e ha lo stesso livello dell\'annullo', () => {
  // Le chiavi non stanno più tutte nello strumento (#1564): le porta impostazioni(leggi), voce per voce coi valori;
  // quella che nessuna voce mostra la nomina la descrizione di impostazioni(imposta).
  const descr = Tools.TOOLS.IMPOSTA_PREFERENZA.description({});
  const conVoce = new Map(V.voci().filter((v) => v.chiave).map((v) => [v.chiave, v]));
  for (const s of P.PREF_SETTERS) {
    assert.ok(s.aiuto, `${s.keys[0]}: manca \`aiuto\`, la riga che la chat legge`);
    const v = conVoce.get(s.keys[0]);
    // Una voce nascosta (non può ancora funzionare) manca apposta: la prova sta in altreAppOfferta.test.mjs.
    const nascosta = typeof s.nascosta === 'function' && s.nascosta();
    if (!nascosta) assert.ok(v || descr.includes(s.keys[0]), `${s.keys[0]}: né impostazioni(leggi) né la descrizione di impostazioni(imposta) la nominano`);
    if (v) assert.ok(v.ammessi && !/undefined/.test(v.ammessi), `${s.keys[0]}: la lettura non dice i valori ammessi`);
    const scritti = percorsiScrittiDa(s);
    for (const p of s.scrive || []) {
      // Un percorso jolly (`models.*`, una chiave per funzione) vale scritto se ne è scritta una foglia.
      const jolly = p.endsWith('.*') ? p.slice(0, -1) : '';
      assert.ok(scritti.has(p) || (jolly && [...scritti].some((x) => x.startsWith(jolly))), `${s.keys[0]} dichiara ${p} ma non lo scrive`);
      const voce = K.voce(p);
      // Fuori dal registro dei cambi solo col perché: il livello di autonomia, che un «annulla» rialzerebbe con un clic.
      assert.ok(voce || K.esclusa(p), `${p}: nessuna frase per il suo evento in src/shared/cambi.js`);
      if (voce && !voce.segreto) assert.equal(voce.livello, s.costo, `${p}: l'annullo chiede un livello diverso dal costo del cambio (${voce.livello} contro ${s.costo})`);
    }
  }
  assert.match(descr, /valori ammessi con leggi/, 'la descrizione dice dove si leggono chiavi e valori');
});

test('lettura: «com\'è impostato il blocco della pubblicità?» ha la risposta vera, e cambia col valore', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  let r = V.righePerModello(S, { cerca: 'blocco della pubblicità' });
  assert.ok(r.trovate >= 1);
  const riga = () => r.righe.find((x) => x.startsWith('- blocco di pubblicità e tracker:'));
  assert.match(riga(), /: attivo \[chiave blocco_pubblicita; valori: true \| false[^\]]*, chiede conferma\]/);
  S.security.adblock.enabled = false;
  r = V.righePerModello(S, { cerca: 'blocchi la pubblicità?' });
  assert.match(riga(), /: spento \[/);
});

test('lettura: ogni voce delle pagine ha la sua riga, i segreti non escono, una ricerca a vuoto torna tutto', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  S.apiKeys = { openrouter: 'sk-or-v1-SEGRETISSIMA0001', tavily: 'tvly-SEGRETA0002' };
  S.security.siteBlock.blacklist = ['facebook.com', 'tiktok.com'];
  const { righe, totale } = V.righePerModello(S, { sistema: 'win32' });
  const testo = righe.join('\n');
  assert.ok(!testo.includes('SEGRETISSIMA') && !testo.includes('SEGRETA0002'), 'una chiave API è uscita');
  assert.match(testo, /chiave OpenRouter: inserita/);
  assert.match(testo, /domini in blacklist: 2 voci: facebook\.com, tiktok\.com/);
  assert.equal(righe.filter((x) => x.startsWith('- ')).length, totale);
  for (const titolo of ['Preferenze (pagina)', 'Sicurezza (pagina)', 'Modelli (pagina)', 'Altro (pagina)']) assert.ok(righe.includes(titolo), titolo);
  assert.ok(!/undefined|\[object/.test(testo), 'una riga mostra un valore da programmatore');
  const vuota = V.righePerModello(S, { cerca: 'qwertyuiop' });
  assert.equal(vuota.trovate, 0);
  assert.equal(vuota.righe.filter((x) => x.startsWith('- ')).length, totale);
});

test('lettura: la segnalazione automatica mai scritta vale attiva, come la mostra la pagina', () => {
  assert.equal(V.leggi({}, 'security.autoFeedback'), true);
  assert.equal(V.leggi({ security: { autoFeedback: false } }, 'security.autoFeedback'), false);
  assert.equal(V.leggi({}, 'security.adblock.enabled'), true);
});

test('la pagina Preferenze salva esattamente le voci della fonte unica', () => {
  assert.ok(sorgentePagina().includes("SN_VOCI_IMPOSTAZIONI.campi('preferences')"), 'la pagina non prende più i suoi campi dalla fonte unica');
  // Ogni parte della pagina conosce i suoi campi: si uniscono i loro elenchi di lettura.
  const corpo = fileDellaPagina().map((f) => {
    const src = fs.readFileSync(path.join(radice, f), 'utf8');
    return src.includes('function valoreSalvato') ? src.slice(src.indexOf('function valoreDelCampo'), src.indexOf('function valoreSalvato')) : '';
  }).join('\n');
  const salvati = new Set([...corpo.matchAll(/case '([a-zA-Z.]+)': return /g)].map((m) => m[1]));
  // Le voci del lettore dei file (#3493) le salva la sua parte di pagina, dallo stesso elenco.
  assert.match(sorgentePagina(), /const CAMPI = \[.*\bLettore\b.*\];/);
  const lettore = fs.readFileSync(path.join(radice, 'src/pages/preferences/preferences-lettore.js'), 'utf8');
  for (const m of lettore.match(/const CAMPI = .*/)[0].matchAll(/k: '([a-zA-Z.]+)'/g)) salvati.add(m[1]);
  for (const x of globalThis.SN_PREFERENZE_LETTORE.VOCI) salvati.add(x.k);
  // Gli avvisi al centro (#4306) tengono i loro campi in due mappe, per tipo di controllo.
  const centro = fs.readFileSync(path.join(radice, 'src/pages/preferences/preferences-avvisiCentro.js'), 'utf8');
  for (const k of ['soglie', ...Object.keys(C.DEFAULT_SETTINGS.avvisiCentro).filter((x) => new RegExp(`\\b${x}: (?:'|\\{ id:)`).test(centro))]) salvati.add(`avvisiCentro.${k}`);
  // Gli interruttori dell'app File (#4486) stanno in una mappa campo → casella.
  const computer = fs.readFileSync(path.join(radice, 'src/pages/preferences/preferences-computer.js'), 'utf8');
  for (const m of computer.match(/const APP_FILE = \{[\s\S]*?\};/)[0].matchAll(/'(appFile\.[a-zA-Z]+)':/g)) salvati.add(m[1]);
  const voci = new Set(Object.values(V.campi('preferences')));
  assert.deepEqual([...voci].filter((p) => !salvati.has(p)), [], 'voci che la pagina non sa salvare');
  assert.deepEqual([...salvati].filter((p) => !voci.has(p)), [], 'campi della pagina senza voce');
});

test('elenchi di siti: aggiungi, togli, solo, svuota; un nome senza estensione è un rifiuto col suo nome', () => {
  const b = (v) => P.buildPreferencePartial('siti_bloccati', v);
  const a = b('aggiungi facebook.com e https://www.YouTube.com/watch?v=1');
  assert.deepEqual(a.elenco.voci, ['facebook.com', 'youtube.com']);
  assert.equal(a.costo, 1, 'bloccare un sito stringe un freno (#1312)');
  assert.equal(b('togli tiktok.com').costo, 4, 'sbloccarlo lo toglie');
  assert.match(a.risk, /Apri comunque/);
  assert.equal(b('togli tiktok.com').elenco.op, 'togli');
  assert.equal(b('solo a.it, b.it').elenco.op, 'sostituisci');
  assert.deepEqual(b('svuota').elenco, { percorso: 'security.siteBlock.blacklist', op: 'sostituisci', voci: [], nome: 'Siti bloccati' });
  assert.match(b('blocca faceb').rifiuto, /«faceb» non è un dominio/);
  // Un nome noto senza estensione è il sito che vuol dire (#590.7).
  assert.deepEqual(b('blocca facebook').elenco.voci, ['facebook.com']);
  // Un nome accentato entra come dalla pagina Sicurezza, nella forma ASCII con cui il sito si confronta.
  assert.deepEqual(b('aggiungi münchen.de').elenco.voci, ['xn--mnchen-3ya.de']);
  assert.deepEqual(P.buildPreferencePartial('siti_fidati_cookie', 'https://www.Bücher.de/x').elenco.voci, ['xn--bcher-kva.de']);
  assert.ok(b('aggiungi <script>x</script>.com').rifiuto);
  const correnti = { security: { siteBlock: { blacklist: ['a.it'] } } };
  assert.deepEqual(P.applicaElenco(b('aggiungi b.it').elenco, correnti).partial.security.siteBlock.blacklist, ['a.it', 'b.it']);
  assert.match(P.applicaElenco(b('aggiungi a.it').elenco, correnti).invariato, /a\.it c'è già/);
  assert.match(P.applicaElenco(b('togli c.it').elenco, correnti).invariato, /c\.it non c'è.*contiene: a\.it/);
});

test('lettura: cercando un sito torna l\'elenco che lo contiene, anche oltre il tetto delle cento voci', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  const riga = (r) => r.righe.find((x) => x.startsWith('- domini in blacklist:')) || '';
  S.security.siteBlock.blacklist = ['tiktok.com', 'facebook.com'];
  assert.match(riga(V.righePerModello(S, { cerca: 'facebook.com' })), /facebook\.com/);
  assert.match(riga(V.righePerModello(S, { cerca: 'facebook' })), /facebook\.com/);
  // Un sito che non c'è: gli elenchi tornano lo stesso, così Filo può dire che non è bloccato.
  assert.match(riga(V.righePerModello(S, { cerca: 'youtube.com' })), /2 voci: tiktok\.com, facebook\.com/);
  S.security.siteBlock.blacklist = Array.from({ length: 150 }, (_, i) => `sito${i}.it`).concat('facebook.com');
  assert.match(riga(V.righePerModello(S, { cerca: 'siti bloccati' })), /e altri 51 \(chiedi con una parola del sito/);
  assert.match(riga(V.righePerModello(S, { cerca: 'facebook' })), /151 voci, con la ricerca: facebook\.com; elenco: facebook\.com, sito0\.it/);
});

test('un sito accentato si mostra come lo legge una persona: conferma, «c\'è già», lettura e segno del cambio', () => {
  const b = (v) => P.buildPreferencePartial('siti_bloccati', v);
  assert.equal(b('aggiungi münchen.de').label, 'Siti bloccati → aggiungi münchen.de');
  const correnti = { security: { siteBlock: { blacklist: ['xn--mnchen-3ya.de'] } } };
  assert.match(P.applicaElenco(b('aggiungi münchen.de').elenco, correnti).invariato, /münchen\.de c'è già \(adesso contiene: münchen\.de\)/);
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  S.security.siteBlock.blacklist = ['xn--mnchen-3ya.de'];
  const r = V.righePerModello(S, { cerca: 'münchen.de' });
  assert.match(r.righe.find((x) => x.startsWith('- domini in blacklist:')), /münchen\.de/);
  assert.ok(!r.righe.join('\n').includes('xn--'));
  assert.match(K.frase({ cambi: [{ chiave: 'security.siteBlock.blacklist', prima: [], dopo: ['xn--mnchen-3ya.de'] }] }), /aggiunto münchen\.de/);
});

test('i sei valori del colore delle tab: dentro il range si scrivono, fuori è un rifiuto col range', () => {
  for (const k of P.PARAMETRI_COLORE_TAB) assert.ok(globalThis.SN_TAB_COLOR.IDENTITY_PARAM_META.some((m) => m.key === k), k);
  assert.equal(P.PARAMETRI_COLORE_TAB.length, globalThis.SN_TAB_COLOR.IDENTITY_PARAM_META.length);
  assert.deepEqual(P.buildPreferencePartial('saturazione_tab', '0,8').partial, { tabColor: { saturazione_tab: 0.8 } });
  assert.match(P.buildPreferencePartial('bucket_tinta', '100').rifiuto, /da 2 a 48/);
});

test('«spegni» e «accendi» sono un sì e un no', () => {
  assert.equal(P.parsePrefBool('spegni'), false);
  assert.equal(P.parsePrefBool('accendi'), true);
  assert.deepEqual(P.buildPreferencePartial('blocco_pubblicita', 'spento').partial, { security: { adblock: { enabled: false } } });
});

test('le ore di inattività con la virgola restano quelle: «1,5» non diventa 15', () => {
  const ore = (v) => { const r = P.buildPreferencePartial('ore_inattivita', v); return r && r.partial ? r.partial.autoArchive.idleHours : r; };
  assert.equal(ore('1,5'), 2);
  assert.equal(ore('1.5'), 2);
  assert.equal(ore(2.5), 3);
  assert.equal(ore('12 ore'), 12);
  // Oltre il tetto è un rifiuto col numero, non un taglio a 168 (#949.5).
  assert.match(ore('1.000').rifiuto, /da 1 a 168, e 1\.000 è fuori/);
  assert.match(ore('-5').rifiuto, /da 1 a 168/);
  assert.match(ore('0').rifiuto, /da 1 a 168/);
});

test('LEGGI_IMPOSTAZIONI è uno strumento di sola lettura, e non lo chiede un sito', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.costoFor({ type: 'LEGGI_IMPOSTAZIONI', cerca: 'tema' }), 0);
  assert.ok(Tools.haRisultato('LEGGI_IMPOSTAZIONI'));
  const { azioneAmmessaDa } = require('../../src/main/services/impostazioniPerOrigine.js');
  assert.equal(azioneAmmessaDa({ type: 'LEGGI_IMPOSTAZIONI' }, 'https://esempio.it/'), false);
});

test('il blocco della pubblicità è nel manifesto delle capacità, e si dice che si chiede a Filo', () => {
  const Caps = globalThis.SN_CAPABILITIES;
  const ad = Caps.get('ad-block');
  assert.ok(ad, 'manca la voce ad-block');
  assert.match(ad.invoke, /chiedendolo a Filo/);
  assert.ok(Caps.get('settings-by-chat'));
});

test('una chiave detta a metà che indica più voci è un rifiuto con le chiavi, mai la prima che somiglia', () => {
  const r = P.buildPreferencePartial('pubblicità', false);
  assert.ok(r && r.rifiuto, '«pubblicità» ha cambiato una voce a caso');
  // L'utente legge i nomi della pagina; le chiavi vanno solo al modello.
  assert.match(r.rifiuto, /salta le pubblicità dei video/);
  assert.match(r.rifiuto, /blocco di pubblicità e tracker/);
  assert.doesNotMatch(r.rifiuto, /_|chiave esatta/);
  assert.match(r.perModello, /salta_pubblicita/);
  assert.match(r.perModello, /blocco_pubblicita/);
  assert.ok(P.buildPreferencePartial('siti', false).rifiuto);
  // Scritta con l'accento o il trattino basso, o contenendo per intero una chiave, resta quella voce.
  assert.deepEqual(P.buildPreferencePartial('blocco_pubblicità', false).partial, { security: { adblock: { enabled: false } } });
  assert.deepEqual(P.buildPreferencePartial('adblocker', false).partial, { security: { adblock: { enabled: false } } });
  assert.deepEqual(P.buildPreferencePartial('tracker', false).partial, { security: { adblock: { enabled: false } } });
  // Ogni chiave dichiarata resta raggiungibile da sola.
  for (const s of P.PREF_SETTERS.filter((x) => !(typeof x.nascosta === 'function' && x.nascosta()))) {
    const r2= P.buildPreferencePartial(s.keys[0], 'x');
    assert.ok(!(r2 && r2.rifiuto && /più impostazioni/.test(r2.rifiuto)), `${s.keys[0]} risulta ambigua`);
  }
});

const CODICE = /=>|\$\{|function|undefined|\[object/;

test('#1921.2 ogni voce del catalogo ha un nome da leggere, anche quando si parla di tutte insieme («base.*»)', () => {
  const nomi = Object.keys(K.VOCI).map((k) => {
    const { nome } = K.voce(k);
    assert.equal(typeof nome, 'string', `${k}: il nome non è un testo`);
    assert.ok(nome.trim() && !CODICE.test(nome), `${k}: «${nome}»`);
    return nome;
  });
  assert.equal(new Set(nomi).size, nomi.length, 'due voci con lo stesso nome');
  // La singola resta col suo.
  assert.match(K.voce('models.filo_chat').nome, /^modello per «.+»$/);
});

test('#1921.2 il rifiuto di una chiave a metà e di un valore dice i nomi, mai il codice', () => {
  const nomi = (chiave) => P.buildPreferencePartial(chiave, 'x').rifiuto;
  assert.match(nomi('modello'), /«modello di una funzione»/);
  assert.match(nomi('applicazioni'), /«cosa può fare Filo in ogni applicazione del computer»/);
  for (const s of P.PREF_SETTERS) {
    for (const parola of s.keys.flatMap((k) => k.split(/[ _]/))) {
      const r = P.buildPreferencePartial(parola, 'x');
      if (r && r.rifiuto) assert.doesNotMatch(r.rifiuto, CODICE, parola);
    }
    assert.doesNotMatch(P.spiegaNonValida(s.keys[0], 'x').rifiuto, CODICE, s.keys[0]);
  }
  assert.match(P.spiegaNonValida('modello_funzione', '').rifiuto, /che «modello di una funzione» accetta/);
  // Il nome mostrato vale come la chiave.
  assert.ok(P.buildPreferencePartial('cosa può fare Filo in ogni applicazione del computer', 'Excel: usa').partial.altreApp);
});

test('le voci di lettura tornano automatiche con «predefinita», «di serie» o un no, invece di salvarle come nome', () => {
  for (const v of ['predefinita', 'predefinito', 'di serie', 'automatica', 'nessuna', false, 'no']) {
    assert.equal(P.buildPreferencePartial('voce_modello', v).partial.tts.modelVoice, '', `voce naturale «${v}»`);
    assert.equal(P.buildPreferencePartial('voce', v).partial.tts.voice, '', `voce di riserva «${v}»`);
  }
  assert.equal(P.buildPreferencePartial('voce', 'Microsoft Elsa').partial.tts.voice, 'Microsoft Elsa');
});

test('un nome comune a più voci decide con le altre parole: «siti fidati per i download» sono i programmi, «siti fidati» da solo è ambiguo', () => {
  const lista = (k) => { const b = P.buildPreferencePartial(k, 'aggiungi a.it'); return b && b.elenco ? b.elenco.percorso : (b && b.rifiuto ? 'ambigua' : null); };
  assert.equal(lista('siti fidati per i download'), 'security.downloads.trustedSites');
  assert.equal(lista('siti fidati dei programmi'), 'security.downloads.trustedSites');
  assert.equal(lista('siti fidati per i cookie'), 'security.cookies.trustedSites');
  assert.equal(lista('siti fidati'), 'ambigua');
  assert.equal(lista('siti fidati per gli eseguibili'), 'ambigua');
  // Il nome che la lettura mostra vale come la chiave.
  assert.deepEqual(P.buildPreferencePartial('blocco di pubblicità e tracker', false).partial, { security: { adblock: { enabled: false } } });
  assert.equal(P.buildPreferencePartial('voce di riserva della lettura', 'Alice').partial.tts.voice, 'Alice');
});

test('una chiave o un valore che non si applicano hanno il loro perché, per l\'utente e per il modello', () => {
  assert.equal(P.buildPreferencePartial('fingerprint', false), null);
  const v = P.spiegaNonValida('fingerprint', false);
  assert.match(v.rifiuto, /«false» non è un valore che «protezione dal fingerprinting» accetta/);
  assert.match(v.perModello, /"off" \| "default" \| "privacy"/);
  const k = P.spiegaNonValida('boh', 1);
  assert.match(k.rifiuto, /«boh» non è un'impostazione/);
  assert.match(k.perModello, /impostazioni\(leggi\)/);
});

test('un\'ora di inattività si scrive al singolare', () => {
  assert.equal(P.buildPreferencePartial('ore_inattivita', '1').label, 'Archivia dopo 1 ora di inattività');
  assert.equal(P.buildPreferencePartial('ore_inattivita', '3').label, 'Archivia dopo 3 ore di inattività');
});

test('la domanda dell\'utente passata com\'è come ricerca: il pezzo eliso e la punteggiatura non sono parole da cercare', () => {
  const s = { security: { adblock: { enabled: false }, siteBlock: { blacklist: ['facebook.com'] } } };
  const tutto = V.righePerModello(s, { cerca: 'com\'è impostato?', sistema: 'linux' });
  assert.equal(tutto.trovate, tutto.totale);
  assert.ok(tutto.righe.includes('- blocco di pubblicità e tracker: spento [chiave blocco_pubblicita, chiede conferma]'));
  assert.ok(!tutto.righe.join('\n').includes('con la ricerca'), '«com» di «com\'è» non è un sito da cercare');
  const tema = V.righePerModello({ theme: 'dark' }, { cerca: 'che tema ho?' });
  assert.ok(tema.trovate > 0 && tema.trovate < tema.totale);
  // Una lettura mirata porta anche i valori ammessi: la chiave sola non basta più a cambiarla (#1564, gli strumenti
  // non li elencano).
  assert.ok(tema.righe.includes('- tema: scuro [chiave tema; valori: "sistema" | "chiaro" | "scuro"]'));
  const anteprima = V.righePerModello({}, { cerca: 'com\'è la dimensione dell\'anteprima?' }).righe.join('\n');
  assert.match(anteprima, /dimensione dell'anteprima delle schede: media/);
  assert.doesNotMatch(anteprima, /stile dell'agente|IP locale/);
});

test('le ore di inattività capiscono l\'unità detta: «2 giorni» sono 48 ore, «una settimana» 168', () => {
  const ore = (v) => { const r = P.buildPreferencePartial('ore_inattivita', v); return r && r.partial ? r.partial.autoArchive.idleHours : r; };
  assert.equal(ore('2 giorni'), 48);
  assert.equal(ore('un giorno'), 24);
  assert.equal(ore('una settimana'), 168);
  assert.equal(ore('1 settimana'), 168);
  assert.equal(ore('90 minuti'), 2);
  assert.equal(ore('mezza giornata'), 12);
  assert.equal(ore('12 ore'), 12);
  assert.equal(ore(3), 3);
  assert.equal(ore('mai'), null);
});

// #835 — una voce che vale solo con l'interruttore principale acceso, chiesta con quello spento: l'esito lo dice.
test('bloccare un sito o accendere una voce sotto un interruttore spento porta l\'avviso, acceso no', () => {
  const spento = { security: { siteBlock: { enabled: false, blacklist: [] }, safeBrowse: { enabled: false } } };
  const acceso = { security: { siteBlock: { enabled: true, blacklist: [] }, safeBrowse: { enabled: true } } };
  for (const [k, v, chiave] of [
    ['siti_bloccati', 'aggiungi example.org', 'blocco_siti'],
    ['siti_bloccati', 'solo example.org', 'blocco_siti'],
    ['liste_pubbliche_blocco', 'sì', 'blocco_siti'],
    ['giudizio_ai_siti', 'sì', 'navigazione_sicura'],
    ['controlli_rete_siti', 'sì', 'navigazione_sicura'],
  ]) {
    const r = P.buildPreferencePartial(k, v, { attuali: spento });
    assert.match(r.avviso || '', /spento/, `${k} ${v}: l'avviso manca`);
    assert.ok(r.avviso.includes(chiave), `${k}: l'avviso nomina la chiave per riaccenderlo`);
    assert.ok(P.setterDellaChiave(chiave), `${chiave} è una chiave vera`);
    assert.equal(P.buildPreferencePartial(k, v, { attuali: acceso }).avviso, undefined, `${k} ${v}: niente avviso a interruttore acceso`);
    assert.equal(P.buildPreferencePartial(k, v).avviso, undefined, `${k} ${v}: senza le impostazioni non si inventa`);
  }
  assert.equal(P.buildPreferencePartial('siti_bloccati', 'togli example.org', { attuali: spento }).avviso, undefined);
  assert.equal(P.buildPreferencePartial('giudizio_ai_siti', 'no', { attuali: spento }).avviso, undefined);
});

test('#1698 la lettura non porta un jolly come riga sua: niente codice al posto del nome, niente «quello predefinito» finto', () => {
  for (const v of V.voci()) {
    assert.ok(!v.percorso.endsWith('.*'), `${v.percorso}: un jolly letto come una voce`);
    assert.doesNotMatch(String(v.nome), /=>|\$\{/, `${v.percorso}: il nome è del codice`);
  }
  const righe = V.righePerModello({ modelliScelti: { filo_chat: 'kimi' } }, { cerca: 'che modello usi per la chat' }).righe.join('\n');
  assert.doesNotMatch(righe, /quello predefinito/);
});

test('#1698 i prezzi del registro si preparano con la stessa ricerca che sceglie le righe', () => {
  const altrove = { registroModelli: ['kimi → moonshotai/kimi-k2'], modelliFunzioni: ['Home — chat con Filo: kimi'] };
  for (const cerca of ['quanto costa kimi?', 'usa un modello più economico per i riassunti', 'che modelli ci sono nel registro', '']) {
    assert.ok(V.percorsiTrovati({}, { cerca, altrove }).includes('registroModelli'), `«${cerca}» non prepara i prezzi`);
  }
  assert.ok(!V.percorsiTrovati({}, { cerca: 'tema scuro', altrove }).includes('registroModelli'));
});

test('#1804.2 chi legge il modello di una funzione col suo solo nome riceve anche il registro per cambiarlo', () => {
  const altrove = { registroModelli: ['kimi → moonshotai/kimi-k2'], modelliFunzioni: ['Correttore: kimi'] };
  for (const cerca of ['correttore', 'velocità correttore', 'deck builder', 'modello della dettatura']) {
    const trovati = V.percorsiTrovati({}, { cerca, altrove });
    assert.ok(trovati.includes('modelliFunzioni'), `«${cerca}» non trova il modello della funzione`);
    assert.ok(trovati.includes('registroModelli'), `«${cerca}» non porta il registro`);
    assert.match(V.righePerModello({}, { cerca, altrove }).righe.join('\n'), /registro dei modelli[^\n]*kimi → moonshotai\/kimi-k2/);
  }
});

// #3254 — la stessa stima sta accanto all'interruttore e nella descrizione che la chat legge.
test('il costo al mese detto in chat è quello scritto accanto all\'interruttore', () => {
  const COSTO = /circa ([\d,.]+) \$ al mese/;
  const html = fs.readFileSync(path.join(radice, HTML.preferences), 'utf8');
  let quante = 0;
  for (const s of P.PREF_SETTERS) {
    const [, detto] = COSTO.exec(s.aiuto) || [];
    const id = detto && Object.entries(V.PAGINE.preferences.campi).find(([, p]) => (s.scrive || []).includes(p))?.[0];
    if (!id) continue;
    const riga = html.slice(html.indexOf(`id="${id}"`)).split('</label>')[0];
    assert.equal((COSTO.exec(riga) || [])[1], detto, `${id}: in chat «${detto} $», nella pagina un'altra cifra`);
    quante += 1;
  }
  assert.ok(quante >= 2, 'nessuna stima trovata: la prova non guarda più niente');
});

// #1117 — il livello di autonomia è una voce di Preferenze come le altre: la chat lo legge con nome e frase, e la chiave
// con cui lo cambia è quella del setter.
test('#1117: il livello di autonomia ha la sua voce in Preferenze, si legge col nome e la frase e si cambia con la chiave autonomia', () => {
  const A = globalThis.SN_AUTONOMIA;
  const voce = V.voci().find((v) => v.percorso === 'autonomia.livello');
  assert.ok(voce, 'la voce del livello di autonomia manca');
  assert.equal(voce.pagina, 'preferences');
  assert.equal(voce.chiave, 'autonomia');
  assert.equal(voce.conferma, true);
  assert.ok(V.PAGINE.preferences.gruppi.autonomia === 'autonomia.livello', 'la voce sta sulla sezione #autonomia di Preferenze');
  for (const [salvato, atteso] of [[undefined, 'default'], ['conservativo', 'conservativo'], ['automatico', 'automatico'], ['yolo', 'automatico']]) {
    const info = A.infoLivello(atteso);
    const { righe } = V.righePerModello({ autonomia: { livello: salvato } }, { cerca: 'su che livello di autonomia sei?' });
    const riga = righe.find((r) => r.startsWith('- livello di autonomia'));
    assert.ok(riga, `con ${salvato}: la lettura non porta la voce del livello`);
    assert.ok(riga.includes(`${info.nome} (id ${info.id}): ${info.frase}`), `con ${salvato}: ${riga}`);
    assert.match(riga, /\[chiave autonomia; valori: [^\]]*conferma/);
  }
});
