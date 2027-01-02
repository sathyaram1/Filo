// Cosa la home può dire al modello di pagine, file e schede (#1589.9): il suo messaggio non lo chiede nessuno, quindi dove
// il livello di privacy chiede prima arriva al più il nome del sito. Si decide mentre la home si scrive, coi livelli di
// adesso. Prove: tests/unit/homeRiservata.test.mjs.
'use strict';

const path = require('node:path');
const { stessoPercorso } = require('./stessoPercorso');

const D = () => globalThis.SN_DELICATE;

// Da dove viene un file, per ricordarlo accanto al suo nome: di ogni pagina coinvolta il sito, la classe che aveva e se
// era della rete di casa. Mai l'indirizzo: il ricordo va su disco con la conversazione.
async function provenienza(urls, settings) {
  const siti = new Map();
  let s = settings;
  if (!s) { try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) { s = null; } }
  for (const url of D().soloWeb(urls)) {
    let sito = '';
    try { sito = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { continue; }
    const casa = await D().diCasa(url);
    const delicata = D().classe(url, s, { campi: D().haCampi });
    const gia = siti.get(sito);
    siti.set(sito, { sito, ...(delicata || gia?.delicata ? { delicata: delicata || gia.delicata } : {}), ...(casa || gia?.casa ? { casa: true } : {}) });
  }
  return [...siti.values()];
}

// Un file appena arrivato, detto alla home. `da`: la sua provenienza, null se non si riesce a saperla: il nome non parte.
function raccontaIlFile(testo, da) {
  try { globalThis.SN_FILO_PARLA?.segnala({ tipo: 'download', ...(da ? { testo, da } : { testo: 'un file' }) }); } catch (_) {}
}

// Un file come lo legge il modello. `da`: la sua provenienza; vuota non si sa, e allora il nome esce solo se il livello
// non è «Chiedi sempre».
function nomeDelFile({ testo = '', da = [] } = {}, filtro) {
  const siti = Array.isArray(da) ? da.filter((x) => x && x.sito) : [];
  if (!siti.length) {
    return filtro.guasto || !filtro.regola || filtro.regola.livello === 'sempre' ? 'un file' : String(testo || '');
  }
  if (siti.some((x) => x.casa)) return 'un file';
  const ferma = siti.find((x) => filtro.voce({ url: `https://${x.sito}/`, delicata: x.delicata }));
  return ferma ? `un file da ${ferma.sito}` : String(testo || '');
}

// Il testo di un evento dei download: uno solo, o il riassunto di molti (`file`: quelli nominati, `n`: quanti in tutto).
function testoDelDownload(e, filtro) {
  if (!Array.isArray(e.file) || !e.file.length) return nomeDelFile(e, filtro);
  const n = Number(e.n) || e.file.length;
  const altri = n - e.file.length;
  return `${e.file.map((x) => nomeDelFile(x, filtro)).join(', ')}${altri > 0 ? ` e altri ${altri} file (${n} in tutto)` : ''}`;
}

// Le pagine salvate come le legge il modello: { titolo, url }, { sito } dove il livello chiede prima, niente di quelle
// della rete di casa.
async function pagineSalvate(pagine, filtro) {
  const fuori = [];
  for (const p of pagine) {
    const url = String((p && p.url) || '');
    if (!url || await D().diCasa(url)) continue;
    if (!filtro.voce(p)) { fuori.push({ titolo: p.title || url, url }); continue; }
    let sito = '';
    try { sito = new URL(url).hostname.replace(/^www\./, ''); } catch (_) {}
    if (sito) fuori.push({ sito });
  }
  return fuori;
}

// I file di cui Filo sa la provenienza: { nomi, da }. Gli scaricamenti, i documenti aperti (il loro ricordo resta quando
// la voce esce dall'elenco) e ciò che si è aperto da dentro un archivio scaricato.
// `di`: gli scaricamenti da guardare, di serie tutti; `origine` è quello da cui il file viene.
async function fileNoti(di = null) {
  const scaricati = di || [...require('./downloads').fileConProvenienza(), ...await require('./provenienzaScaricati').tolti()];
  const fuori = [];
  const daDi = async (r) => (Array.isArray(r.da) && r.da.length ? r.da : provenienza(r.pagine));
  for (const r of scaricati) fuori.push({ nomi: r.nomi, da: await daDi(r), origine: r });
  const daArchivio = async (nomi, radice) => {
    const r = scaricati.find((x) => x.percorso && stessoPercorso(x.percorso, radice));
    if (r) fuori.push({ nomi, da: await daDi(r), origine: r });
  };
  for (const d of await require('./documentiAperti').elenco(false)) {
    if (d.da) fuori.push({ nomi: [d.nome], da: await provenienza([d.da.url]) });
    else if (d.dentro) await daArchivio([d.nome], String(d.dentro).split(' › ')[0]);
  }
  for (const a of await require('./archivi/registro').apertiDaDentro()) await daArchivio(a.nomi, a.radice);
  return fuori;
}

// Le schede che mostrano un file del computer: coi lettori di Filo, o da Chromium.
const SCHEDA_DI_UN_FILE = /^(?:file:|filo:\/\/(?:documento|foto|audio|foglio|contenuto)\/|filo:\/\/editor\/codice\.html)/i;
const senzaEstensione = (n) => n.slice(0, n.length - path.extname(n).length);

// Il file che una scheda mostra, o '' se non ne mostra uno. Il titolo di un PDF o di un HTML lo scrive chi ha fatto il
// file: il nome sta nell'indirizzo.
function fileDellaScheda({ url = '', title = '' } = {}) {
  if (!SCHEDA_DI_UN_FILE.test(String(url || ''))) return '';
  if (/^file:/i.test(url)) { try { const n = decodeURIComponent(new URL(url).pathname.split('/').pop()); if (n) return n; } catch (_) {} }
  return String(title || '').replace(/ — Filo$/, '');
}
const siChiama = (f, nome) => f.nomi.some((n) => n === nome || senzaEstensione(n) === nome);

// Di questi scaricamenti, quelli di cui una scheda mostra il file, o uno aperto da dentro l'archivio.
async function inUnaScheda(scaricamenti, schede) {
  const aperti = schede.map(fileDellaScheda).filter(Boolean);
  if (!aperti.length) return [];
  const noti = (await fileNoti(scaricamenti)).map((f) => ({ ...f, nomi: f.nomi.filter(Boolean).map(String) }));
  const loro = new Set(noti.filter((f) => aperti.some((n) => siChiama(f, n))).map((f) => f.origine));
  return scaricamenti.filter((r) => loro.has(r));
}

// Come si cerca un file dentro un testo: col nome intero, e senza estensione solo se non può essere un numero, una data o
// una parola qualunque («2027.zip», «documento.pdf»). Il nome lo sceglie il sito.
const inconfondibile = (n) => n.length > 3 && /\p{L}/u.test(n) && /[\s_\-\d]/.test(n);
function comeSiNomina(nome) {
  const base = senzaEstensione(nome);
  return [
    ...(/\.\d*[a-z][a-z0-9]*$/i.test(nome) || inconfondibile(nome) ? [nome] : []),
    ...(base !== nome && inconfondibile(base) ? [base] : []),
  ];
}

// La regola unica di tutto ciò che la home manda da sola. Ne escono: come si chiama una scheda, come si riscrive un testo
// dove un file fermo è nominato, e cosa resta di ciò che Filo aveva già scritto da solo. Quest'ultimo può dire con altre
// parole ciò che adesso non può partire: scritto con scelte di privacy diverse, non torna al modello.
// `nascondi` va su ogni testo PRIMA della busta: dopo, un file chiamato «DATI_PAGINA.csv» cancellerebbe le marcature.
// `cache`: l'ultima home scritta, che ricorda con che scelte e da quando valgono (`privacy`).
async function riserbo(filtro, { cache = null, noti = null, ora = new Date() } = {}) {
  const file = (noti || await fileNoti()).map((f) => ({ nomi: f.nomi.filter(Boolean).map(String), da: f.da }));
  const ferme = new Map();
  for (const f of file) {
    for (const nome of f.nomi) {
      const detto = nomeDelFile({ testo: nome, da: f.da }, filtro);
      if (detto === nome) continue;
      ferme.set(nome, detto);
      // Senza estensione solo se non può essere una parola qualunque («documento.pdf»).
      const base = senzaEstensione(nome);
      if (base.length > 3 && /[\s_\-\d]/.test(base)) ferme.set(base, detto);
    }
  }
  // Prima i nomi lunghi: uno corto può stare dentro un altro.
  const inOrdine = [...ferme].sort((a, b) => b[0].length - a[0].length);
  const nascondi = (testo) => inOrdine.reduce((t, [nome, detto]) => t.split(nome).join(detto), String(testo == null ? '' : testo));

  const titolo = (scheda) => {
    const t = String((scheda && scheda.title) || '');
    const url = String((scheda && scheda.url) || '');
    if (!SCHEDA_DI_UN_FILE.test(url)) return /^https?:/i.test(url) && globalThis.SN_URL_NAV?.isHomeNetworkUrl(url) ? 'una pagina della rete di casa' : t;
    // Il titolo di un PDF o di un HTML lo scrive chi ha fatto il file: il nome sta nell'indirizzo.
    let nome = t.replace(/ — Filo$/, '');
    if (/^file:/i.test(url)) { try { nome = decodeURIComponent(new URL(url).pathname.split('/').pop()) || nome; } catch (_) {} }
    const suoi = file.filter((f) => f.nomi.some((n) => n === nome || senzaEstensione(n) === nome));
    if (!suoi.length) return nomeDelFile({ testo: t }, filtro);
    const detti = suoi.map((f) => nomeDelFile({ testo: t, da: f.da }, filtro));
    return detti.find((d) => d !== t) || t;
  };

  const scelte = filtro.impronta || '';
  const stesse = !!(scelte && cache && cache.privacy && cache.privacy.regola === scelte);
  const privacy = { regola: scelte, dal: stesse ? cache.privacy.dal : ora.toISOString() };
  return { nascondi, titolo, privacy, cache: stesse ? cache : null, vale: (ts) => Date.parse(ts) >= Date.parse(privacy.dal) };
}

module.exports = { provenienza, raccontaIlFile, nomeDelFile, testoDelDownload, pagineSalvate, riserbo };
