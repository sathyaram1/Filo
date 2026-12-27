// L'azione di Filo sui compiti ricorrenti (#3452): il testo lo scrive il modello della chat, qui si salva. Il profilo dei
// bonus dalla chat non si legge e non si scrive: quei dati si danno solo nella pagina Ricorrenti.

const Compiti = require('../compitiRicorrenti');

const C = globalThis.SN_COMPITI_RICORRENTI;
const PAGINA_BONUS = 'filo://ricorrenti/ricorrenti.html#bonus';

const OPERAZIONI = ['crea', 'modifica', 'elenca', 'lancia', 'sospendi', 'riprendi', 'elimina', 'rimetti'];

// Il compito vero e il testo che verrebbe salvato: li mostra la conferma, e il livello ne dipende. In `_errore` ciò che già si
// sa che non riuscirebbe: si dice subito al modello, che si corregge, invece di chiedere all'utente un sì per niente.
async function preparaRicorrente(action) {
  const op = String(action.operazione || '');
  const tutti = (await Compiti.tutti()).filter((c) => (op === 'rimetti' ? c.tolto : !c.tolto));
  const trovato = op === 'crea' || op === 'elenca' ? null : C.trova(tutti, action.etichetta || action.titolo);
  action._bersaglio = trovato ? { id: trovato.id, titolo: trovato.titolo, tipo: trovato.tipo } : null;
  action._errore = null;
  if (!OPERAZIONI.includes(op)) { action._errore = { error: `operazione: una fra ${OPERAZIONI.join(', ')}` }; return; }
  if (op === 'elenca') return;
  const fermo = Compiti.chiusoInIncognito();
  if (fermo) { action._errore = { error: fermo.error }; return; }
  if (op !== 'crea' && !trovato) { action._errore = { error: 'nessun compito con quel nome', nomi: tutti.map((c) => c.titolo) }; return; }
  if (trovato && trovato.tipo === C.BONUS && trovato.stato === 'spento' && ['lancia', 'sospendi', 'riprendi'].includes(op)) {
    action._errore = { error: `il cerca bonus si avvia dalla sua pagina: ${PAGINA_BONUS}` };
    return;
  }
  if (op !== 'crea' && op !== 'modifica') return;
  const { compito, errore } = await Compiti.proposta(action, trovato);
  action._proposto = compito || null;
  if (errore) { action._errore = { error: errore }; return; }
  const s = await Compiti.spesa();
  action._costo = (s.cadenze(trovato || { tipo: 'utente' }).find((x) => x.id === compito.cadenza) || {}).costo || '—';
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
