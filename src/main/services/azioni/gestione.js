// LEGGI_GESTIONE e IMPOSTA_GESTIONE (#2249): le impostazioni di Gestione dalla chat, solo per l'owner.
// La conferma c'è sempre (il perimetro in actionLevelsImpostazioni.js); lettura, scrittura e annullo in ../gestioneDaChat.js.

const Gestione = require('../gestioneDaChat');
const G = () => globalThis.SN_IMPOSTAZIONI_GESTIONE;

const no = (error, altro = {}) => ({ executed: false, kept: false, output: { error, rifiuto: true, ...altro } });
const chiaveDi = (a) => String(a.chiave ?? a.key ?? a.nome ?? a.name ?? a.impostazione ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
const cercaDi = (a) => String(a.cerca ?? a.query ?? a.chiave ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

// Un testo lungo si legge intero cercando la sua voce: nell'elenco di tutte occuperebbe da solo più del resto.
const ROMPE_ELENCO = 200;
function riga({ voce, risposta, valore, perche }, sola) {
  const detto = valore === undefined ? `non letto (${perche})` : G().dillo(voce, valore).replace(/\s*\n\s*/g, ' / ');
  const corto = !sola && detto.length > ROMPE_ELENCO ? `${detto.slice(0, ROMPE_ELENCO)}… (${detto.length} caratteri: per leggerlo tutto cerca «${voce.nome}»)` : detto;
  return `[${voce.chiave}] ${voce.nome}: ${corto}. Ammessi: ${G().ammessi(voce, risposta)}.${sola ? ` ${voce.aiuto || ''}${voce.nota ? ` ${voce.nota}` : ''}` : ''}`.trim();
}

async function azioneLeggiGestione(action) {
  if (!Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const cerca = cercaDi(action);
  const { voci, trovate } = await Gestione.leggi(cerca);
  const poche = voci.length <= 12;
  const righe = [];
  let sezione = '';
  const nomi = new Map();
  for (const v of voci) {
    const s = v.voce.soprannomi && v.valore !== undefined ? v.voce.soprannomi(v.risposta) : null;
    if (s && s.nomi.length) nomi.set(s.dove, s.nomi);
    if (v.voce.sezione !== sezione) { sezione = v.voce.sezione; righe.push(`Scheda «${G().SEZIONI[sezione]}» (${G().indirizzo(v.voce)}):`); }
    righe.push([riga(v, poche), poche ? await Gestione.numeri(v) : ''].filter(Boolean).join(' '));
  }
  for (const [dove, x] of nomi) righe.push(`${dove}: ${x.join(', ')}.`);
  righe.push(G().FUORI);
  return { executed: true, kept: false, output: { cerca, trovate, righe } };
}

// Legge il valore di adesso e controlla quello nuovo prima della conferma: il riquadro mostra «adesso» e «dopo», e un
// valore che la pagina rifiuterebbe non arriva a farsi confermare.
async function prepara(action, { perEsecuzione }) {
  delete action._gestione;
  if (!Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const chiesta = chiaveDi(action);
  const { voce, candidate } = G().trova(chiesta);
  if (!voce) {
    const quali = candidate.slice(0, 12).map((v) => `«${v.nome}» [${v.chiave}]`).join(', ');
    return no(candidate.length ? 'più di un\'impostazione di Gestione ha quel nome' : 'in Gestione non trovo quell\'impostazione', {
      perModello: `${candidate.length ? `Potrebbe essere: ${quali}. Richiama con la chiave giusta, o chiedi all'utente quale.` : 'Leggi le voci con impostazioni(gestione_leggi) e usa la chiave fra parentesi quadre.'} ${G().FUORI}`,
    });
  }
  const ora = await Gestione.leggiUna(voce);
  if (ora.errore) return no(`non riesco a leggere com'è adesso «${voce.nome}»: ${ora.errore}`, { perModello: 'Non è cambiato niente. Dillo all\'utente e proponigli di riprovare fra poco.' });
  const nuovo = G().normalizza(voce, action.valore ?? action.value ?? action.val, { attuale: ora.valore, risposta: ora.risposta });
  if (!nuovo.ok) return no(nuovo.testo, { perModello: `Valori ammessi: ${G().ammessi(voce, ora.risposta)}. Se hai capito quale vuole l'utente richiama con quello, se no chiedilo.` });
  if (G().uguali(nuovo.valore, ora.valore)) {
    return { executed: false, kept: false, output: { error: `«${voce.nome}» è già ${G().dillo(voce, ora.valore)}`, invariato: true } };
  }
  const conto = await Gestione.stima(voce, ora.valore, nuovo.valore, ora.risposta);
  perEsecuzione.gestione = { voce, prima: ora.valore, dopo: nuovo.valore };
  action._gestione = {
    nome: voce.nome,
    prima: G().dillo(voce, ora.valore),
    dopo: G().dillo(voce, nuovo.valore),
    // Un testo libero sta nel suo riquadro sotto, intero: si conferma quello.
    libero: G().libera(voce),
    aiuto: voce.aiuto || '',
    nota: [G().differenza(voce, ora.valore, nuovo.valore), conto, voce.nota].filter(Boolean).join('\n\n'),
    allenta: G().allenta(voce, nuovo.valore, ora.valore),
    dove: G().dove(voce),
  };
  return null;
}

async function azioneImpostaGestione(action, { gestione }) {
  if (!gestione || !Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const { voce, prima, dopo } = gestione;
  const r = await Gestione.scrivi(voce, prima, dopo);
  if (!r.ok) return no(`«${voce.nome}» non è cambiato: ${r.errore}`, { perModello: 'Dillo all\'utente e proponigli di riprovare fra poco.' });
  return {
    executed: true,
    kept: true,
    output: { nome: voce.nome, prima: G().dillo(voce, prima), dopo: G().dillo(voce, r.valore), ...(r.avviso ? { avviso: r.avviso } : {}), ...(voce.nota ? { nota: voce.nota } : {}) },
  };
}

module.exports = {
  LEGGI_GESTIONE: azioneLeggiGestione,
  IMPOSTA_GESTIONE: azioneImpostaGestione,
  prepara: { IMPOSTA_GESTIONE: prepara },
};
