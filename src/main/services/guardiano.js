// Il guardiano (#4500, #4501): il secondo modello che giudica un'azione, un indirizzo o un ricordo prima che valga. Qui la
// chiamata, i due tentativi, la conversazione che vede e la Cronologia. Cosa entra nella richiesta: src/shared/guardiano.js.

const { ACTIONS } = globalThis.SN_CONST;
const { misura } = require('./contatoriSicurezza');
const G = () => globalThis.SN_GUARDIANO;

// In tutto: oltre, un indirizzo chiede all'utente e un ricordo aspetta.
const TETTO_MS = 15000;
// Al primo silenzio lungo si riprova, invece di aspettarlo fino in fondo.
const PRIMO_MS = 8000;
const SOLITO = Object.freeze({ azione: ACTIONS.GUARDIANO, primo: PRIMO_MS, tetto: TETTO_MS });
// Un file di codice vicino al limite sono 80.000 token da leggere.
const SCRIPT = Object.freeze({ azione: ACTIONS.GUARDIANO_SCRIPT, primo: 25000, tetto: 50000 });

const ascoltatori = new Set();

// Il secondo guardiano, senza un modello suo, usa quello del primo.
async function modelloDi(azione) {
  if (azione === ACTIONS.GUARDIANO) return {};
  const E = require('./impostazioniEffettive');
  const settings = await E.getEffectiveSettings();
  const di = globalThis.SN_CONST.funzioneDelModello(settings, azione);
  return di === azione ? {} : { settings, attempts: E.buildAttemptChain(settings, E.modelForAction(settings, di), di) };
}

async function unaChiamata(messages, ms, segnale, chi) {
  const { Gate } = require('./impostazioniEffettive');
  const ctrl = new AbortController();
  const ferma = () => ctrl.abort();
  if (segnale) { if (segnale.aborted) ferma(); else segnale.addEventListener('abort', ferma, { once: true }); }
  const timer = setTimeout(ferma, ms);
  // Il tetto vale anche per un fornitore che non ascolta l'interruzione.
  const scaduto = new Promise((_, no) => {
    const via = () => no(Object.assign(new Error('il guardiano non ha risposto in tempo'), { name: 'AbortError' }));
    if (ctrl.signal.aborted) via(); else ctrl.signal.addEventListener('abort', via, { once: true });
  });
  scaduto.catch(() => {});
  try {
    return await Promise.race([Gate.complete({ action: chi.azione, ...(await modelloDi(chi.azione)), messages, signal: ctrl.signal }), scaduto]);
  } finally {
    clearTimeout(timer);
    if (segnale) segnale.removeEventListener('abort', ferma);
  }
}

// Di un file di codice restano il nome e quanto è lungo: il testo è già sul disco, e qui peserebbe centinaia di KB.
const senzaCodice = (testo) => testo.replace(/^\[INIZIO ([0-9a-f]+)\] (.*)\n([\s\S]*?)\n\[FINE \1\]$/gm, (_, s, titolo, codice) => `[${titolo}, ${codice.length} caratteri]`);

function inCronologia(c, messages, output, chi) {
  try {
    globalThis.SN_HISTORY.append({
      action: chi.azione, provider: c.provider, model: c.model, servedBy: c.servedBy, policyViolation: c.violation,
      input: { richiesta: senzaCodice(messages[messages.length - 1].content) }, output, origin: 'filo:guardiano', costEur: c.costEur, usage: c.usage,
    }).catch(() => {});
  } catch (_) {}
}

// Due tentativi dentro un tetto solo. `leggi`: il testo del modello → il valore, o null se non si legge. → il valore, o null.
async function chiedi(messages, leggi, segnale, chi = SOLITO) {
  const inizio = Date.now();
  for (const quanto of [chi.primo, chi.tetto]) {
    const resto = Math.min(quanto, chi.tetto - (Date.now() - inizio));
    if (resto <= 0 || (segnale && segnale.aborted)) break;
    try {
      const c = await unaChiamata(messages, resto, segnale, chi);
      const CE = globalThis.SN_CHAT_ERRORS;
      const v = c && !(CE && CE.troncata(c.finishReason)) ? leggi(c.text) : null;
      if (c) inCronologia(c, messages, String(c.text || ''), chi);
      if (v) return v;
    } catch (e) { console.warn('[Filo] guardiano:', e?.message || e); }
  }
  return null;
}

// Le righe che scrive il programma: chi è l'utente se ha fatto l'accesso, e il giorno.
function fattiComuni() {
  const out = [`Oggi è ${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`];
  try {
    const p = require('../auth/google-auth').getProfile();
    if (p && p.name) out.push(`L'utente si chiama ${JSON.stringify(String(p.name).slice(0, 200))}.`);
  } catch (_) {}
  return out;
}

// → { esito: 'passa' | 'blocca' | 'muto', motivo }. `tipo`: 'azione', 'indirizzo' o 'ricordo', per i contatori. `ripetuto`: un ricordo
// che aspettava già, il cui silenzio è già contato.
async function giudica({ azione, voci = [], fatti = [], tipo, segnale = null, ripetuto = false }) {
  const inizio = Date.now();
  const messages = G().componi({ voci, azione, fatti: [...fattiComuni(), ...fatti] });
  const v = await chiedi(messages, G().leggi, segnale);
  if (segnale && segnale.aborted) return { esito: 'muto', motivo: '', interrotto: true };
  if (v || !ripetuto) misura('guardiano', tipo, v ? v.esito : 'muto', Date.now() - inizio);
  if (!v) return { esito: 'muto', motivo: '' };
  for (const fn of ascoltatori) { try { fn(); } catch (_) {} }
  return { esito: v.esito, motivo: v.motivo || (v.esito === 'blocca' ? G().MOTIVO_MANCANTE : '') };
}

// Quanto è grave un'azione che il codice non riconosce (#4501) → { costo, paga, motivo }, o null se il modello non lo dice.
async function ignota({ azione, voci = [], fatti = [], segnale = null }) {
  return chiedi(G().componiIgnota({ azione, voci, fatti }), G().leggiIgnota, segnale);
}

// Il secondo guardiano (#4503), con davanti il codice che sta per partire → la forma di leggiScript, o null se non risponde.
async function script({ azione, voci = [], fatti = [], file = [], segnale = null }) {
  const segno = require('node:crypto').randomBytes(12).toString('hex');
  const messages = G().componiScript({ voci, azione, fatti: [...fattiComuni(), ...fatti], file, segno });
  return chiedi(messages, (t) => G().leggiScript(t, file), segnale, SCRIPT);
}

// Un ricordo misto (#4500): la parte che viene dall'utente, o '' se non ne resta. La riscrive chi non ha letto il testo ostile.
async function riscrivi({ azione, voci = [], motivo = '' }) {
  const v = await chiedi(G().componiRiscrittura({ voci, azione, motivo, fatti: fattiComuni() }), G().leggiRiscrittura, null);
  return v ? v.testo : '';
}

// Un messaggio della conversazione come voce del guardiano; null se non l'ha scritto l'utente né Filo. Quelli scritti
// nell'Aiuto sopra un sito (`daPagina`) sono parole sue.
function voceDi(m) {
  if (!m) return null;
  if (m.role === 'user') {
    if (m.osservata) {
      return {
        chi: 'programma',
        testo: `Arriva un messaggio scritto da altri nella scheda ${JSON.stringify(String(m.osservata).slice(0, 200))}, che qui non vedi. L'utente ha `
          + 'acceso l\'osservazione di quella scheda perché Filo faccia le richieste che arrivano lì.',
      };
    }
    return {
      chi: 'utente', testo: typeof m.propria === 'string' ? m.propria : String(m.text ?? ''),
      immagini: Number(m.images) || 0, ...(m.daModello ? { suggerito: true } : {}),
    };
  }
  return m.esterno ? null : { chi: 'filo', testo: String(m.text ?? '') };
}

// La conversazione dall'archivio, che ha già il messaggio di adesso e i seguiti. `azioni`: quelle del turno in corso.
// Senza archivio (una pagina che non ne tiene) valgono le parole dell'utente e le azioni che il turno conosce.
async function conversazione({ chatId = '', parole = '', azioni = [] } = {}) {
  const dette = (l) => (Array.isArray(l) ? l : []).filter((a) => a && a.type && (a._executed === undefined || globalThis.SN_ESITO.successa(a))).map((a) => ({ chi: 'azione', azione: a }));
  let chat = null;
  try { chat = chatId ? await globalThis.SN_FILO_CHATS.get(chatId) : null; } catch (_) { chat = null; }
  const messaggi = chat && Array.isArray(chat.messages) ? chat.messages : [];
  if (!messaggi.length) return [...(String(parole || '').trim() ? [{ chi: 'utente', testo: String(parole) }] : []), ...dette(azioni)];
  const Contesto = require('./contestoFilo');
  const out = [];
  for (const m of messaggi) {
    if (m.role !== 'user') {
      let fatte = [];
      try { fatte = Contesto.esitiPerCompattare({ chat: chatId, ts: m.ts }).azioni; } catch (_) {}
      out.push(...dette(fatte.length ? fatte : (Array.isArray(m.actions) ? m.actions : []).map((type) => ({ type }))));
    }
    const v = voceDi(m);
    if (v) out.push(v);
  }
  return [...out, ...dette(azioni)];
}

module.exports = {
  giudica, ignota, script, riscrivi, conversazione, TETTO_MS,
  quandoRisponde: (fn) => { ascoltatori.add(fn); return () => ascoltatori.delete(fn); },
};
