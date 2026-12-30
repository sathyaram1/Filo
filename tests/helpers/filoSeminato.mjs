// Accende il modello di decisione, finto, che a ogni messaggio dice «serve un ricordo» (senza, nessun ricordo entra da
// sé, #3271) e fa i vettori degli scambi vecchi, come dopo una risposta. Va dopo le impostazioni e i vettori finti.
export async function accendiRicordi(app, { massimo = null, vettori = true } = {}) {
  await app.evaluate(async (_e, { massimo, vettori }) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({
      models: { ...s.models, [globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...s.modelRegistry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
      ricordi: { massimo },
    });
    globalThis.SN_PROVIDER_OPENROUTER.decisions = async ({ model, questions }) => ({
      answers: Object.fromEntries(Object.keys(questions || {}).map((n) => [n, { type: 'noul', noul: n === 'r_ricordi' || n === 'i_nessuna' ? 0.95 : 0.02 }])),
      model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 },
    });
    if (vettori) await globalThis.SN_RICORDI_FILO.completa();
  }, { massimo, vettori });
}

// Conversazioni di ore fa nel filo, come le avrebbe scritte Filo.
// `chat`: [{ id, oreFa, scambi: [[utente, filo]], titolo?, classe? }]; `classe` 5 è una risposta che aveva letto il web.
export async function semina(app, chat) {
  await app.evaluate(async (_e, { chat, ora }) => {
    const E = globalThis.SN_FILO_EVENTI;
    const T = E.TIPI;
    const ev = [];
    for (const c of chat) {
      const ts = (piu) => new Date(ora - c.oreFa * 3600000 + piu).toISOString();
      ev.push(E.crea(T.CHAT_APERTA, { chat: c.id }, { ts: ts(0), dispositivo: 'prova', autore: 'utente' }));
      c.scambi.forEach(([u, f], i) => {
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'user', text: u } }, { ts: ts(i * 60000 + 1000), dispositivo: 'prova', autore: 'utente' }));
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'filo', text: f, ...(c.classe ? { classeLetta: c.classe } : {}) } }, { ts: ts(i * 60000 + 5000), dispositivo: 'prova', autore: 'filo' }));
      });
      ev.push(E.crea(T.CHAT_CHIUSA, { chat: c.id }, { ts: ts(600000), dispositivo: 'prova', autore: 'utente' }));
      if (c.titolo) ev.push(E.crea(T.CHAT_TITOLO, { chat: c.id, title: c.titolo, kind: 'conversazione' }, { ts: ts(600000), dispositivo: 'prova', autore: 'filo' }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, { chat, ora: Date.now() });
}
