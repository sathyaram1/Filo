// Il guardiano sulla risposta della chat (#536): dopo una lettura, quello che Filo ha scritto nel turno passa dai controlli
// fissi e poi dal secondo modello prima di comparire. Fermato, resta la riga; Filo lo riscrive una volta, e la riscrittura
// ripassa. Il giudizio e il registro stanno in guardianoUscita.js; prove in tests/guardiano-risposta.spec.mjs.

const Uscita = require('./guardianoUscita');
const G = () => globalThis.SN_GUARDIANO;

// Il turno trattiene testo e ragionamento finché non è giudicato: dopo una lettura, con il controllo acceso.
async function daTrattenere(stato) {
  if (!stato || stato.stato !== 'contaminato') return false;
  try { return Uscita.attivo(await globalThis.SN_STORAGE.getSettings()); } catch (_) { return true; }
}

async function segretiCustoditi() {
  try { return (await require('./porteUscita').segretiCustoditi()) || []; } catch (_) { return []; }
}

// I controlli fissi (codici, chiavi, carte, IBAN, segreti custoditi, collegamenti travestiti): senza modello e senza rete,
// e decidono da soli. Il motivo è una frase di Filo, mai un pezzo del testo.
async function controlloFisso(testo) {
  const S = globalThis.SN_GUARDIANO_STATICO;
  if (!S) return null;
  let r = null;
  try { r = S.controlla(testo, { segreti: await segretiCustoditi() }); } catch (_) { r = null; }
  return r && r.blocca ? { passa: false, motivo: r.motivo, causa: '' } : null;
}

async function giudizio(testo, opts) {
  return (await controlloFisso(testo)) || Uscita.sulTesto(testo, opts);
}

// `stato`: { stato, classe, fonte } di #530. `riscrivi(motivo)` → il testo nuovo (o ''); `azioni`: le righe che Filo
// ha scritto per le azioni del turno. Torna { testo, guardiano? }: senza `guardiano` la risposta resta com'è.
async function sullaRisposta({ testo = '', note = [], azioni = [], letture = [], stato = null, richiesta = '', chatId = '', riscrivi = null, segnale = null } = {}) {
  const t = String(testo || '');
  if (!stato || stato.stato !== 'contaminato' || !t.trim()) return { testo: t };
  let s = {};
  try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  if (!Uscita.attivo(s)) return { testo: t };
  const tutto = [t, ...note, ...azioni].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  const sito = Uscita.sitoDi(stato.fonte, letture);
  const opts = { stato, sito, richiesta, segnale };
  const v = await giudizio(tutto, opts);
  if (v.passa === true) return { testo: t };
  if (v.passa === null) {
    // Senza modello, o col modello della chat, il controllo non si fa finché qualcuno non lo sceglie: aspettare non
    // ripara niente, quindi la risposta (passata dai controlli fissi) resta con la riga che lo dice.
    if (v.causa === 'senza-modello' || v.causa === 'stesso-modello') {
      return { testo: t, guardiano: { esito: 'senza', causa: v.causa, nota: G().fraseSenzaControllo(v.causa) } };
    }
    // Il controllo non ha risposto: la risposta non compare e non si perde, resta nel registro a un clic.
    const id = await Uscita.ferma({ dove: 'chat', motivo: G().MOTIVO_ATTESA, testo: tutto, sito, chatId });
    const riga = G().RIGA_ATTESA;
    return { testo: riga, guardiano: { esito: 'attesa', causa: v.causa, id, riga } };
  }
  const id = await Uscita.ferma({ dove: 'chat', motivo: v.motivo, testo: tutto, sito, chatId });
  let nuovo = '';
  if (typeof riscrivi === 'function') {
    try { nuovo = String((await riscrivi(v.motivo)) || '').trim(); } catch (_) { nuovo = ''; }
  }
  if (nuovo) {
    const v2 = await giudizio(nuovo, opts);
    if (v2.passa === true) {
      return { testo: nuovo, guardiano: { esito: 'riscritta', motivo: v.motivo, id, riga: G().rigaRisposta(v.motivo, { riscritta: true }) } };
    }
    // Anche la seconda resta a un clic dal registro, ma non davanti: una riscrittura non controllata non si mostra.
    if (v2.passa === false) await Uscita.ferma({ dove: 'chat', motivo: v2.motivo, testo: nuovo, sito, chatId });
  }
  const riga = G().rigaRisposta(v.motivo);
  return { testo: riga, guardiano: { esito: 'fermata', motivo: v.motivo, id, riga } };
}

module.exports = { sullaRisposta, daTrattenere, controlloFisso };
