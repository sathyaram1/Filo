// La chat della home con un modello finto che risponde coi giri dati (tool call, testo, ritardo), senza rete.
// Nessuna chiamata vera al fornitore: `ripristina` rimette quello vero.
import { expect } from '@playwright/test';
import { paginaDellaScheda } from './schede.mjs';

// Le schede che possono dare la home, nell'ordine in cui valgono: quella chiesta; la attiva, se è una home, da sola
// (anche ancora in caricamento: una home vecchia non deve passare per lei); se no la home usata più di recente.
const schedeCandidate = (app, scheda) => app.evaluate(({ BrowserWindow }, scheda) => {
  if (scheda != null) return [scheda];
  const tutte = BrowserWindow.getAllWindows().filter((w) => w._filoTabs && !w.isDestroyed());
  const w = tutte.find((x) => x.isFocused()) || tutte.find((x) => !x._filoIncognito) || tutte[0];
  if (!w) return [];
  const tm = w._filoTabs;
  const suHome = (u) => String(u || '').startsWith('filo://newtab');
  const home = (t) => { try { return suHome(t.url) || suHome(t.view.webContents.getURL()); } catch (_) { return suHome(t.url); } };
  const attiva = tm.tabs.find((t) => t.id === tm.activeId);
  if (attiva && home(attiva)) return [attiva.id];
  return tm.tabs.filter(home).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0)).map((t) => t.id);
}, scheda);

/** La home della scheda attiva, o della scheda `scheda`: per indirizzo si prendeva la prima, quella dell'avvio (#877.2). */
export async function home(app, { scheda } = {}) {
  let win = null;
  await expect.poll(async () => {
    for (const id of await schedeCandidate(app, scheda)) {
      win = await paginaDellaScheda(app, id, (p) => p.url().startsWith('filo://newtab'));
      if (win) return true;
    }
    return false;
  }, { message: `newtab non trovata${scheda != null ? ` nella scheda ${scheda}` : ''}`, timeout: 10_000, intervals: [100] }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8000 });
  return win;
}

/** `famiglie`: messaggio dell'utente → le uscite che chiede (#3269), come le direbbe il modello che legge solo quello; un
 *  messaggio che non c'è non ne chiede nessuna. Senza, quel modello non c'è e dopo una lettura ogni azione chiede l'OK. */
export async function modelloFinto(app, giri, { famiglie = null } = {}) {
  await app.evaluate(async (_electron, conFamiglie) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', ...(conFamiglie ? { [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' } : {}) },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  }, !!famiglie);
  await app.evaluate(async (_electron, { g, famiglie }) => {
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    const origIntera = globalThis.SN_PROVIDERS.completeWithFallback;
    // Si rimette solo ciò che si è finto: uno spec può aver montato dopo la sua finta su completeWithFallback.
    globalThis.__chatFinta_restore = () => {
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig;
      if (famiglie) globalThis.SN_PROVIDERS.completeWithFallback = origIntera;
    };
    if (famiglie) {
      globalThis.SN_PROVIDERS.completeWithFallback = async (o) => {
        const { prompt } = globalThis.SN_DOMANDE_TURNO;
        const [sistema, parole] = o.messages.map((m) => m.content);
        if (sistema !== prompt('x')[0].content) return origIntera(o);
        const detto = Object.keys(famiglie).find((m) => prompt(m)[1].content === parole);
        return { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, text: JSON.stringify({ chiede: famiglie[detto] || [] }) };
      };
    }
    globalThis.__chatFinta_calls = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(messages)));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      // Il secondo giro di un modello vero arriva dopo qualche secondo: qui lo si dice col ritardo.
      if (giro.ritardoMs) await new Promise((r) => setTimeout(r, giro.ritardoMs));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      // `parolaMs`: il testo arriva una parola alla volta, come da un modello vero.
      for (const pezzo of giro.parolaMs ? giro.text.match(/\S+\s*/g) : [giro.text].filter(Boolean)) {
        try { onDelta && onDelta(pezzo); } catch (_) {}
        if (giro.parolaMs) await new Promise((r) => setTimeout(r, giro.parolaMs));
      }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [],
        finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, { g: giri, famiglie });
}

export const chiamateAlModello = (app) => app.evaluate(() => globalThis.__chatFinta_calls || []);
export const ripristina = (app) => app.evaluate(() => { try { globalThis.__chatFinta_restore?.(); } catch (_) {} });

// Gli id di una richiesta al modello: quelli delle sue chiamate, quelli a cui rispondono gli esiti, e gli esiti che non
// rispondono a una chiamata del messaggio del modello prima di loro, che molti fornitori rifiutano (#2796.4).
export function idDellaRichiesta(messaggi) {
  const chiesti = [];
  const risposti = [];
  const senzaChiamata = [];
  let delGiro = [];
  for (const m of messaggi || []) {
    if (m && m.role === 'assistant') {
      delGiro = (m.tool_calls || []).map((c) => c.id);
      chiesti.push(...delGiro);
    } else if (m && m.role === 'tool') {
      risposti.push(m.tool_call_id);
      if (!delGiro.includes(m.tool_call_id)) senzaChiamata.push(m.tool_call_id);
    }
  }
  return { chiesti, risposti, senzaChiamata };
}

export async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

// La riga di un'azione nel blocco della chat, srotolato come farebbe l'utente. Il blocco è quello che ha la riga, non
// l'ultimo: dopo un OK la ripresa del turno apre un blocco suo, che compare e se ne va mentre si cerca (#2849).
export async function rigaDellaChat(page, testo) {
  await expect(page.locator('#bubbles .dash-activity:not([data-phase="done"])')).toHaveCount(0, { timeout: 20_000 });
  const conRiga = { has: page.locator('.dash-activity-row', { hasText: testo }) };
  const blocco = page.locator('#bubbles .dash-activity').filter(conRiga).last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 10_000 });
  if (await blocco.getAttribute('data-filo') === 'gomitolo') await blocco.locator('.dash-activity-head').click();
  const riga = blocco.locator('.dash-activity-row', { hasText: testo }).first();
  if (!(await riga.isVisible())) await blocco.locator('.dash-activity-seg').filter(conRiga).last().locator('.dash-activity-seg-head').click();
  await expect(riga).toBeVisible();
  return riga;
}
