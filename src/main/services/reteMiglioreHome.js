// Ciò che l'utente vede e comanda del cambio automatico della rete (#4309): la frase, «Torna a …» e «Non passare mai a
// questa rete da solo» sulle righe dell'app Wi-Fi, lo storico di una rete, letto e cancellato. Misure: reteMigliore.js.
'use strict';

const R = () => globalThis.SN_RETE_MIGLIORE;
const Main = () => globalThis.SN_RETE_MIGLIORE_MAIN || require('./reteMiglioreComputer');
const regia = () => Main().regia();
// Quante cancellazioni si possono ancora annullare: il tasto «Annulla» sta a schermo pochi secondi.
const CANCELLATI_MAX = 20;
const cancellati = new Map();
let serie = 0;

const nomiIn = (lista) => { const m = new Map(lista.map((x) => [x.nome, x.mostrato || x.nome])); return (n) => m.get(n) || n; };

/** Le righe conosciute dell'elenco di retiWifi.js, con ciò che Filo sa di come vanno. */
async function arricchisci(elenco, { escluse = {} } = {}) {
  const g = regia();
  if (g) await g.carica();
  const possibile = await Main().possibile();
  const nomeDi = nomiIn(elenco);
  const inVista = new Set(elenco.filter((x) => x.gruppo !== 'lontani').map((x) => x.nome));
  return elenco.map((x) => {
    const out = { ...x };
    if (possibile) {
      if (R().ha(escluse, x.nome)) out.evitata = true;
      // Dove Filo non va comunque, la voce non avrebbe niente da togliere.
      if (out.evitata || !(g ? g.maiDaSola(x) : R().vietata(x, R().vuoto()))) out.siEvita = true;
    }
    if (!g || x.gruppo === 'lontani') return out;
    const { frase, hover, torna } = g.perLaHome(x.nome, nomeDi);
    if (frase) out.stato = { frase, hover };
    if (x.attiva && torna && inVista.has(torna.nome)) out.torna = { nome: torna.nome, mostrato: nomeDi(torna.nome), perche: torna.perche };
    return out;
  });
}

async function nomiMostrati(nomi) {
  const W = require('./retiWifi');
  return Promise.all(nomi.map(async (nome) => ({ nome, mostrato: await W.mostratoDi(nome).catch(() => nome) })));
}

/** «Come va», «Cancella lo storico» e il suo annulla: non leggono il sistema. */
async function storico(q, { fallito, scegliDispositivo }) {
  const g = regia();
  if (g) await g.carica();
  if (q.rimettiStorico != null) {
    const via = cancellati.get(q.rimettiStorico);
    if (!g || !via) return fallito('storico-perso', q);
    cancellati.delete(q.rimettiStorico);
    g.rimetti(via);
    require('./retiWifi').avvisa();
    return { ok: true, cosa: 'wifi', storicoRimesso: true };
  }
  const note = await nomiMostrati(g ? g.conosciute() : []);
  let rete = null;
  if (q.nome) {
    const s = note.find((x) => x.nome === q.nome) || null;
    const detto = s ? { d: s } : scegliDispositivo(q.nome, note);
    if (detto.candidati) return { ...fallito('ambiguo', { ...q, nomi: detto.candidati }), candidati: detto.candidati, chiesto: q.nome };
    rete = detto.d ? detto.d.nome : q.nome;
  }
  if (q.comeVa) return { ok: true, cosa: 'wifi', rete, comeVa: g ? g.comeVa(rete, nomiIn(note)) : { mai: true, righe: [], cambi: [] } };
  const via = g ? g.cancella(rete) : null;
  const quante = via ? Object.keys(via.reti).length : 0;
  if (!quante) return { ok: true, cosa: 'wifi', ...(rete ? { rete } : {}), storicoCancellato: 0 };
  serie += 1;
  const annulla = `s${serie}`;
  cancellati.set(annulla, via);
  if (cancellati.size > CANCELLATI_MAX) cancellati.delete(cancellati.keys().next().value);
  require('./retiWifi').avvisa();
  return { ok: true, cosa: 'wifi', ...(rete ? { rete } : {}), storicoCancellato: quante, annulla };
}

/** «Non passare mai a questa rete da solo»: un'impostazione, quindi un cambio del filo col suo Annulla. */
async function evita(rete, mostrato, si) {
  const prima = globalThis.SN_SISTEMA.nomiDati((await globalThis.SN_STORAGE.getSettings()).wifiEscluse);
  if (R().ha(prima, rete) === si) return;
  const dopo = { ...prima };
  if (si) dopo[rete] = mostrato || rete; else delete dopo[rete];
  await require('./impostazioniEffettive').applySettingsUpdate({ wifiEscluse: dopo });
}

/** Ciò che serve a rispondere a una domanda sulla rete: per la chat, mai da solo. */
async function perLaChat(elenco) {
  const g = regia();
  if (!g) return null;
  await g.carica();
  const nomeDi = nomiIn([...(await nomiMostrati(g.conosciute())), ...elenco]);
  const inVista = elenco.filter((x) => x.gruppo !== 'lontani').map((x) => x.nome);
  const d = g.perLaChat([...new Set(inVista)], nomeDi);
  return { ...d, possibile: await Main().possibile(), daPermettere: await Main().daPermettere(), nomeDi, maiDaSola: g.maiDaSola };
}

module.exports = { arricchisci, storico, evita, perLaChat };
