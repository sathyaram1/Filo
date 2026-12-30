// Le impostazioni di Gestione lette e cambiate dalla chat dell'owner (#2249): passa dagli stessi messaggi della pagina,
// coi loro controlli, mai da una strada sua verso il server. Voci e valori: src/shared/impostazioniGestione.js.
// Prove: tests/unit/gestioneDaChat.test.mjs, tests/gestione-da-chat.spec.mjs.

const G = () => globalThis.SN_IMPOSTAZIONI_GESTIONE;
const MSG = () => globalThis.SN_MSG.MSG;

// Le porte verso il resto del main; le prove le sostituiscono.
const porte = {
  owner: () => require('../auth/google-auth').isAdmin() === true,
  manda: (msg) => require('./handlers').handleMessage(msg, { isShell: true }),
  annuncia: (msg) => require('./broadcast').broadcastToFiloPages(msg),
  stimaModello: (x) => require('./costoModelli').stimaPredefinito(x, { Defaults: require('./defaultsStore') }),
};

const SOLO_OWNER = 'le impostazioni di Gestione le legge e le cambia solo chi gestisce Filo, dopo aver fatto l\'accesso col suo account';

// Un errore di rete o un codice non è una frase per chi legge.
function perche(r) {
  const e = String((r && r.error) || '').trim();
  return /^[A-ZÀ-Ü«].*\s.*/.test(e) && !/^(TypeError|Error|HTTP)\b/.test(e) ? e.replace(/\.\s*$/, '') : 'il server di Filo non ha risposto';
}

async function manda({ type, ...resto }) {
  try { return (await porte.manda({ ...resto, type: MSG()[type] })) || { ok: false }; } catch (e) { return { ok: false, error: e?.message || String(e) }; }
}

// Le risposte dei gruppi chiesti, insieme; lo stesso messaggio parte una volta sola.
async function leggiGruppi(gruppi) {
  const viste = new Map();
  const una = (l) => {
    const chiave = JSON.stringify(l);
    if (!viste.has(chiave)) viste.set(chiave, manda(l));
    return viste.get(chiave);
  };
  const out = {};
  await Promise.all([...new Set(gruppi)].map(async (g) => {
    const { type, campi, guardia } = G().LETTURE[g];
    const [r, sicura] = await Promise.all([una({ type, ...(campi || {}) }), guardia ? una({ type: guardia }) : { ok: true }]);
    out[g] = sicura.ok === false ? sicura : r;
  }));
  return out;
}

/** I numeri veri accanto a un valore (`voce.numeri`): la frase, o perché non si sono letti; '' se la voce non ne ha. */
async function numeri({ voce, valore }) {
  if (!voce.numeri || valore === undefined) return '';
  const r = await manda({ type: voce.numeri.type });
  return r.ok ? voce.numeri.frase(r, valore) : `La spesa non si è letta: ${perche(r)}.`;
}

/** Le voci che c'entrano con `cerca`, coi valori di adesso. */
async function leggi(cerca) {
  const { voci, trovate } = G().cerca(cerca);
  const risposte = await leggiGruppi(voci.map((v) => v.gruppo));
  return {
    trovate,
    voci: voci.map((v) => ({ voce: v, risposta: risposte[v.gruppo], valore: G().valoreIn(v, risposte[v.gruppo]), perche: perche(risposte[v.gruppo]) })),
  };
}

/** Una voce sola: { valore, risposta } o { errore }. */
async function leggiUna(voce) {
  const risposta = (await leggiGruppi([voce.gruppo]))[voce.gruppo];
  const valore = G().valoreIn(voce, risposta);
  return valore === undefined ? { errore: perche(risposta) } : { valore, risposta };
}

/**
 * Scrive e registra il cambio nel filo, annullabile. `valore` è quello che il server dice di avere, `undefined` se non
 * l'ha ridetto; `avviso` quello che chi ha chiesto deve sapere.
 */
async function scrivi(voce, prima, dopo) {
  // Una mappa salvata intera riparte da quella di adesso: un cambio arrivato mentre il riquadro aspettava resta.
  const fresca = voce.daFresco ? await leggiUna(voce) : {};
  if (fresca.errore) return { ok: false, errore: fresca.errore };
  const messaggio = voce.scrivi(dopo, fresca.risposta, prima);
  if (!messaggio) return { ok: false, errore: `nel frattempo è cambiato altro: si rimette a mano. ${G().dove(voce)}`.replace(/\.$/, '') };
  const r = await manda(messaggio);
  if (r.ok === false) return { ok: false, errore: perche(r) };
  let letto = G().valoreIn(voce, r);
  // Una porta che risponde solo «fatto»: il valore si rilegge, non si presume.
  if (letto === undefined) letto = (await leggiUna(voce)).valore;
  const valore = letto === undefined ? dopo : letto;
  let avviso = '';
  if (letto === undefined) avviso = 'il server l\'ha preso ma non sono riuscito a rileggerlo';
  else if (!G().uguali(letto, dopo)) avviso = `il server ha messo ${G().dillo(voce, letto)}, non ${G().dillo(voce, dopo)}`;
  else if (r.applicate && (r.applicate.ok === false || (r.applicate.errori || []).length)) avviso = 'è scritto, ma a una parte dei posti arriva col prossimo giro del server, entro un\'ora';
  else if (r.avviso) avviso = r.avviso;
  require('./registroCambi').registra({
    tipo: 'gestione',
    cambi: G().uguali(prima, valore) ? [] : [{
      chiave: `gestione:${voce.chiave}`, nome: voce.nome, prima, dopo: valore, testoPrima: G().dillo(voce, prima), testoDopo: G().dillo(voce, valore),
      ...(G().libera(voce) ? { libero: true } : {}),
      ...(G().riscrivibile(voce, prima) ? {} : { senzaRitorno: true }),
    }],
  });
  try { porte.annuncia({ type: MSG().GESTIONE_CAMBIATA, scheda: voce.sezione }); } catch (_) {}
  return { ok: true, valore, avviso };
}

// Quanto si aspetta una stima prima di mostrare il riquadro senza.
const ATTESA_STIMA_MS = 4000;
/** Quanto costa il valore nuovo, la stessa stima che la pagina scrive accanto al campo; '' se la voce non ne ha una. */
async function stima(voce, prima, dopo, risposta) {
  const conto = async () => {
    if (voce.stimaDi) return porte.stimaModello({ action: voce.stimaDi.action, nuovo: dopo, adesso: prima, registry: voce.stimaDi.registro(risposta) });
    if (!voce.stima) return '';
    const r = await manda(voce.stima(dopo, risposta));
    return r.ok && r.testo ? r.testo : '';
  };
  let attesa;
  const tardi = new Promise((res) => { attesa = setTimeout(() => res(''), ATTESA_STIMA_MS); });
  try { return String(await Promise.race([conto(), tardi]) || ''); } catch (_) { return ''; } finally { clearTimeout(attesa); }
}

const voceDelCambio = (c) => G().voci().find((v) => `gestione:${v.chiave}` === String(c && c.chiave)) || null;

/** Rimette i valori di prima di un evento: { ok } o { ok:false, motivo }. Gira dentro l'annullo del registro. */
async function rimetti(evento) {
  if (!porte.owner()) return { ok: false, motivo: SOLO_OWNER };
  for (const c of evento.cambi) {
    const voce = voceDelCambio(c);
    if (!voce) return { ok: false, motivo: 'questa impostazione di Gestione non c\'è più' };
    const ora = await leggiUna(voce);
    if (ora.errore) return { ok: false, motivo: ora.errore };
    const comera = voce.annullo ? voce.annullo(ora.valore, c) : c.prima;
    if (G().uguali(ora.valore, comera)) continue;
    const r = await scrivi(voce, ora.valore, comera);
    if (!r.ok) return { ok: false, motivo: r.errore };
  }
  return { ok: true };
}

/** Annullare quell'evento toglie un controllo? Con la strada a mano, per il no. */
function annulloAllenta(evento) {
  const c = ((evento && evento.cambi) || []).find((x) => { const v = voceDelCambio(x); return !v || G().allenta(v, x.prima, x.dopo); });
  if (!c) return { allenta: false, dove: '' };
  const v = voceDelCambio(c);
  return { allenta: true, dove: v ? G().dove(v) : 'Si rimette a mano nella pagina Gestione.' };
}

module.exports = { porte, SOLO_OWNER, leggi, leggiUna, numeri, scrivi, stima, rimetti, annulloAllenta };
