// L'azione di Filo sui compiti ricorrenti (#3452): il testo lo scrive il modello della chat, qui si salva. Il profilo dei
// bonus dalla chat non si legge e non si scrive: quei dati si danno solo nella pagina Ricorrenti.

const Compiti = require('../compitiRicorrenti');

const C = globalThis.SN_COMPITI_RICORRENTI;
const PAGINA_BONUS = 'filo://ricorrenti/ricorrenti.html#bonus';

// Il compito vero e il testo che verrebbe salvato: li mostra la conferma, e il livello ne dipende.
async function preparaRicorrente(action) {
  const op = String(action.operazione || '');
  const tutti = await Compiti.tutti();
  const trovato = op === 'crea' || op === 'elenca' ? null : C.trova(tutti.filter((c) => (op === 'rimetti' ? c.tolto : !c.tolto)), action.etichetta || action.titolo);
  action._bersaglio = trovato ? { id: trovato.id, titolo: trovato.titolo, tipo: trovato.tipo } : null;
  if (op === 'crea' || (op === 'modifica' && trovato)) {
    const { compito } = C.compitoDa(action, trovato);
    action._proposto = compito || null;
    if (compito) {
      const s = await Compiti.spesa();
      action._costo = (s.cadenze(trovato || { tipo: 'utente' }).find((x) => x.id === compito.cadenza) || {}).costo || '—';
    }
  }
}

async function azioneRicorrente(action) {
  const op = String(action.operazione || '');
  const b = action._bersaglio;
  const no = (error, altro) => ({ executed: false, kept: false, error, output: { operazione: op, error, ...(altro || {}) } });
  if (op === 'elenca') {
    const { compiti, eliminati } = await Compiti.perPagina();
    // Dei bonus la chat sa solo se sono accesi e quando tocca: quanti e quali lo dice la pagina.
    const compatto = ({ titolo, testo, cadenza, stato, prossima, ultimo, tipo, risultati }) => ({
      titolo, cadenza: C.CADENZE[cadenza].nome, stato, prossima, ...(tipo === C.BONUS ? {} : { testo, ultimo: ultimo && ultimo.ts, novita: risultati.slice(-5).map((r) => `${r.titolo}: ${r.fonte}`) }),
    });
    return { executed: true, kept: false, output: { operazione: op, compiti: compiti.map(compatto), eliminati: eliminati.map((c) => c.titolo) } };
  }
  if (op !== 'crea' && !b) {
    const nomi = (await Compiti.tutti()).filter((c) => (op === 'rimetti' ? c.tolto : !c.tolto)).map((c) => c.titolo);
    return no('nessun compito con quel nome', { nomi });
  }
  if (b && b.tipo === C.BONUS && (op === 'lancia' || op === 'riprendi') && (await Compiti.uno(b.id)).stato === 'spento') return no(`il cerca bonus si avvia dalla sua pagina: ${PAGINA_BONUS}`);
  let r;
  if (op === 'crea') r = await Compiti.crea(action);
  else if (op === 'modifica') r = await Compiti.modifica(b.id, action);
  else if (op === 'lancia') r = await Compiti.lancia(b.id);
  else r = await Compiti.stato(b.id, op);
  if (!r.ok) return no(r.error);
  const c = r.compito || await Compiti.uno(b.id);
  return {
    executed: true, kept: true,
    output: {
      operazione: op, titolo: c.titolo, testo: c.testo, cadenza: C.CADENZE[c.cadenza].nome, ...(action._costo ? { costo: action._costo } : {}),
    },
  };
}

module.exports = {
  COMPITO_RICORRENTE: azioneRicorrente,
  prepara: { COMPITO_RICORRENTE: preparaRicorrente },
};
