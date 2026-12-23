// Esplorazione, si cancella.
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

for (const tema of ['light', 'dark']) {
  test(`giro delle pagine ${tema}`, async ({ app, openTab }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    const pagine = ['preferences/preferences.html', 'options/options.html', 'credits/credits.html', 'security/security.html', 'transparency/transparency.html',
      'history/history.html', 'newtab/', 'feedback/feedback.html', 'quaderno/quaderno.html', 'novita/novita.html', 'decks/decks.html', 'chatpura/chatpura.html', 'archive/archive.html'];
    for (const u of pagine) {
      let p;
      const errori = [];
      try {
        p = await openTab(`filo://${u}`);
        p.on('pageerror', (e) => errori.push(String(e)));
        await p.waitForTimeout(1500);
        const t = await p.evaluate(() => {
          const out = [];
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
          for (let n = w.currentNode; n; n = w.nextNode()) {
            if (n.nodeType === 3) {
              if (/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
              if (/credit[oi]|saldo/i.test(n.data)) out.push(n.data.trim().slice(0, 200));
            } else for (const a of ['title', 'aria-label', 'placeholder', 'data-tip', 'data-info']) {
              const v = n.getAttribute && n.getAttribute(a);
              if (v && /credit[oi]|saldo/i.test(v)) out.push(`${a}: ${v.slice(0, 200)}`);
            }
          }
          return out;
        });
        console.log(tema, u, JSON.stringify(t), errori.length ? `ERRORI ${JSON.stringify(errori)}` : '');
        await p.screenshot({ path: `${SHOTS}/3239-${tema}-${u.split('/')[0]}.png` });
        if (u.startsWith('preferences')) {
          const h = p.locator('h2,h3', { hasText: /Uso di Filo|Crediti/ }).first();
          if (await h.count()) { await h.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/3239-${tema}-pref-uso.png` }); }
        }
      } catch (e) { console.log(tema, u, 'NON APERTA', String(e).slice(0, 150)); }
    }
    // Chiedere a parole: chiavi e azioni ritirate.
    const parole = await app.evaluate(() => {
      const P = globalThis.SN_PREF || {};
      const cap = JSON.stringify(globalThis.SN_CAPABILITIES || globalThis.SN_CAPS || {}).match(/.{0,60}crediti.{0,60}/gi);
      const str = globalThis.SN_ACTION_TOOLS ? JSON.stringify(globalThis.SN_ACTION_TOOLS).match(/.{0,60}credit.{0,60}/gi) : 'no tools';
      return { cap, str, pref: Object.keys(P).filter((k) => /credit/i.test(k)) };
    });
    console.log(JSON.stringify(parole));
    expect(true).toBe(true);
  });
}
