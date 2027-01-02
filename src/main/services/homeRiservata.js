// Cosa la home può dire al modello delle pagine salvate e dei file scaricati (#1589.9): il suo messaggio non lo chiede
// nessuno, quindi dove il livello di privacy chiede prima arriva al più il nome del sito. Si decide mentre la home si
// scrive, coi livelli di adesso. Prove: tests/unit/homeRiservata.test.mjs.
'use strict';

const D = () => globalThis.SN_DELICATE;

// Da dove viene un file, per ricordarlo accanto al suo nome: di ogni pagina coinvolta il sito, la classe che aveva e se
// era della rete di casa. Mai l'indirizzo: il ricordo va su disco con la conversazione.
async function provenienza(urls, settings) {
  const siti = new Map();
  let s = settings;
  if (!s) { try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) { s = null; } }
  // Un file che la pagina si fa da sé (blob:https://banca…) vale quanto la pagina.
  for (const grezzo of Array.isArray(urls) ? urls : []) {
    const url = String(grezzo || '').replace(/^blob:/i, '');
    if (!/^https?:\/\//i.test(url)) continue;
    let sito = '';
    try { sito = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { continue; }
    const casa = await D().diCasa(url);
    const delicata = D().classe(url, s, { campi: D().haCampi });
    const gia = siti.get(sito);
    siti.set(sito, { sito, ...(delicata || gia?.delicata ? { delicata: delicata || gia.delicata } : {}), ...(casa || gia?.casa ? { casa: true } : {}) });
  }
  return [...siti.values()];
}

// Un file appena arrivato, detto alla home. Se non si riesce a sapere da dove viene, il nome non parte.
async function raccontaIlFile(testo, urls) {
  const e = await provenienza(urls).then((da) => ({ testo, da }), () => ({ testo: 'un file' }));
  try { globalThis.SN_FILO_PARLA?.segnala({ tipo: 'download', ...e }); } catch (_) {}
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

module.exports = { provenienza, raccontaIlFile,nomeDelFile, testoDelDownload, pagineSalvate };
