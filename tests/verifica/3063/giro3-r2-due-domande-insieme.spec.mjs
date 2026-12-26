// #3063 dopo il riallineamento: main tiene separate due domande dell'Aiuto in volo insieme (#1449.1), e la raccolta dei
// commenti, che dura fino a due minuti, deve scrivere al posto della sua.
import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const PAGINA = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Il blog del pane</title></head><body>
<article><h1>Ricetta</h1><p>${'Una ricetta lunga, raccontata con calma. '.repeat(20)}</p></article>
<section id="comments"><h2>30 commenti</h2><ol class="comment-list" id="l"></ol></section>
<script>
const l = document.getElementById('l'); let n = 0;
function metti(q) { for (let i = 0; i < q; i++) { n++; const li = document.createElement('li'); li.className = 'comment';
  li.innerHTML = '<div class="comment-content" style="height:120px"><p>commento ' + n + ' sul lievito</p></div>'; l.append(li); } }
metti(10);
const b = document.createElement('button'); b.textContent = 'Carica altri commenti';
b.onclick = () => setTimeout(() => { metti(5); if (n >= 30) b.remove(); }, 700);
document.getElementById('comments').append(b);
</script></body></html>`;

test('r2 una domanda fatta mentre Filo raccoglie i commenti: ognuna tiene la sua parte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(PAGINA);
  const page = await openTab(url);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__turni = [];
    const risposta = ({ attempts, messages }) => {
      const testi = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')));
      const ultimo = testi[testi.length - 1];
      globalThis.__turni.push(testi.slice(1));
      const out = ultimo.includes('Commenti raccolti') ? { text: 'Risposta sui commenti.', status: 'done' }
        : ultimo.includes('che lievito usa') ? { text: 'Usa il lievito madre.', status: 'done' }
          : ultimo.includes('terza domanda') ? { text: 'Terza risposta.', status: 'done' }
            : { action: 'commenti', domanda: 'cosa dicono?' };
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop', text: JSON.stringify(out) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => risposta(o);
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => risposta(o);
  });
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.tabs.find((x) => x.url === u) || {}).id;
  }, url);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, page);
  const casella = '.sn-sidebar-input textarea';
  await aiuto.waitForSelector(casella, { timeout: 10_000 });
  await aiuto.fill(casella, 'cosa dicono i commenti?');
  await aiuto.press(casella, 'Enter');
  const conv = aiuto.locator('.sn-sidebar');
  await expect(conv).toContainText('Raccolgo i commenti', { timeout: 20_000 });
  await aiuto.fill(casella, 'intanto dimmi che lievito usa');
  await aiuto.press(casella, 'Enter');
  await expect(conv).toContainText('Usa il lievito madre.', { timeout: 20_000 });
  await expect(conv, 'la raccolta è ancora in corso').not.toContainText('letti 30 commenti');
  await expect(conv).toContainText('Risposta sui commenti.', { timeout: 60_000 });

  const testo = await conv.evaluate((e) => e.textContent);
  const dove = (s) => { const i = testo.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
  const seconda = dove('intanto dimmi che lievito usa');
  expect.soft(dove('Risposta sui commenti.'), 'la risposta sta sotto la sua domanda').toBeLessThan(seconda);
  expect.soft(dove('letti 30 commenti'), 'la riga della raccolta sta sotto la domanda che l\'ha chiesta').toBeLessThan(seconda);

  await aiuto.fill(casella, 'terza domanda');
  await aiuto.press(casella, 'Enter');
  await expect(conv).toContainText('Terza risposta.', { timeout: 20_000 });
  const storia = (await app.evaluate(() => globalThis.__turni)).at(-1);
  const chiesta = storia.findIndex((t) => t.includes('ho chiesto di raccogliere tutti i commenti'));
  const due = storia.findIndex((t) => t.includes('che lievito usa'));
  console.log(JSON.stringify(storia.map((t) => t.slice(0, 160)), null, 1));
  expect(chiesta).toBeGreaterThan(-1);
  expect(chiesta, 'nella storia che legge il modello la raccolta appartiene alla prima domanda').toBeLessThan(due);
});
