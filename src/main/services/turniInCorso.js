// I turni della chat in volo: lo stop, i seguiti scritti mentre Filo lavora, la prenotazione della ripresa dell'intervista (#3520).
// Il turno vero sta in src/main/services/turnoChat.js, i seguiti serbati in seguitiInAttesa.js, la diretta in turniVivi.js.
// Prove: tests/chat-seguito-ricarica.spec.mjs.

const FiloMem = globalThis.SN_FILO_MEMORY;
const Onboarding = globalThis.SN_ONBOARDING;
const { saveOnboarding } = require('./intervista');
const SeguitiInAttesa = require('./seguitiInAttesa');
const TurniVivi = require('./turniVivi');

// Un turno rimasto a metà riparte da solo, ma con due schede nuove ripartirebbe due volte:
// chi arriva primo prende la ripresa. In memoria: se il processo muore, muore con lui.
const ONB_RESUME_CLAIM_MS = 120000;
let onbResumeClaimedAt = 0;
// Un turno dell'intervista già in volo tiene la ripresa anche se nessuna scheda l'ha prenotata: una scheda nuova
// aperta mentre Filo risponde rimandava lo stesso messaggio, e la risposta arrivava due volte (#1219).
let onbTurniInVolo = 0;
function turnoAccoglienzaInVolo(delta) { onbTurniInVolo += delta; }
function claimOnboardingResume() {
  if (onbTurniInVolo > 0) return false;
  const now = Date.now();
  if (onbResumeClaimedAt && now - onbResumeClaimedAt < ONB_RESUME_CLAIM_MS) return false;
  onbResumeClaimedAt = now;
  return true;
}
function releaseOnboardingResume() { onbResumeClaimedAt = 0; }

// I turni di chat in corso, per chi li vuole fermare o aggiungere un seguito (#578, #1296): reqId → turno. Solo in
// memoria. Un turno si registra appena il messaggio arriva, prima di preparare la richiesta, e `chiuso` vuol dire che ha
// già la sua risposta: da lì uno stop non scrive più niente.
const turniInCorso = new Map();
// Uno stop arrivato prima che il turno si registri vale lo stesso: lo si tiene da parte e il turno lo trova quando si
// registra. Scadono, per i turni che non arrivano mai.
const stopPrimaDelTurno = new Map();
const STOP_PRIMA_TTL_MS = 10 * 60 * 1000;
function registraTurno(reqId, wc) {
  const turno = { wcId: wc && wc.id, ctrl: new AbortController(), fermato: false, chiuso: false, accoglienza: false, seguiti: [], letti: new Set() };
  if (!reqId) return turno;
  turniInCorso.set(String(reqId), turno);
  const prima = stopPrimaDelTurno.get(String(reqId));
  stopPrimaDelTurno.delete(String(reqId));
  if (prima && prima.wcId === turno.wcId) turno.fermato = true;
  return turno;
}
// La scheda che riprende un turno lasciato da un'altra (#4313) lo ferma e ci aggiunge un seguito come se fosse nato lì.
function passaTurno(reqId, wc) {
  const t = turniInCorso.get(String(reqId || ''));
  if (t && wc) t.wcId = wc.id;
}
function togliTurno(reqId, turno) {
  if (reqId && turniInCorso.get(String(reqId)) === turno) turniInCorso.delete(String(reqId));
}
// L'accoglienza riparte da sola su un messaggio dell'utente senza risposta: lo stop si scrive quando si preme, non
// quando l'azione fermata finisce, o una pagina ricaricata in quei secondi rifà il turno (#1296).
async function segnaStopAccoglienza(turno) {
  const stato = await FiloMem.getOnboarding();
  if (turno.chiuso) return;
  await saveOnboarding(Onboarding.segnaFermato(stato));
}
// Fermato dall'utente (#578): la chiamata in volo si interrompe e nessuna azione nuova parte; quelle già partite
// finiscono e restano raccontate. Una risposta già finita invece arriva: fermare riguarda il lavoro che resta.
async function fermaFiloChat(reqId, wc) {
  if (!reqId) return false;
  const t = turniInCorso.get(String(reqId));
  if (!t) {
    const ora = Date.now();
    for (const [k, v] of stopPrimaDelTurno) if (ora - v.at > STOP_PRIMA_TTL_MS) stopPrimaDelTurno.delete(k);
    stopPrimaDelTurno.set(String(reqId), { wcId: wc && wc.id, at: ora });
    return true;
  }
  // Ferma solo la scheda che l'ha avviato: un'altra pagina di Filo non tocca il lavoro di questa.
  if (t.wcId !== (wc && wc.id)) return false;
  t.fermato = true;
  TurniVivi.segnaFermato(reqId);
  try { t.ctrl.abort(); } catch (_) {}
  if (t.accoglienza && !t.chiuso) {
    try { await segnaStopAccoglienza(t); } catch (e) { console.warn('[Filo] stop dell\'accoglienza non scritto', e?.message || e); }
  }
  return true;
}
// Un seguito scritto mentre il turno lavora (#1296) entra al suo passo dopo; se il turno non ne ha, lo manda la scheda a
// turno finito. Lo prende solo il turno della scheda che lo scrive, non fermato, non chiuso, non dell'accoglienza (lei
// tiene la conversazione nel suo stato, e il seguito la aspetta). `togli`: ritirato prima che il modello lo legga.
function seguitoFiloChat({ reqId, id, testo, togli = false, serba = null, orfani = false, pagina = '' } = {}, wc) {
  if (orfani) return { seguiti: SeguitiInAttesa.orfani(wc, String(pagina || ''), togliDaiTurni) };
  const chiave = String(id || '');
  if (serba) return { serbato: SeguitiInAttesa.serba(chiave, serba, wc) };
  if (togli) SeguitiInAttesa.ritira(chiave, wc);
  const t = reqId ? turniInCorso.get(String(reqId)) : null;
  if (!t || t.wcId !== (wc && wc.id) || !chiave) return { accolto: false, tolto: !!togli };
  if (togli) {
    const i = t.seguiti.findIndex((s) => s.id === chiave);
    if (i >= 0) t.seguiti.splice(i, 1);
    return t.letti.has(chiave) ? { letto: true, tolto: false } : { tolto: true };
  }
  const parole = String(testo || '').trim();
  if (!parole || t.fermato || t.chiuso || t.accoglienza || t.letti.has(chiave)) return { accolto: false };
  if (!t.seguiti.some((s) => s.id === chiave)) t.seguiti.push({ id: chiave, testo: parole });
  return { accolto: true };
}

function togliDaiTurni(id, wcId) {
  for (const t of turniInCorso.values()) {
    if (t.wcId !== wcId) continue;
    const i = t.seguiti.findIndex((x) => x.id === id);
    if (i >= 0) t.seguiti.splice(i, 1);
  }
}
const NOTA_SEGUITO ='[L\'utente ha scritto questo mentre lavoravi alla sua richiesta di prima.]';

module.exports = {
  occupato: (tranne = '') => [...turniInCorso.keys()].some((k) => k !== tranne),
  turnoAccoglienzaInVolo,
  claimOnboardingResume,
  releaseOnboardingResume,
  registraTurno,
  passaTurno,
  togliTurno,
  fermaFiloChat,
  seguitoFiloChat,
  NOTA_SEGUITO,
};
