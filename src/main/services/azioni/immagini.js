// Le azioni di Filo sulle immagini delle risposte (#2272): trovarle sul web e crearle con un modello.
// Esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta; il lavoro vero sta in ../immaginiDelleRisposte.js.

const ImmaginiChat = require('../immaginiDelleRisposte');
const { getEffectiveSettings, Gate, doveSiSceglieIlModello } = require('../impostazioniEffettive');

async function azioneImmaginiWeb(action) {
  const query = globalThis.SN_ACTION_LEVELS.ricercaImmaginiDi(action);
  if (!query) return { executed: false, kept: true, output: { cerca: '', immagini: [], error: 'ricerca vuota' } };
  try {
    const settings = await getEffectiveSettings();
    const r = await ImmaginiChat.cerca(query, { tavilyKey: (settings.apiKeys && settings.apiKeys.tavily) || '' });
    return { executed: r.ok, kept: true, output: { cerca: query, immagini: r.immagini, provider: r.provider || '', ...(r.reason ? { reason: r.reason } : {}) } };
  } catch (e) {
    return { executed: false, kept: true, output: { cerca: query, immagini: [], error: (e && e.message) || String(e) } };
  }
}

async function azioneGeneraImmagine(action, { avanzamento = null } = {}) {
  const descrizione = globalThis.SN_ACTION_LEVELS.descrizioneImmagineDi(action);
  if (!descrizione) return { executed: false, kept: true, output: { descrizione: '', immagini: [], error: 'descrizione vuota' } };
  // Lo strumento si chiama «web», e per tutto il disegno la riga d'attesa direbbe «Cerco sul web…» (#3497).
  try { if (avanzamento) avanzamento(0, 1); } catch (_) {}
  try {
    const settings = await getEffectiveSettings();
    const proporzioni = globalThis.SN_IMMAGINI_MODELLI.PROPORZIONI.find((p) => p === String(action.proporzioni || '').replace(/\s/g, '')) || '';
    const r = await ImmaginiChat.genera(descrizione, { settings, gate: Gate, proporzioni });
    return {
      executed: r.ok, kept: true,
      output: {
        descrizione, ...(proporzioni ? { proporzioni } : {}), immagini: r.immagini, ...(r.riprova ? { riprova: true } : {}), ...(r.spenta ? { spenta: true } : {}),
        ...(r.reason ? { reason: r.reason } : {}), ...(r.testo ? { testo: r.testo } : {}),
        // Dove si rimedia: coi modelli predefiniti la scelta non c'è, e mandarci l'utente lo lascerebbe senza strada.
        ...(r.senzaModello ? { senzaModello: true, dove: doveSiSceglieIlModello(settings, globalThis.SN_CONST.ACTIONS.IMAGE_GEN) } : {}),
      },
    };
  } catch (e) {
    return { executed: false, kept: true, output: { descrizione, immagini: [], error: (e && e.message) || String(e) } };
  }
}

module.exports = {
  IMMAGINI_WEB: azioneImmaginiWeb,
  GENERA_IMMAGINE: azioneGeneraImmagine,
};
