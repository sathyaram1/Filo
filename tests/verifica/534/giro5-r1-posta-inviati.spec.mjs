import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaGmail } from '../../helpers/fintoGmail.mjs';

const esegui = (app, a) => app.evaluate(async (_e, x) => {
  const t0 = Date.now();
  const r = await globalThis.SN_EXECUTE_FILO_ACTION(x, {});
  return { ...r, ms: Date.now() - t0 };
}, a);

// `gesto`: cosa ha fatto l'utente nella scheda da quando si è caricata. page.evaluate di Playwright vale un gesto
// dell'utente, quindi prima dell'azione la pagina non si interroga.
for (const [caso, gesto] of Object.entries({
  'senza che l\'utente ci abbia ancora cliccato': async () => {},
  'dopo un clic dell\'utente': async (g) => { await g.mouse.click(400, 500); },
})) {
  test(`r1 la prima lettura degli Inviati rimette Gmail dov'era: «rispondi a Marco» va sulla sua mail, ${caso}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
    await home(app);
    const g = await openTab(testServer.html(paginaGmail()));
    await gesto(g);
    await new Promise((r) => { setTimeout(r, 1500); });
    const l = await esegui(app, { type: 'POSTA_LEGGI', parole: 'Marco' });
    console.log(`§§ ${caso}: ${l.ms} ms · ${l.output.scheda && l.output.scheda.url} · ${JSON.stringify((l.output.messaggi || []).map((m) => m.testo))}`);
    expect(l.output.messaggi.map((m) => m.testo).join('\n')).toContain('14 ottobre');
    const b = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
    expect(b.output.scheda.titolo).toContain('Esame di fisica');
  });
}
