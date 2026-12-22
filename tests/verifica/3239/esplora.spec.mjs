// Esplorazione, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINE = ['archive/archive.html', 'board/board.html', 'credits/credits.html', 'decks/decks.html', 'downloads/downloads.html', 'editor/editor.html',
  'history/history.html', 'home/home.html', 'novita/novita.html', 'options/options.html', 'options/altro.html', 'preferences/preferences.html',
  'quaderno/quaderno.html', 'security/security.html', 'spellcheck/spellcheck.html', 'transparency/transparency.html', 'manage/manage.html', 'scacchissimi/scacchissimi.html'];

test('pagine', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  for (const x of PAGINE) {
    let p;
    try { p = await Promise.race([openTab(`filo://${x}`), new Promise((_, no) => setTimeout(() => no(new Error('tempo')), 12000))]); } catch (e) { console.log('NON APERTA', x, e.message.slice(0, 80)); continue; }
    await p.waitForTimeout(900);
    const r = await p.evaluate(() => {
      const out = [];
      const RE = /credit[oi]|\bsaldo\b|ricarica(?!re la pagina)|mezzanotte/i;
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const t = w.currentNode; if (/SCRIPT|STYLE/.test(t.parentElement?.tagName)) continue; const s = t.textContent.trim(); if (RE.test(s)) out.push(`${t.parentElement.offsetParent ? 'V' : 'nascosto'} ${s.slice(0, 160)}`); }
      for (const el of document.querySelectorAll('[title],[aria-label],[placeholder],[data-hint]')) for (const a of ['title', 'aria-label', 'placeholder', 'data-hint']) { const s = el.getAttribute(a); if (s && RE.test(s)) out.push(`@${a} ${s.slice(0, 160)}`); }
      return out;
    }).catch((e) => ['ERR ' + e.message.slice(0, 80)]);
    console.log(x, JSON.stringify(r, null, 1));
    if (/preferences|options\/options|history/.test(x)) await p.screenshot({ path: `tests/.shots/3239-${x.replace(/\W/g, '-')}.png` }).catch(() => {});
  }
});

test('contesto in ogni stato', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const r = await app.evaluate(async () => {
    const L = globalThis.SN_LIMITE_SETTIMANALE;
    const M = globalThis.SN_LIMITE_MAIN;
    const I = globalThis.SN_INGRESSO_MAIN;
    const mercoledi = Date.UTC(2026, 11, 23, 12);
    const lunediNotte = Date.UTC(2026, 11, 20, 23, 30);
    const k = (resto) => ({ data: { limit: 11, limit_remaining: resto, limit_reset: 'weekly' } });
    const casi = {
      '20%': { chiave: k(8.8), ora: mercoledi },
      '92%': { chiave: k(0.88), ora: mercoledi },
      '100%': { chiave: k(0), ora: mercoledi },
      'freno': { chiave: k(8.8), ora: mercoledi, server: { frenoComune: { acceso: true, fino: Date.UTC(2027, 0, 3) } } },
      '92%+freno': { chiave: k(0.88), ora: mercoledi, server: { frenoComune: { acceso: true, fino: Date.UTC(2027, 0, 3) } } },
      'sconosciuto': { chiave: null, ora: mercoledi },
      '402 senza lettura': { chiave: null, limiteVisto: mercoledi - 1000, ora: mercoledi },
      'propria': { chiave: k(8.8), ora: mercoledi, chiavePropria: true },
      'domenica 23:30 UTC': { chiave: k(8.8), ora: lunediNotte },
      'sopra il limite': { chiave: k(-3), ora: mercoledi },
      'niente chiave': { ora: mercoledi, senzaPersonale: true },
      'solo propria': { ora: mercoledi, senzaPersonale: true, chiavePropria: true },
      'attesa': { ora: mercoledi, senzaPersonale: true, inAttesa: true, posto: { stato: 'attesa', posizione: 3 } },
      'attesa+propria': { ora: mercoledi, senzaPersonale: true, inAttesa: true, chiavePropria: true, posto: { stato: 'attesa', posizione: 3 } },
    };
    const v1 = M.perLePagine; const v2 = I.posto; const v3 = M.leggi;
    const out = {};
    for (const [n, c] of Object.entries(casi)) {
      M.leggi = async () => {};
      M.perLePagine = () => ({ ...L.calcola({ ...c, lettaIl: c.ora }), personale: !c.senzaPersonale });
      I.posto = () => c.posto || { stato: c.senzaPersonale ? 'prepara' : 'ok' };
      const a = await globalThis.SN_FILO_STATE.assemble({ sistema: false, settimanaFresca: true });
      const i = a.stateText.indexOf('USO DELLA SETTIMANA');
      out[n] = a.stateText.slice(i).split('\n\n')[0].split('TAB APERTE')[0];
    }
    M.perLePagine = v1; I.posto = v2; M.leggi = v3;
    return out;
  });
  for (const [k, v] of Object.entries(r)) console.log(`## ${k}\n${v}`);
});

test('home senza chiave', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => { const D = globalThis.__filoDefaults; const o = D.get; D.get = () => ({ ...o(), apiKeys: {} }); });
  const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
  await w.reload();
  await w.waitForTimeout(4000);
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    await w.reload(); await w.waitForTimeout(2500);
    await w.screenshot({ path: `tests/.shots/3239-home-${tema}.png` });
  }
  console.log((await w.evaluate(() => document.body.innerText)).slice(0, 1200));
  const r = await app.evaluate(() => {
    const C = globalThis.SN_CARTE_HOME || globalThis.SN_CARTE;
    if (!C) return 'niente modulo';
    const voci = C.sinistra({ crediti: true }, {});
    return ['uso di Filo', 'la carta dell\'uso di Filo', 'uso', 'la settimana', 'crediti', 'carta uso di filo', 'Uso di Filo dalla home', 'chiave'].map((n) => `${n} → ${JSON.stringify(C.trovaSinistra(n, voci))}`);
  });
  console.log(r);
});
