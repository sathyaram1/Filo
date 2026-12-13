// #1724 (#1447.2, #1447.4, #1447.5) — la correzione automatica negli editor di testo ricco veri, che tengono un loro
// modello del testo: Slate (Discord), Draft.js (X), CKEditor 5 e Quill (Slack) correggono nel modello, col lampo, e
// l'annulla la riporta; Invio e Maiusc+Invio chiudono l'ultima parola come lo spazio, nel campo semplice e in ProseMirror.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'editori');
const pagina = (nome, avvio, { contenitore = 'div id="m"', dopo = '' } = {}) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><${contenitore}></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));${dopo}</script></body>`;

// `errori`: pezzo → [correzione, motivo] che il controllo rapido finto conferma. `aiuto`: la risposta del modello della
// chat a «Valuta». `correttore`: altre impostazioni del correttore.
async function apri(app, openTab, testServer, html, { errori = null, aiuto = null, correttore = {} } = {}) {
  await app.evaluate(async (_e, { errori, aiuto, correttore }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      ...(errori || aiuto ? {
        useDefaultModels: false,
        apiKeys: { openrouter: 'k-test' },
        models: {
          [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash',
          [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek',
        },
        modelRegistry: globalThis.SN_TEST_MODELS.registry,
      } : {}),
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: !!errori, automatica: true, ...correttore },
    });
    if (!errori && !aiuto) return;
    const finto = async ({ messages, attempts }) => {
      const fine = (text) => ({ text, model: attempts?.[0]?.model || 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      const tutto = JSON.stringify(messages);
      if (tutto.includes('Sei il controllo rapido')) {
        const ultimo = String(messages[messages.length - 1].content);
        const righe = Object.entries(errori || {}).filter(([p]) => ultimo.includes(p)).map(([p, [c, m]]) => `[${p}][${c}][${m}][errore]`);
        return fine(righe.join('\n') || 'NIENTE');
      }
      if (tutto.includes('proponi SUGGERIMENTI')) return fine('[][][][nessuno]');
      return fine(aiuto || '');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { errori, aiuto, correttore });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

const FRASE = 'Ciao marco come va, non so perchè ';
const CORRETTA = 'Ciao Marco come va, non so perché ';
const sp = (t) => String(t).replace(/ /g, ' ');

// Ogni editor: come si monta, dove si clicca, come si legge il testo del suo modello.
const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'Draft.js', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: () => window.drText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
  { nome: 'Quill', file: 'quill', avvio: 'avviaQL', campo: '#m .ql-editor', modello: () => window.qlText() },
];

for (const c of CASI) {
  test(`in ${c.nome} «${FRASE}» diventa «${CORRETTA}» nel modello dell'editor, col lampo, e l'annulla la riporta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const campo = page.locator(c.campo);
    await expect(campo).toBeVisible();
    const modello = async () => sp(await page.evaluate(c.modello));
    await campo.click();
    await batti(page, FRASE);
    await expect.poll(modello).toBe(CORRETTA);
    await expect.poll(async () => sp(await campo.innerText()).trim()).toBe(CORRETTA.trim());
    await expect(segniDi(page, '.sn-spell-lampo').first()).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perchè ok');
  });

  test(`in ${c.nome} Invio chiude l'ultima parola della riga e il cursore va sulla riga nuova`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Ho visto marco.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ho visto Marco.\nok');
  });
}

for (const c of CASI.filter((x) => x.file === 'slate' || x.file === 'ckeditor')) {
  test(`in ${c.nome} l'annulla della barra dei menu del Mac riporta indietro la correzione come Ctrl+Z`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'ok perchè ');
    await expect.poll(modello).toBe('ok perché ');
    const host = new URL(page.url()).host;
    await app.evaluate(({ webContents }, h) => {
      for (const wc of webContents.getAllWebContents()) {
        try { if (new URL(wc.getURL()).host === h) wc.undo(); } catch (_) {}
      }
    }, host);
    await expect.poll(modello).toBe('ok perchè ');
    await page.keyboard.type('va');
    await expect.poll(modello).toBe('ok perchè va');
  });
}

// Slate scrive da sé, senza `input`, le lettere accentate e la punteggiatura: anche lì il tasto chiude la parola.
test('in Slate la punteggiatura che l\'editor scrive da sé chiude la parola', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('slate', 'avviaSL'));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Ma perchè? Lo sa marco, credo');
  await expect.poll(() => page.evaluate(() => window.slText())).toBe('Ma perché? Lo sa Marco, credo');
});

// Una chat come Discord: Invio manda il testo del modello e svuota la casella.
test('nella chat Slate che invia con Invio il messaggio parte con l\'ultima parola già corretta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('slate', 'avviaSL', { dopo: '' }).replace("avviaSL(document.getElementById('m'));", "avviaSL(document.getElementById('m'), { invio: true });"));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Ciao marco');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.slInviati)).toEqual(['Ciao Marco']);
  await expect.poll(() => page.evaluate(() => window.slText())).toBe('');
});

// Andare a capo chiude la parola come nella casella semplice (#1447.4): un punto, una firma, Maiusc+Invio.
const A_CAPO = [
  {
    nome: 'nel campo modificabile semplice',
    html: '<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it"><div id="ce" contenteditable="true" style="width:700px;min-height:120px;border:1px solid #999"></div></body>',
    campo: '#ce',
    righe: () => document.getElementById('ce').innerText.replace(/\n+$/, ''),
  },
  {
    nome: 'in ProseMirror',
    // Maiusc+Invio come nei siti (Confluence, Substack): un a capo nello stesso paragrafo.
    html: pagina('prosemirror', 'avviaPM', {
      dopo: `pmView.dom.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.shiftKey) return;
        e.preventDefault();
        e.stopPropagation();
        const s = pmView.state;
        pmView.dispatch(s.tr.replaceSelectionWith(s.schema.nodes.hard_break.create()).scrollIntoView());
      }, true);`,
    }),
    campo: '#m .ProseMirror',
    righe: () => {
      const out = [];
      window.pmView.state.doc.forEach((p) => {
        let s = '';
        p.forEach((n) => { s += n.isText ? n.text : (n.type.name === 'hard_break' ? '\n' : ''); });
        out.push(s);
      });
      return out.join('\n');
    },
  },
];
for (const c of A_CAPO) {
  test(`${c.nome} Invio e Maiusc+Invio correggono l'ultima parola della riga, e si scrive sulla riga nuova`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, c.html);
    const righe = async () => sp(await page.evaluate(c.righe));
    const campo = page.locator(c.campo);
    const svuota = async () => {
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await expect.poll(righe).toBe('');
    };
    await campo.click();
    await batti(page, 'Ho visto marco.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ok');
    await expect.poll(righe).toBe('Ho visto Marco.\nok');

    await svuota();
    await batti(page, 'Saluti,');
    await page.keyboard.press('Enter');
    await batti(page, 'marco');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ok');
    await expect.poll(righe).toBe('Saluti,\nMarco\nok');

    // Il punto in fondo alla riga prima non attacca le due parole in un indirizzo («Grazie.marco»).
    await svuota();
    await batti(page, 'Grazie.');
    await page.keyboard.press('Enter');
    await batti(page, 'marco ');
    await expect.poll(righe).toBe('Grazie.\nMarco ');

    await svuota();
    await batti(page, 'Non so perchè');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('ok');
    await expect.poll(righe).toBe('Non so perché\nok');
  });
}

const magazzino = (app, chiave) => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k] ?? null, chiave);
const MODELLO = CASI.filter((x) => x.file !== 'quill');

// La proposta scelta dal tasto destro passa per la stessa via di scrittura: si scrive nel modello e si impara.
for (const c of MODELLO) {
  test(`in ${c.nome} la proposta scelta dal tasto destro si scrive nel modello e si impara`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio), {
      errori: { propio: ['proprio', 'Refuso: «proprio».'] }, correttore: { accettiPerImparare: 1 },
    });
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'è propio bello ');
    await expect.poll(modello).toBe('è propio bello ');
    const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'propio' });
    await expect(segno).toHaveCount(1, { timeout: 10_000 });
    await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
    const b = await riquadroDelSegno(segno);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    const prima = menuDi(page).primaCorrezione;
    await expect(prima).toHaveText(/proprio/, { timeout: 5000 });
    await prima.locator('.sn-menu-correction-main').click();
    await expect.poll(modello).toBe('è proprio bello ');
    await expect.poll(() => magazzino(app, 'sn_autocorrect')).toEqual({ propio: 'proprio' });
  });
}

// La correzione dell'Aiuto («Valuta») in un editor che ridisegna dal modello: l'esito si legge dopo il ridisegno, così
// l'Aiuto non dice che il campo ha rifiutato una correzione che c'è, e il secondo clic la toglie.
const PARERE = JSON.stringify({
  text: 'C\'è un refuso.',
  correzioni: [{ prima: 'i mei amici', dopo: 'i miei amici', perche: 'refuso' }],
  status: 'done',
});
for (const c of MODELLO.filter((x) => x.file !== 'draft')) {
  test(`in ${c.nome} la correzione di «Valuta» si scrive nel modello, l'Aiuto lo sa e il secondo clic la toglie`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio), { aiuto: PARERE, correttore: { automatica: false } });
    const modello = async () => sp(await page.evaluate(c.modello));
    const campo = page.locator(c.campo);
    await campo.click();
    await page.keyboard.type('Sono uscito con i mei amici.');
    await expect.poll(modello).toBe('Sono uscito con i mei amici.');
    await campo.click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
    await menu.scegli('Valuta');
    const A = await paginaDellAiuto(app, page);
    const correzione = A.locator('.sn-sidebar-correzione');
    await expect(correzione).toHaveCount(1, { timeout: 20_000 });
    await correzione.click();
    await expect.poll(modello).toBe('Sono uscito con i miei amici.');
    await expect(correzione).toHaveClass(/sn-sidebar-correzione-fatta/);
    await expect(A.locator('.sn-sidebar')).not.toContainText('non si è lasciato scrivere');
    await correzione.click();
    await expect.poll(modello).toBe('Sono uscito con i mei amici.');
    await expect(correzione).not.toHaveClass(/sn-sidebar-correzione-fatta/);
  });
}
