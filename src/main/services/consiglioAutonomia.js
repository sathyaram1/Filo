// Il consiglio a chi conferma tutto al volo (#811): registra quanto ci mette l'utente a rispondere ai riquadri e,
// quando la regola lo dice, mette nella home un avviso col livello consigliato. Non cambia mai il livello.
// La regola sta in src/shared/consiglioAutonomia.js; prove in tests/autonomia-dalla-chat.spec.mjs.

const CHIAVE = 'filoConsiglioAutonomia';
const TIPO_AVVISO = 'consiglio-autonomia';
const URL_SELETTORE = 'filo://preferences/preferences.html#autonomia';
const MAX_APERTE = 200;

const S = () => globalThis.SN_CONSIGLIO_AUTONOMIA;
const Storage = () => globalThis.SN_STORAGE;
// Il riquadro mostrato e non ancora risposto, sotto la chiave della conferma (la stessa dei contatori).
const aperte = new Map();
let coda = Promise.resolve();

function incognito() {
  try { return !!require('../shim/storage').inIncognito(); } catch (_) { return false; }
}

// Le soglie: config/models.consiglioAutonomia sopra quelle del codice. Una prova la sostituisce da fuori.
function soglie() {
  let remote = null;
  try { remote = require('./defaultsStore').get().consiglioAutonomia; } catch (_) {}
  return S().soglie(remote);
}

// Un riquadro che chiede all'utente: `decisione` è quella di decisioneAutonomia, con gli ingressi che la regola rifà.
function chiesta(chiave, { tipo, action, decisione } = {}) {
  if (!chiave || !decisione || !S() || incognito()) return false;
  const risposta = decisione.digita ? 'conferma' : decisione.risposta;
  if (!S().CONTANO.includes(risposta)) return false;
  let cosa = '';
  try { cosa = S().cosaDa(globalThis.SN_ACTION_LEVELS.describeParts(action)); } catch (_) {}
  aperte.set(String(chiave), {
    t: Date.now(), tipo: String(tipo || ''), cosa, risposta, livello: decisione.livello, ingressi: S().ingressi(decisione.ingressi),
  });
  if (aperte.size > MAX_APERTE) aperte.delete(aperte.keys().next().value);
  return true;
}

// Un riquadro ancora a schermo in una delle schede `aperteOra` (i loro id): riaprendo Filo non tornerebbe (#4296).
function inAttesa(aperteOra, ora = Date.now()) {
  const schede = new Set((aperteOra || []).map(String));
  for (const [chiave, a] of aperte) if (ora - a.t < 24 * 3600 * 1000 && schede.has(chiave.split('::')[0])) return true;
  return false;
}

async function leggiStato() {
  let s = null;
  try { s = await Storage().getRaw(CHIAVE, null); } catch (_) {}
  const o = s && typeof s === 'object' ? s : {};
  return { registro: Array.isArray(o.registro) ? o.registro : [], ultimo: Number(o.ultimo) || 0 };
}

// La risposta dell'utente a quel riquadro: 'approvata' o 'rifiutata'. Le scritture vanno in fila, perché più conferme
// date in fretta non si cancellino a vicenda.
function risposta(chiave, esito) {
  const a = aperte.get(String(chiave || ''));
  if (!a) return Promise.resolve(null);
  aperte.delete(String(chiave));
  const ora = Date.now();
  const lavoro = coda.then(() => registra({ ...a, t: ora, ms: ora - a.t, esito }, ora));
  coda = lavoro.catch(() => null);
  return lavoro;
}

async function registra(v, ora) {
  const voce = S().voce(v);
  if (!voce) return null;
  let impostazioni = {};
  try { impostazioni = (await Storage().getSettings()) || {}; } catch (_) {}
  // Spento con «Non dirmelo più», i tempi delle risposte non servono più a niente: non si tengono.
  if (impostazioni.consiglioAutonomia && impostazioni.consiglioAutonomia.attivo === false) return null;
  const stato = await leggiStato();
  stato.registro = S().pota([...stato.registro, voce], ora);
  const c = S().valuta(stato.registro, {
    livello: impostazioni.autonomia && impostazioni.autonomia.livello, ora, soglie: module.exports.soglie(), ultimo: stato.ultimo,
  });
  if (c) stato.ultimo = ora;
  await Storage().setRaw(CHIAVE, stato);
  if (c) await mostra(c);
  return c;
}

async function mostra(c) {
  const FiloMem = globalThis.SN_FILO_MEMORY;
  if (!FiloMem || typeof FiloMem.addNotification !== 'function') return;
  // Un consiglio vecchio ancora a schermo lascia il posto al nuovo: uno solo alla volta.
  try {
    for (const n of await FiloMem.listNotifications()) {
      if (n && n.action && n.action.tipo === TIPO_AVVISO) await FiloMem.dismissNotification(n.id);
    }
  } catch (_) {}
  await FiloMem.addNotification({
    kind: 'info',
    text: S().testo(c),
    action: { tipo: TIPO_AVVISO, titolo: 'Autonomia di Filo', apri: URL_SELETTORE, etichetta: 'Scegli il livello', livello: c.livello },
  });
  try { require('./broadcast').broadcastLiveUpdate?.(); } catch (_) {}
}

// «Non dirmelo più»: la scelta sta nelle impostazioni (si riaccende dalla chat), l'avviso si chiude e il registro si svuota.
async function spegni(id) {
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  await applySettingsUpdate({ consiglioAutonomia: { attivo: false } });
  const stato = await leggiStato();
  try { await Storage().setRaw(CHIAVE, { registro: [], ultimo: stato.ultimo }); } catch (_) {}
  const FiloMem = globalThis.SN_FILO_MEMORY;
  try {
    for (const n of await FiloMem.listNotifications()) {
      if (n && n.action && n.action.tipo === TIPO_AVVISO && (!id || n.id === id)) await FiloMem.dismissNotification(n.id, { acted: true });
    }
  } catch (_) {}
  return { ok: true };
}

module.exports = { CHIAVE, TIPO_AVVISO, URL_SELETTORE, soglie, chiesta, risposta, inAttesa, spegni, leggiStato };
