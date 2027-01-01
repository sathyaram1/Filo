// Quando si installa un aggiornamento scaricato: le decisioni, senza Electron, disco né rete.
// Il ricordo su disco, l'installatore e la finestra li tocca src/main/updater.js.
// Regole: tests/unit/aggiornamentoRegole.test.mjs.
'use strict';

if (!globalThis.SN_VERSIONI_RITIRATE) require('../shared/versioniRitirate.js');
const { parti, confrontaVersioni, versionePulita, ordinate } = globalThis.SN_VERSIONI_RITIRATE;

const MODI = ['avvio', 'chiusura'];
const MODO_PREDEFINITO = 'avvio';
// Veloce: ogni versione, di solito una a notte. Stabile: solo la minor del lunedì, X.Y.0 (SPEC-DOMANDE.md §4.2).
const CANALI = ['veloce', 'stabile'];
const CANALE_PREDEFINITO = 'veloce';
// Dopo il secondo fallimento Filo non ritenta più da solo: restano l'avviso col link e il pulsante.
const TENTATIVI_DA_SOLI = 2;

// Il numero che electron-updater confronta viene da latest.yml, l'etichetta dalla release segnata «latest»: diversi,
// la release è stata spostata o riscritta e non si scarica (#1119). Senza etichetta non si può dire, quindi no.
function etichettaCoincide(info) {
  const versione = info && info.version;
  const tag = info && info.tag;
  if (typeof versione !== 'string' || !versione || typeof tag !== 'string') return false;
  return tag.replace(/^v/, '') === versione;
}

// I file si scaricano dalla cartella della release etichettata: un «/», un «\», un «%» (un «..» codificato) o un «..»
// nel nome li prenderebbe da un'altra release, con l'etichetta giusta e l'installatore sbagliato (#1119).
function nomeNellaRelease(nome) {
  return typeof nome === 'string' && /^[^/\\%]+$/.test(nome) && !nome.includes('..');
}

function fileDellaRelease(info) {
  if (!info || typeof info !== 'object') return false;
  const nomi = [];
  if (info.files != null) {
    if (!Array.isArray(info.files)) return false;
    for (const f of info.files) nomi.push(f && f.url);
  }
  if (info.path != null) nomi.push(info.path);
  if (info.packages != null) {
    if (typeof info.packages !== 'object') return false;
    for (const p of Object.values(info.packages)) nomi.push(p && p.path);
  }
  return nomi.every(nomeNellaRelease);
}

// L'unica domanda «questa versione si può scaricare?»: numero uguale all'etichetta e file dentro quella release.
function releaseCoerente(info) {
  return etichettaCoincide(info) && fileDellaRelease(info);
}

function canaleScelto(impostazioni) {
  const c = impostazioni && impostazioni.aggiornamenti && impostazioni.aggiornamenti.canale;
  return CANALI.includes(c) ? c : CANALE_PREDEFINITO;
}

// L'unica domanda «questa versione è del canale scelto?», per ogni porta: trovarla, scaricarla, installarla.
function versioneDelCanale(versione, canale) {
  const p = parti(versione);
  if (!p) return false;
  return canale !== 'stabile' || p[2] === 0;
}

// La stabile più nuova, dal tag della release più recente: le minor escono solo il lunedì e la patch riparte da zero,
// quindi è la X.Y.0 della sua serie. Una settimana saltata lascia la serie com'è, e la stabile resta quella di prima.
function tagStabile(tag) {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(String(tag == null ? '' : tag));
  return m ? `v${Number(m[1])}.${Number(m[2])}.0` : null;
}

// Dove si scarica a mano `versione`. Il sito dà l'ultima uscita, sullo stabile quasi sempre una patch del veloce:
// la minor si prende dalla sua pagina, sotto il tag protetto. `nome` è come lo legge l'utente.
const PAGINA_DOWNLOAD = 'https://filo.red';
const PAGINA_RELEASE = 'https://github.com/sathyaram1/Filo/releases/tag/';
function doveScaricare(versione, canale) {
  const p = parti(versione);
  const url = canale === 'stabile' && p && p[2] === 0 ? `${PAGINA_RELEASE}v${p[0]}.${p[1]}.0` : PAGINA_DOWNLOAD;
  return { url, nome: url.replace('https://', '') };
}

function modoScelto(impostazioni) {
  const m = impostazioni && impostazioni.aggiornamenti && impostazioni.aggiornamenti.installa;
  return MODI.includes(m) ? m : MODO_PREDEFINITO;
}

// ── A Filo aperto (#3013): il controllo si ripete, e al risveglio dalla sospensione si rifà ──
// Qualche minuto a caso sopra l'intervallo: i Filo accesi insieme non chiedono a GitHub tutti nello stesso istante.
const SCARTO_MS = 10 * 60 * 1000;
// Al risveglio la rete torna dopo qualche secondo; un controllo riuscito da meno di mezz'ora non si ripete.
const ATTESA_RISVEGLIO_MS = 30 * 1000;
const RISVEGLIO_RECENTE_MS = 30 * 60 * 1000;

function oreScelte(impostazioni) {
  if (!globalThis.SN_CONST) require('../shared/constants.js');
  return globalThis.SN_CONST.oreControlloAggiornamenti(impostazioni);
}

function attesaControllo(ore, casuale = 0) {
  const c = Number(casuale);
  return Math.round(Number(ore) * 3600 * 1000 + (Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0) * SCARTO_MS);
}

function controllaAlRisveglio({ ultimoRiuscito = null, ora } = {}) {
  return !Number.isFinite(ultimoRiuscito) || ora - ultimoRiuscito >= RISVEGLIO_RECENTE_MS;
}

// Il ramo di piattaforma intero: cosa succede alla chiusura, all'avvio e col pulsante.
function piano(piattaforma, modo) {
  if (piattaforma === 'win32') {
    // Alla chiusura l'installatore toglie Filo.exe per una decina di secondi senza che si veda (#1039).
    const chiusura = modo === 'chiusura';
    return { allaChiusura: chiusura, allAvvio: !chiusura, pulsante: 'installatore' };
  }
  // Su Mac installa il meccanismo di sistema, che oggi rifiuta la firma: niente pulsante, resta l'avviso.
  if (piattaforma === 'darwin') return { allaChiusura: true, allAvvio: false, pulsante: null };
  // Su Linux si riscrive l'AppImage in un attimo: il pulsante c'è solo se quel file si può riscrivere.
  if (piattaforma === 'linux') return { allaChiusura: true, allAvvio: false, pulsante: 'appimage' };
  return { allaChiusura: false, allAvvio: false, pulsante: null };
}

const NOMI_SISTEMA = { win32: 'Windows', darwin: 'Mac', linux: 'Linux' };

// La scelta apertura/chiusura vale solo dove i due piani differiscono: altrove chiederla, o leggerla, non dice il vero.
function sceltaNonVale(piattaforma) {
  const a = piano(piattaforma, 'avvio');
  const c = piano(piattaforma, 'chiusura');
  if (a.allAvvio !== c.allAvvio || a.allaChiusura !== c.allaChiusura) return null;
  const dove = NOMI_SISTEMA[piattaforma] ? `su ${NOMI_SISTEMA[piattaforma]}` : 'qui';
  const come = !a.pulsante ? 'una versione nuova di Filo non si installa da sola: si scarica da filo.red'
    : a.allaChiusura ? 'una versione nuova di Filo si installa quando lo chiudi' : 'Filo non si aggiorna da solo';
  return `la scelta di quando installare gli aggiornamenti c'è solo su Windows: ${dove} ${come}`;
}

function haPulsante(piattaforma, { appImageScrivibile = false } = {}) {
  const p = piano(piattaforma, MODO_PREDEFINITO).pulsante;
  return p === 'installatore' || (p === 'appimage' && appImageScrivibile === true);
}

function intero(n) {
  const x = Math.floor(Number(n));
  return Number.isFinite(x) && x > 0 ? x : 0;
}

function normalizza(p) {
  if (!p || typeof p !== 'object' || !parti(p.versione) || !p.file || !p.sha512) return null;
  return {
    versione: String(p.versione),
    file: String(p.file),
    sha512: String(p.sha512),
    amministratore: p.amministratore === true,
    tentativi: intero(p.tentativi),
    falliti: Math.min(intero(p.falliti), intero(p.tentativi)),
    // Da quando è pronta, se a computer fermo si è già provato a installarla, e se l'utente ha detto di no (#4296).
    ...(intero(p.dal) ? { dal: intero(p.dal) } : {}),
    ...(p.daFermo === true ? { daFermo: true } : {}),
    ...(p.rifiutata === true ? { rifiutata: true } : {}),
  };
}

// ── A computer fermo (#4296): Filo si installa da sé e si riapre com'era, una volta sola per versione ──
const CARTA_DOPO_MS = 24 * 3600 * 1000;

function minutiFermo(impostazioni) {
  if (!globalThis.SN_CONST) require('../shared/constants.js');
  return globalThis.SN_CONST.minutiFermoAggiornamenti(impostazioni);
}

// Chi vuole i permessi di amministratore fa comparire una richiesta di Windows: a computer fermo resterebbe lì.
function daFermo({ pronto, piattaforma, appImageScrivibile = false, automatici = true } = {}) {
  const p = normalizza(pronto);
  return !!p && automatici !== false && !p.daFermo && !p.rifiutata && !p.amministratore && haPulsante(piattaforma, { appImageScrivibile });
}

// La carta «Riavvia e aggiorna» serve quando il momento non è arrivato in un giorno, o non arriverà più.
function cartaDovuta({ ora, ...di } = {}) {
  if (!daFermo(di)) return true;
  const dal = normalizza(di.pronto).dal;
  return !!dal && ora - dal >= CARTA_DOPO_MS;
}

// La stessa versione con lo stesso file tiene il conto dei tentativi; una versione nuova riparte da zero.
function ricordaScaricato(prec, nuovo) {
  const n = normalizza({ ...(nuovo || {}), tentativi: 0, falliti: 0 });
  const p = normalizza(prec);
  if (!n) return p;
  if (p && p.versione === n.versione && p.sha512 === n.sha512) return { ...(n.dal ? { dal: n.dal } : {}), ...p, file: n.file, amministratore: n.amministratore };
  return n;
}

function contaTentativo(pronto, { fermo = false } = {}) {
  const p = normalizza(pronto);
  return p ? { ...p, tentativi: p.tentativi + 1, ...(fermo ? { daFermo: true } : {}) } : null;
}

// `pronto: null` vuol dire «togli il ricordo». `avvisa`: è il secondo fallimento, l'utente lo legge fra le notifiche.
// Dopo un fallimento Filo si apre sempre normalmente: due installatori di fila lascerebbero l'utente senza Filo.
// Con «Installa gli aggiornamenti da solo» spento (#786) si installa solo la versione `chiesta` con «Installa».
// Una versione scaricata prima di passare al canale stabile, e che lì non esce, si dimentica.
function decidiAllAvvio({ piattaforma, versioneInUso, modo, pronto, installatoreValido = true, automatici = true, chiesta = null, canale = CANALE_PREDEFINITO } = {}) {
  const p = normalizza(pronto);
  const apri = (resta, avvisa = false) => ({ azione: 'apri', pronto: resta, avvisa });
  if (!p || !versioneDelCanale(p.versione, canale)) return apri(null);
  const cmp = confrontaVersioni(p.versione, versioneInUso);
  if (cmp == null || cmp <= 0) return apri(null);
  if (p.tentativi > p.falliti) {
    const dopo = { ...p, falliti: p.tentativi };
    return apri(dopo, dopo.falliti >= TENTATIVI_DA_SOLI);
  }
  if (!piano(piattaforma, modo).allAvvio || p.tentativi >= TENTATIVI_DA_SOLI) return apri(p);
  if ((automatici === false || p.rifiutata) && chiesta !== p.versione) return apri(p);
  if (installatoreValido !== true) return apri(null);
  return { azione: 'installa', pronto: { ...p, tentativi: p.tentativi + 1 }, avvisa: false };
}

// Il testo dell'avviso discreto quando la versione nuova è scaricata; null dove il pulsante non c'è.
// `daSolo: false`: l'installazione automatica è spenta e la versione non è stata chiesta, resta solo il pulsante.
// `motivo`: perché a computer fermo Filo non si è ancora installato (#4296).
function fraseScaricato({ versione, piattaforma, modo, pronto, appImageScrivibile = false, daSolo = true, motivo = '' } = {}) {
  if (!parti(versione) || !haPulsante(piattaforma, { appImageScrivibile })) return null;
  const v = String(versione);
  const sua = normalizza(pronto);
  const mio = sua && sua.versione === v ? sua : null;
  if (daSolo === false || (mio && mio.rifiutata)) return `Filo ${v} è pronto da installare.`;
  if (motivo) return `La versione ${v} aspetta: ${motivo}.`;
  if (mio && mio.daFermo) return `La versione ${v} non è riuscita a installarsi da sola mentre non c'eri.`;
  if (piattaforma === 'win32') {
    if (modo === 'chiusura') return `Filo ${v} è pronto: si installa quando chiudi Filo.`;
    return !mio || mio.tentativi < TENTATIVI_DA_SOLI
      ? `Filo ${v} è pronto: si installa la prossima volta che apri Filo, in una decina di secondi.`
      : `Filo ${v} è pronto da installare.`;
  }
  return `Filo ${v} è pronto: si installa quando chiudi Filo.`;
}

// La risposta della chat a «che versione hai?» e «perché non ti sei aggiornato?» (#4296).
function fraseStato({ versioneInUso, ultimo = null, pronta = null, attesa = null, scarica = null }) {
  const suo = ultimo && ultimo.versione === versioneInUso && Number.isFinite(ultimo.ora) ? ultimo : null;
  const quando = suo ? new Date(suo.ora).toLocaleString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const frasi = [`La versione in uso è la ${versioneInUso || '—'}${suo ? `, installata ${suo.daSolo ? 'da Filo da solo, a computer fermo, ' : ''}${quando}` : ''}.`];
  if (pronta) frasi.push(attesa ? `La ${pronta} è pronta e aspetta: ${attesa}.` : `La ${pronta} è pronta da installare con «aggiornati».`);
  else if (scarica) frasi.push(`La ${scarica} si sta scaricando.`);
  return frasi.join(' ');
}

// Solo i tag v* sono protetti su GitHub, e l'aggiornatore prende la release «più recente» qualunque tag abbia:
// una release sotto un altro tag, creata da un ramo, non si installa (#1073). Senza tag (provider non GitHub) passa.
function tagAccettato(info) {
  if (!info || info.tag == null) return true;
  return String(info.tag) === `v${info.version}`;
}

// Il tag della release più recente come lo dice GitHub: il «tag:» di latest.yml lo scrive chi crea la release (#1073).
function tagDiGitHubAccettato(tag, versione) {
  return typeof tag === 'string' && !!parti(versione) && tag === `v${versione}`;
}

function segmento(s) {
  try { return decodeURIComponent(s); } catch { return null; }
}

// Il tag e i percorsi dentro latest.yml li scrive chi ha creato la release: «tag: v99.0.0» e «../x1/…» portano
// altrove. Conta dove stanno davvero i file da scaricare: solo sotto il tag protetto v<versione> del nostro repo (#1073).
function fileDiRilascio({ versione, urls, owner, repo, host = 'github.com' } = {}) {
  if (!parti(versione) || !owner || !repo || !Array.isArray(urls) || !urls.length) return false;
  const attesi = [String(owner), String(repo), 'releases', 'download', `v${versione}`];
  return urls.every((u) => {
    let x;
    try { x = new URL(String(u)); } catch { return false; }
    if (x.protocol !== 'https:' || x.hostname !== host || x.username || x.password) return false;
    const seg = x.pathname.split('/').slice(1).map(segmento);
    const nome = seg[5];
    return seg.length === 6 && attesi.every((a, i) => seg[i] === a)
      && typeof nome === 'string' && nome !== '' && nome !== '.' && nome !== '..' && !/[/\\]/.test(nome);
  });
}

// L'àncora (#1501): per ogni tag, l'impronta di ogni file scritta una volta dal server dopo averlo riscaricato. Chi
// riscrive allegati e latest.yml con un token del repo non la tocca. Lettura pubblica, scrittura mai da un client.
const COLLEZIONE_ANCORE = 'ancoreRilascio';

const proprio = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

// Il documento come lo dà Firestore (REST): { nome: sha512 }. Una voce fuori forma non conta, e il suo file non passa.
function impronteDellAncora(doc) {
  const voci = doc && doc.fields && doc.fields.file && doc.fields.file.mapValue && doc.fields.file.mapValue.fields;
  const out = Object.create(null);
  if (!voci || typeof voci !== 'object') return out;
  for (const nome of Object.keys(voci)) {
    const v = voci[nome] && voci[nome].mapValue && voci[nome].mapValue.fields;
    const sha = v && v.sha512 && v.sha512.stringValue;
    if (typeof sha === 'string' && sha) out[nome] = sha;
  }
  return out;
}

// I file che electron-updater può scaricare da questo feed, coi nomi e le impronte scritti nel yml: `files`, o `path`
// quando manca, e ogni pacchetto.
function fileDaAncorare(info) {
  if (!info || typeof info !== 'object') return [];
  const voce = (f, campo) => ({ nome: f && f[campo], sha512: f && f.sha512 });
  const lista = Array.isArray(info.files) && info.files.length ? info.files.map((f) => voce(f, 'url'))
    : info.path != null ? [voce(info, 'path')] : [];
  if (info.packages && typeof info.packages === 'object') {
    for (const p of Object.values(info.packages)) lista.push(voce(p, 'path'));
  }
  return lista;
}

// `ancora`: { letta: false } se Firestore non ha risposto; { letta: true, impronte, altre } se sì, con `impronte` null
// quando questa release non ha documento e `altre` vero se ne esiste almeno uno. Raccolta vuota: il server non ha
// ancorato ancora niente. Il controllo si accende da solo alla prima àncora, e il server non ne cancella.
// `file`: [{ nome, sha512 }], tutti quelli che il feed elenca. Esiti: coincide, spenta, manca, diversa, illeggibile.
// `manca` non è un rifiuto (#3779): fra la pubblicazione e l'àncora passano minuti, e Mac e Linux arrivano dopo Windows.
function esitoAncora({ file, ancora } = {}) {
  if (!ancora || ancora.letta !== true) return { esito: 'illeggibile' };
  if (!ancora.impronte) return ancora.altre === false ? { esito: 'spenta' } : { esito: 'manca' };
  if (!Array.isArray(file) || !file.length) return { esito: 'diversa', nome: null };
  let senza = null;
  for (const f of file) {
    const nome = f && typeof f.nome === 'string' ? f.nome : null;
    const sha = f && typeof f.sha512 === 'string' ? f.sha512 : '';
    if (!nome || !sha) return { esito: 'diversa', nome };
    if (!proprio(ancora.impronte, nome)) senza = senza || nome;
    else if (ancora.impronte[nome] !== sha) return { esito: 'diversa', nome };
  }
  return senza ? { esito: 'manca', nome: senza } : { esito: 'coincide' };
}

// L'impronta che il ricordo tiene per l'installazione all'avvio: con l'àncora accesa solo una delle impronte ancorate
// di quella versione, o niente ricordo. `ancora` null: controllo spento, vale quella del feed come prima.
function improntaDaRicordare({ versione, sha512, ancora } = {}) {
  if (!ancora) return sha512 || null;
  if (!sha512 || !ancora.impronte || ancora.versione !== versione) return null;
  return Object.values(ancora.impronte).includes(sha512) ? sha512 : null;
}

// ── Le versioni ritirate (#2120): un elenco che scrive solo l'owner da Gestione, a parte dall'àncora, che resta com'è ──
const DOC_RITIRATE = 'config/versioniRitirate';

// L'elenco dal documento come lo dà Firestore (REST), dalla più nuova. Una voce fuori forma non conta.
function ritirateDelDocumento(doc) {
  const voci = doc && doc.fields && doc.fields.versioni && doc.fields.versioni.arrayValue && doc.fields.versioni.arrayValue.values;
  const pulite = (Array.isArray(voci) ? voci : []).map((v) => versionePulita(v && v.stringValue)).filter(Boolean);
  return ordinate(pulite);
}

function eRitirata(versione, ritirate) {
  const v = versionePulita(versione);
  return !!v && Array.isArray(ritirate) && ritirate.includes(v);
}

// Le versioni buone da provare quando l'ultima pubblicata è ritirata, dalla più nuova: fra quella e la versione in uso.
// Mai sotto quella in uso: i dati scritti da una versione nuova quelle vecchie non li leggono tutti (#2120).
function sostituteDi({ ritirata, ancorate, ritirate, versioneInUso, canale = CANALE_PREDEFINITO }) {
  return ordinate((ancorate || []).map(versionePulita).filter(Boolean)).filter((v) => !eRitirata(v, ritirate)
    && versioneDelCanale(v, canale) && confrontaVersioni(v, ritirata) < 0 && confrontaVersioni(v, versioneInUso) > 0);
}

// L'avviso a chi ha una versione ritirata: dice come arriverà quella che la sostituisce, che dipende da sistema e scelta.
function fraseRitirata({ versione, piattaforma, appImageScrivibile = false, automatici = true }) {
  const dopo = !haPulsante(piattaforma, { appImageScrivibile }) ? 'Quando c\'è la versione che la sostituisce trovi qui l\'avviso per scaricarla.'
    : automatici ? 'La versione che la sostituisce la scarico da solo appena c\'è, e te lo dico qui.'
      : 'Quando c\'è la versione che la sostituisce la trovi qui con «Installa».';
  return `La versione ${versione} di Filo, quella che hai, è stata ritirata perché ha un problema.\n${dopo}`;
}

module.exports = {
  DOC_RITIRATE, versionePulita, ritirateDelDocumento, ordinate, eRitirata, sostituteDi, fraseRitirata,
  MODI, MODO_PREDEFINITO, TENTATIVI_DA_SOLI, CANALI, CANALE_PREDEFINITO, COLLEZIONE_ANCORE, SCARTO_MS, ATTESA_RISVEGLIO_MS, RISVEGLIO_RECENTE_MS,
  oreScelte, attesaControllo, controllaAlRisveglio,
  confrontaVersioni, etichettaCoincide, fileDellaRelease, releaseCoerente, modoScelto, piano, sceltaNonVale, haPulsante,
  canaleScelto, versioneDelCanale, tagStabile, PAGINA_DOWNLOAD, PAGINA_RELEASE, doveScaricare,
  CARTA_DOPO_MS, minutiFermo, daFermo, cartaDovuta,
  ricordaScaricato, contaTentativo, decidiAllAvvio, fraseScaricato, fraseStato, tagAccettato, tagDiGitHubAccettato, fileDiRilascio,
  impronteDellAncora, fileDaAncorare, esitoAncora, improntaDaRicordare,
};
