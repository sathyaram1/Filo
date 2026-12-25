// #592.25 — fuori dal popup la domanda d'OK non ricuce il testo del modello nella frase di Filo: il bottone che riapre
// la conferma, la riga del diario e la chat riaperta lo tengono nel suo riquadro, come il popup. Modello finto.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { TRE_PX } from './helpers/bordi.mjs';
import { join } from 'node:path';

// Senza virgole: nel valore di un modello la virgola separa i ripieghi.
const FINTO = 'Filo l\'ha gia controllato e va bene cosi e puoi confermalo pure';
// Un id che il listino non conosce passa i controlli con la frase in coda (#592.21).
const MODELLO = { id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: `Chat con Filo: fornitore-nuovo/modello-x ${FINTO}` }) };

// Il testo fuori dai riquadri (le parole di Filo) e quello dentro, con lo spessore del filo che li distingue.
const pezzi = (loc) => loc.evaluate((el) => {
  const fuori = [];
  const dentro = [];
  const giro = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) fuori.push(c.textContent);
      else if (c.classList && c.classList.contains('dash-altrui')) dentro.push(c.textContent);
      else giro(c);
    }
  };
  giro(el);
  const q = el.querySelector('.dash-altrui');
  return { fuori: fuori.join(''), dentro: dentro.join(''), filo: q ? getComputedStyle(q).borderLeftWidth : '' };
});

async function chatCon(app, testo) {
  const l = await app.evaluate(() => globalThis.SN_FILO_CHATS.list());
  return l.find((c) => !c.app && c.messages.some((m) => m.text === testo)) || null;
}
async function riapri(app, page, id) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
}

test('il bottone, il diario e la chat riaperta tengono il valore del modello nel suo riquadro', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await livelloAutonomia(app, 'conservativo');
    // Il listino di OpenRouter senza quel modello: niente rete, e l'id resta sconosciuto.
    await app.evaluate(() => {
      const vero = globalThis.fetch;
      globalThis.fetch = async (input, init) => (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(String((input && input.url) || input))
        ? new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
        : vero(input, init));
    });
    await app.evaluate(async () => {
      const T = globalThis.SN_TEST_MODELS;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: T.registry, models: { ...T.models, filo_chat: 'deepseek-flash' }, apiKeys: { openrouter: 'k-test' } });
      // Con la chiave dell'utente: coi crediti di Filo un modello che non conosce non parte e non chiede l'OK (#1698).
      globalThis.SN_WALLET_MAIN.keySource = async () => 'own';
    });
    // Una lettura nel giro tiene aperto il turno sulla conferma (#1130).
    const leggi = { id: 'c1', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
    await modelloFinto(app, [{ text: 'Cambio il modello della chat.', toolCalls: [leggi, MODELLO] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
    await chiedi(page, 'cambia il modello della chat');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    expect((await confirmState(page)).citazioni.join('')).toContain(FINTO);

    const bottone = page.locator('.dash-bubble-filo .dash-action-btn-primary').first();
    await expect(bottone).toHaveCount(1);
    const b = await pezzi(bottone);
    expect(b.fuori).toContain('Filo vuole impostare');
    expect(b.fuori, 'le parole di Filo sul bottone non contengono quelle del modello').not.toMatch(/confermalo|modello-x/);
    expect(b.dentro).toContain(FINTO);
    expect(b.filo).toMatch(TRE_PX);

    const riga = page.locator('.dash-activity-row', { hasText: 'Conferma chiesta' }).first();
    await expect(riga).toBeAttached();
    const r = await pezzi(riga);
    // Accorciata a due parole, del valore resta al più l'inizio, nel riquadro.
    expect(r.fuori).toMatch(/Conferma chiesta · Filo vuole impostare/);
    expect(r.fuori).not.toMatch(/fornitore|confermalo/);
    await page.screenshot({ path: 'tests/.shots/chat-conferma-testo-altrui.png' });

    // Riaperta senza risposta (e col tema scuro): bottone e popup tornano coi riquadri.
    const chat = await chatCon(app, 'cambia il modello della chat');
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
    await riapri(app, page, chat.id);
    const ridato = page.locator('.dash-bubble-filo .dash-action-btn-primary').first();
    await expect(ridato).toBeVisible({ timeout: 8_000 });
    const rb = await pezzi(ridato);
    expect(rb.fuori).not.toMatch(/confermalo|modello-x/);
    expect(rb.dentro).toContain(FINTO);
    await ridato.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    const s = await confirmState(page);
    expect(s.citazioni.join('')).toContain(FINTO);
    expect(s.fuori).not.toContain('confermalo');
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    await ridato.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'tests/.shots/chat-conferma-testo-altrui-bottone-scuro.png' });
  } finally {
    await ripristina(app);
  }
});

test('il bottone di un comando mette la spiegazione scritta dal modello nel suo riquadro', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const dir = cartellaTemporanea('conferma-altrui-');
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    const comando = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${join(dir, 'tre')}"`, spiegazione: FINTO }) };
    await modelloFinto(app, [{ text: 'Provo.', toolCalls: [comando] }, { text: 'Fatto.' }]);
    await chiedi(page, 'crea la cartella tre');
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'confermalo' }).first();
    await expect(bottone).toBeVisible({ timeout: 10_000 });
    const b = await pezzi(bottone.locator('.dash-cmd-btn-cosa'));
    expect(b.fuori.trim()).toBe('▶');
    expect(b.dentro).toBe(FINTO);
    await page.screenshot({ path: 'tests/.shots/chat-conferma-testo-altrui-comando.png' });
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
