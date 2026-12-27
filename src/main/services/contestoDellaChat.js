// Il CONTESTO dell'utente per la chat (SPEC-CONTESTO § La richiesta): le sue sezioni, e la preparazione prima che il
// messaggio parta. Non manda niente a nessuno: legge, compone, e passa il testo al filtro dei dati privati.

const Defaults = require('./defaultsStore');
const ContestoFilo = require('./contestoFilo');
const Compattazione = require('./compattazioneFilo');
const Pavimento = require('./pavimentoIsolato');
const NovitaInArrivo = require('./novitaInArrivo');
const { SN_CONST } = globalThis;
const { ACTIONS, PROMPTS } = SN_CONST;
const { cancelliDelModello } = require('./broadcast');
const { winOf } = require('./handlersComuni');
const { getEffectiveSettings, modelForAction, buildAttemptChain } = require('./impostazioniEffettive');
const { shellDeiComandi } = require('./porteUscita');
const { editorFileSummariesList } = require('./osservazioniPerModello');
const { memoriaPerModello } = require('./chiamateModello');

// La shell vera e le regole del livello, solo a modalità terminale accesa (#2986): il livello lo calcola sempre il main,
// le regole servono al modello per scegliere la forma. La shell è quella che eseguirà i comandi, chiesta a chi la dà a
// loro (#2986.1): un ripiego lì vale anche per il prompt.
async function terminaleDelPrompt(settings) {
  if (!settings || !settings.terminal || !settings.terminal.enabled) return null;
  const shell = await shellDeiComandi();
  const C = globalThis.SN_CMD_CLASSIFY;
  return { shell, regole: C && C.regoleInBreve ? C.regoleInBreve(shell) : '' };
}

/** I riassunti dei file dell'Editor: la lista e il suo testo. */
async function fileDellEditor() {
  const filesList = await editorFileSummariesList();
  let files = '';
  try { files = globalThis.SN_EDITOR_SUMMARY ? globalThis.SN_EDITOR_SUMMARY.renderForPrompt(filesList) : ''; } catch (_) {}
  return { files, filesList };
}

/** Il modello che riceverà la richiesta: il primo utilizzabile della catena. */
async function nomeDelModello({ settings, modelloChat, modelloPrimo }) {
  try {
    const ch = buildAttemptChain(settings || await getEffectiveSettings(), modelloChat, ACTIONS.FILO_CHAT);
    if (ch[0] && ch[0].model) return ch[0].model;
  } catch (_) {}
  return modelloPrimo || modelloChat;
}

async function sezioniDelContesto({ settings, nomeModello, memoriaNascosta = false, incognito = false, capacita, cambi, memoria = {}, statoSezioni, files, filesList }) {
  // Il diario del filo compattato (SPEC-CONTESTO § Tre livelli) sta nel CONTESTO, dopo la memoria.
  let diario = '';
  try { diario = memoriaNascosta ? '' : await Compattazione.sezione(incognito); } catch (e) { console.warn('[Filo] diario del filo non letto:', e?.message || e); }
  let terminale = null;
  try { terminale = await terminaleDelPrompt(await getEffectiveSettings()); } catch (_) {}
  return globalThis.SN_TRATTO_VIVO.sezioniUtente({
    sistema: process.platform, capacita, stile: (settings && settings.agentStyle) || '', modelName: nomeModello,
    profilo: memoria.profilo, preferenze: memoria.preferenze, espansioni: memoria.espansioni, cambi,
    statoSezioni: memoriaNascosta ? statoSezioni.filter((s) => s.chiave !== 'SUGGERIMENTI DELLA HOME') : statoSezioni,
    files, filesList, filo: diario, terminale, versione: await NovitaInArrivo.perIlContesto(),
  });
}

/** Il primo modello della catena scelta, col nome che ha dal fornitore. */
function primoModello(modelloChat, settings) {
  const primo = SN_CONST.parseModelRefs(modelloChat)[0];
  const voce = primo ? globalThis.SN_STIMA_COSTO.voceDi(primo, settings.modelRegistry || {}) : null;
  return voce ? voce.model : '';
}

let inCorso = null;
let ultimo = '';
/**
 * Il contesto che il prossimo messaggio porterebbe, composto e letto dal filtro prima che parta: il messaggio lo usa
 * e porta con sé solo quello che intanto è cambiato (ContestoFilo.anticipa). Con una fotografia ancora fresca non serve.
 */
function prepara(sender) {
  if (inCorso) return inCorso;
  inCorso = (async () => {
    if (require('../shim/storage').inIncognito()) return;
    const O = globalThis.SN_ONBOARDING;
    const intervista = O ? await globalThis.SN_FILO_MEMORY.getOnboarding() : { done: true };
    // Nell'intervista il contesto è un altro: si scalda almeno il filtro, che compila le sue regole solo su un testo lungo.
    if (!intervista.done && intervista.thread.length) { await Pavimento.prepara([PROMPTS.filoChatStatic()]); return; }
    const settings = await getEffectiveSettings();
    const tetti = globalThis.SN_FILO_CONTESTO.tetti(settings.contestoFilo, Defaults.get().contestoFilo);
    const foto = ContestoFilo.ultimaFotografia(false);
    if (foto && Date.now() - foto.usata < ContestoFilo.durataMs(tetti.cache)) return;
    const Fx = globalThis.SN_FX;
    const Caps = globalThis.SN_CAPABILITIES;
    const [cambi, memoria, stato, file, cancelli] = await Promise.all([
      Fx.get().then((fx) => Fx.formatForPrompt(fx)).catch(() => ''),
      memoriaPerModello(),
      globalThis.SN_FILO_STATE.assemble({ finestra: winOf(sender)?.id ?? null, schedaChat: sender?.tab?.id ?? null }),
      fileDellEditor(),
      cancelliDelModello(),
    ]);
    const modelloChat = String(modelForAction(settings, ACTIONS.FILO_CHAT) || '');
    const sezioni = await sezioniDelContesto({
      settings, nomeModello: await nomeDelModello({ settings, modelloChat, modelloPrimo: primoModello(modelloChat, settings) }), capacita: Caps ? Caps.renderIndexForPrompt(cancelli) : '',
      cambi, memoria, statoSezioni: stato.sezioniChat, ...file,
    });
    const testo = PROMPTS.filoChatDiSistema(ContestoFilo.anticipa({ sezioni }));
    if (testo === ultimo) return;
    ultimo = testo;
    await Pavimento.prepara([testo]);
  })().catch((e) => { console.warn('[Filo] contesto della chat non preparato:', e?.message || e); }).finally(() => { inCorso = null; });
  return inCorso;
}

// Al primo tasto, ma non subito: chi incolla e manda avrebbe il suo messaggio in coda dietro questo testo, che è lungo.
const DOPO_IL_TASTO_MS = 150;
let attesa = null;
function mentreScrive(sender) {
  annulla();
  attesa = setTimeout(() => { attesa = null; prepara(sender); }, DOPO_IL_TASTO_MS);
}
function annulla() { clearTimeout(attesa); attesa = null; }

module.exports = { sezioniDelContesto, fileDellEditor, primoModello, nomeDelModello, prepara, mentreScrive, annulla };
