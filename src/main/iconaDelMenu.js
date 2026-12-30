// Quello che il menu di un'icona del tasto destro scrive (#2556): la combinazione di tasti e il blocco. Lo chiede solo lo
// strato (src/main/stratoDelMenu.js), per il menu a schermo e dopo un gesto vero.
// Regole: patterns/il-tasto-destro-e-a-icone.md

// Le scritture partono dal menu, e in incognito restano nella sessione.
function dalMenu(incognito, lavoro) {
  const run = () => require('./services/registroCambi').con({ via: 'interfaccia', dove: 'menu' }, lavoro);
  return incognito ? require('./shim/storage').runIncognito(run) : run();
}

// Una combinazione sola: il rifiuto torna in parole, da mostrare dove la si sta scegliendo.
async function assegna(azione, valore, { incognito = false } = {}) {
  const C = globalThis.SN_COMBINAZIONI;
  if (!C.valida(azione)) return { ok: false, testo: C.testoRifiuto({ tipo: 'azione', nome: String(azione || '').slice(0, 40) }) };
  const { getEffectiveSettings, applySettingsUpdate } = require('./services/impostazioniEffettive');
  return dalMenu(incognito, async () => {
    const testo = String(valore == null ? '' : valore).slice(0, 80).trim();
    const no = C.rifiuto(azione, testo, (await getEffectiveSettings()).combinazioni);
    if (no) return { ok: false, testo: C.testoRifiuto(no) };
    const dopo = await applySettingsUpdate({ combinazioni: { [azione]: testo } }, { scelta: true });
    return { ok: true, combinazioni: { ...(dopo && dopo.combinazioni) } };
  });
}

async function blocca(id, si, { incognito = false } = {}) {
  if (!globalThis.SN_DISPOSIZIONE_ICONE.esiste(id)) return { ok: false };
  const layout = await dalMenu(incognito, () => require('./services/layoutIcone').blocca(id, si, { incognito }));
  return { ok: !!layout };
}

module.exports = { assegna, blocca };
