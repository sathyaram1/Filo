// Cosa l'utente vede del giro della posta (#535): il contatore, gli avvisi con le loro proposte, i tipi di avviso zittiti.
// Il sì a una proposta passa dalla stessa porta delle azioni della chat, con «conferma» da scrivere dove la chiede il costo.
// Prove: tests/posta-giro.spec.mjs.

'use strict';

const Archivio = require('./postaArchivio');
const Giro = require('./postaGiro');

const M = () => globalThis.SN_POSTA_MEMORIA;
const N = () => globalThis.SN_POSTA_NOTIFICHE;
const Coda = () => globalThis.SN_POSTA_CODA;

const IN_VISTA = 5;
const no = (error, altro = {}) => ({ ok: false, error, ...altro });

const inAttesa = (r) => (r.proposte || []).filter((p) => p.stato === 'attesa');
function vistaAvviso(r) {
  return {
    id: r.id, cosa: r.avviso.cosa, serve: r.avviso.serve, classe: r.avviso.classe, da: r.da, oggetto: r.oggetto, giorno: M().giorno(r.data),
    proposte: inAttesa(r).map(({ id, testo, digita }) => ({ id, testo, digita: !!digita })),
  };
}

// La colonna della home. `null` dove non c'è niente da mostrare.
async function home() {
  await Giro.scadi();
  const [voci, nonLette, st] = await Promise.all([Archivio.voci(), Archivio.nonLette(), Archivio.stato()]);
  const g = Giro.stato();
  const congedate = new Set(st.congedate || []);
  const cadute = nonLette.filter((r) => !congedate.has(r.id));
  const conto = { lette: 0, daLeggere: 0, finito: true, fermata: '', ...(g.coda || {}), fallite: cadute.length };
  // Un giro che non è nemmeno riuscito ad aprire Gmail si dice: se no l'utente crede che la posta sia letta.
  if (g.guasto && g.guasto !== st.guastoCongedato) conto.fermata = conto.fermata || g.guasto;
  const attivi = voci.filter((r) => r.avviso && r.avviso.stato === 'attesa');
  const zittite = N().daDire(st.classi).map((classe) => ({ classe, frase: N().frase(classe) }));
  return {
    contatore: Coda().daMostrare(conto) ? {
      testo: Coda().etichetta(conto), inCorso: !conto.finito, fermata: conto.fermata,
      avanza: conto.finito || conto.fermata ? null : Math.round((100 * conto.lette) / Math.max(1, conto.lette + conto.daLeggere)),
      nonLette: cadute.map((r) => ({ id: r.id, chi: M().chi(r), oggetto: r.oggetto, errore: r.errore })),
    } : null,
    avvisi: attivi.slice(0, IN_VISTA).map(vistaAvviso),
    altri: Math.max(0, attivi.length - IN_VISTA),
    zittite,
  };
}

// La pagina della memoria. Le voci intere: è l'unico posto dove l'utente le vede tutte.
async function pagina() {
  await Giro.scadi();
  const [voci, nonLette, st] = await Promise.all([Archivio.voci(), Archivio.nonLette(), Archivio.stato()]);
  const g = Giro.stato();
  return {
    voci: voci.map((r) => ({
      id: r.id, da: r.da, giorno: M().giorno(r.data), oggetto: r.oggetto, riassunto: r.riassunto, fatti: r.fatti,
      avviso: r.avviso && r.avviso.stato === 'attesa' ? vistaAvviso(r) : null,
    })),
    nonLette: nonLette.map((r) => ({ id: r.id, da: r.da, giorno: M().giorno(r.data), oggetto: r.oggetto, errore: r.errore })),
    lavora: g.cercando || !!(g.coda && !g.coda.finito), testo: g.coda ? Coda().etichetta(g.coda) : '', guasto: g.guasto,
    vecchieFinite: !!st.vecchieFinite,
    classi: N().seguite(st.classi),
  };
}

const segna = Giro.segnaAvviso;
async function conAvviso(id) {
  const r = await Archivio.prendi(id);
  return r && r.avviso ? r : null;
}

// Chiusa senza aprirla conta come ignorata; con «Annulla» torna, e il conto con lei.
async function chiudi(id) {
  const r = await conAvviso(id);
  if (!r || r.avviso.stato !== 'attesa') return no('questo avviso non c\'è più');
  const prima = (await Archivio.stato()).classi;
  await segna(r, 'chiuso', 'ignorata');
  annullabili.set(id, prima);
  return { ok: true };
}
const annullabili = new Map();
async function rimetti(id) {
  const r = await conAvviso(id);
  if (!r || r.avviso.stato !== 'chiuso') return no('questo avviso non c\'è più');
  await segna(r, 'attesa');
  if (annullabili.has(id)) { const classi = annullabili.get(id); annullabili.delete(id); await Archivio.cambiaStato(() => ({ classi })); Archivio.annuncia(); }
  return { ok: true };
}

// La mail si apre in una scheda nuova, dalla ricerca: quella che l'utente ha aperta resta dov'è.
async function apri(id, sender) {
  const r = await Archivio.prendi(id);
  const tm = sender && sender.win && sender.win._filoTabs;
  if (!r || !tm) return no('questa mail non c\'è più');
  const casella = await Giro.casellaUrl();
  const parole = String(r.oggetto || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const query = [r.da.indirizzo ? `from:${r.da.indirizzo}` : r.da.nome, parole].filter(Boolean).join(' ');
  tm.openTab(`${casella}#search/${encodeURIComponent(query)}`, { activate: true, origine: { tipo: 'filo', gesto: true } });
  // Con una proposta ancora aperta l'avviso resta: l'utente ha letto la mail, non ancora risposto.
  if (r.avviso && r.avviso.stato === 'attesa') await segna(r, inAttesa(r).length ? 'attesa' : 'aperto', 'seguita');
  return { ok: true };
}

const rispondendo = new Set();
const chiusiDalloScarto = new Set();
async function proposta({ id, proposta: quale, si, confermato = false }, sender) {
  const r = await conAvviso(id);
  const p = r && inAttesa(r).find((x) => x.id === quale);
  if (!p || rispondendo.has(quale)) return no('questa proposta non c\'è più');
  if (si && p.digita && !confermato) return no('conferma', { digita: true });
  rispondendo.add(quale);
  let detto = '';
  let cambi = [];
  try {
    if (si) {
      // Dal disco torna solo ciò che il giro poteva proporre, coi soli campi del suo strumento.
      const { azione } = globalThis.SN_ACTION_TOOLS.allaLettera(p.azione);
      if (!azione || !globalThis.SN_POSTA_COMPITO.PROPONIBILI.includes(azione.type)) return no('questa proposta non è una cosa che Filo può fare da una mail');
      const opzioni = { via: 'posta', confirmed: true, nelFilo: 'conferma', sender };
      let res = await Giro._dip.esegui({ ...azione }, opzioni);
      const tm = sender && sender.win && sender.win._filoTabs;
      if (res && res.output && res.output.errore === 'nessuna-scheda' && tm) {
        tm.openTab(await Giro.casellaUrl(), { activate: false, origine: { tipo: 'filo', gesto: true } });
        res = await Giro._dip.esegui({ ...azione }, opzioni);
      }
      const o = (res && res.output) || {};
      cambi = ((res && res.cambi) || []).map((c) => c.id);
      // Quello che in chat chiede ancora un bottone (l'evento, la bozza da rileggere) qui l'ha già chiesto il sì.
      if (o.proposta && o.evento) {
        const c = await require('./calendarioDelComputer').aggiungi(o.evento);
        if (!c.ok) return no(c.error);
        detto = c.aperto ? 'Il calendario ha l\'evento davanti: salvalo lì' : `Il computer non ha aperto nessun calendario. L'evento è nel file ${c.file}`;
      } else if (!res || !res.executed) return no(String((res && res.error) || o.dettaglio || o.error || o.frase || 'non è riuscito: riprova'));
      if (o.scheda && tm && tm.tabs.some((t) => t.id === o.scheda.id)) { tm.activate(o.scheda.id); detto = 'La bozza è pronta in Gmail: la rileggi e la invii tu'; }
    }
    const vivo = await conAvviso(id);
    if (!vivo) return { ok: true, detto };
    const proposte = vivo.proposte.map((x) => (x.id === quale ? { ...x, stato: si ? 'fatta' : 'no' } : x));
    await Archivio.aggiorna(id, { proposte });
    const finite = !proposte.some((x) => x.stato === 'attesa');
    if (!si && finite && vivo.avviso.stato === 'attesa') chiusiDalloScarto.add(id);
    if (si || (finite && vivo.avviso.stato === 'attesa')) await segna(vivo, !finite ? vivo.avviso.stato : si ? 'aperto' : 'chiuso', si ? 'seguita' : '');
    return { ok: true, detto, ...(cambi.length ? { cambi } : {}) };
  } finally { rispondendo.delete(quale); }
}

// Uno scarto ripensato (#4505), o con `da: 'fatta'` un sì disfatto: la proposta torna ad aspettare, e con lei l'avviso che lo
// scarto aveva chiuso.
async function ripensa({ id, proposta: quale, da = 'no' }) {
  const r = await conAvviso(id);
  if (!r || !(r.proposte || []).some((x) => x.id === quale && x.stato === da)) return no('questa proposta non c\'è più');
  await Archivio.aggiorna(id, { proposte: r.proposte.map((x) => (x.id === quale ? { ...x, stato: 'attesa' } : x)) });
  const vivo = await conAvviso(id);
  if (chiusiDalloScarto.delete(id) && vivo && vivo.avviso.stato === 'chiuso') await segna(vivo, 'attesa');
  return { ok: true };
}

// Il contatore tolto dalla home: le non lette restano nella pagina della memoria.
async function congeda() {
  const ids = (await Archivio.nonLette()).map((r) => r.id);
  await Archivio.cambiaStato(() => ({ congedate: ids, guastoCongedato: Giro.stato().guasto || '' }));
  Archivio.annuncia();
  return { ok: true };
}
async function classe(quale, riaccendi) {
  await Archivio.cambiaStato((s) => ({ classi: riaccendi ? N().riattiva(s.classi, quale) : N().detta(s.classi, quale) }));
  Archivio.annuncia();
  return { ok: true };
}

// Una carta della home tolta dalla chat: quello che farebbe la sua ×. `false`: non si toglie (il giro è in corso).
async function togliCarta(c) {
  if (c.k === 'avviso') return (await chiudi(c.id)).ok;
  if (c.k === 'zitta') return (await classe(c.classe, false)).ok;
  return c.k === 'giro' && !c.inCorso ? (await congeda()).ok : false;
}

module.exports = { togliCarta, home, pagina, chiudi, rimetti, apri, proposta, ripensa, congeda, classe };
