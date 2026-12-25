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
