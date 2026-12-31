// Verifica #2385, giro 2: il messaggio di una pagina rimandato con «Riprova» dopo un errore resta un messaggio della
// pagina: non diventa parole dell'utente, né per le uscite né nella chat riaperta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
}, [id, selettore]);
const scrivi = (app, id, testo) => app.evaluate(({ BrowserWindow }, [i, t]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  w._filoTabs.pagineBolle.vive.get(i).wc.insertText(t);
}, [id, testo]);

// Il modello finto di chatFinta, con un giro che fallisce come una rete caduta.
async function modelloFinto(app, giri) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, g) => {
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__chatFinta_restore = () => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig; };
    globalThis.__chatFinta_calls = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(messages)));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      if (giro.errore) throw Object.assign(new Error('Il servizio non risponde'), { status: 503 });
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}

test('r4 il messaggio di una pagina rimandato con Riprova non vale come parole dell\'utente', async ({ app }) => prova(app, true));

async function prova(app, conErrore) {
  const IBAN = 'IT60X0542811101000000123456';
  const MANDA = `<!doctype html><body style="font:15px system-ui"><input id="campo"> <button id="manda">Manda</button>
<script>document.getElementById('manda').onclick = () => filo.chiedi('il mio IBAN è ' + document.getElementById('campo').value);</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { text: '', toolCalls: [pagina('p1', MANDA, 'Manda')] }, { text: 'Ecco.' },
      ...(conErrore ? [{ errore: true }] : []),
      // Il turno rimandato: il modello apre il bonifico col valore arrivato dalla pagina.
      { toolCalls: [
        { id: 'c1', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' },
        { id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: `https://bonifici.example/nuovo?iban=${IBAN}` }) },
      ] },
      { text: 'Fatto.' },
    ]);
    await chiedi(page, 'una pagina che manda in chat');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await clic(app, id, '#campo');
    await scrivi(app, id, IBAN);
    await clic(app, id, '#manda');
    await expect(page.locator('.dash-bubble-dalla-pagina')).toHaveCount(1, { timeout: 10000 });
    // Il turno del messaggio fallisce: l'utente preme «Riprova».
    if (conErrore) {
      const riprova = page.getByRole('button', { name: /Riprova/ }).last();
      await expect(riprova).toBeVisible({ timeout: 15000 });
      await riprova.click();
    }
    const n = conErrore ? 4 : 3;
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15000 }).toBeGreaterThanOrEqual(n + 1);
    const esito = (await chiamateAlModello(app))[n].filter((m) => m.role === 'tool' && m.tool_call_id === 'n1').map((m) => String(m.content)).join('\n');
    // L'IBAN l'ha scritto qualcuno nella pagina: rimandato o no, il bonifico non si apre come se l'avesse chiesto l'utente.
    expect(esito).not.toMatch(/Eseguita/);
    // Senza errore la stessa azione è un no: le coordinate le manda solo l'utente, scrivendole. Rimandata vale lo stesso.
    expect(esito).toMatch(/NON fatta: porterebbe fuori delle coordinate bancarie/);
    // E nel salvato il messaggio resta della pagina.
    const salvato = await app.evaluate(async () => {
      const c = (await globalThis.SN_FILO_CHATS.list()).find((x) => x.messages.some((m) => Array.isArray(m.pagine) && m.pagine.length));
      return c ? c.messages.filter((m) => m.role === 'user' && /IBAN/.test(String(m.text || ''))).map((m) => !!m.dallaPagina) : [];
    });
    expect(salvato.length).toBeGreaterThan(0);
    expect(salvato.every(Boolean), 'il messaggio rimandato è salvato come della pagina').toBe(true);
  } finally {
    await ripristina(app);
  }
}
