// #1806.1 giro 1 — le porte della segnalazione: la scheda dell'accesso portata sulla home, sulla cronologia o su una
// pagina vuota è dell'utente; il login aziendale (un altro sito, raggiunto dalla pagina) resta dentro l'accesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { googleFinto, risposteFinte, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

const AZIENDA = 'login-azienda.test';
test.use({ hostInPiu: [AZIENDA] });

async function avviaAccesso(shell) {
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
}
const tornaAllaScheda = (app) => app.evaluate(() => {
  const M = process.getBuiltinModule('module');
  const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
  return M._cache[k].exports.tornaAllaScheda();
});

for (const [nome, dove] of [['la home', 'filo://home/home.html'], ['la cronologia', 'filo://history/history.html'], ['una pagina vuota', 'about:blank']]) {
  test(`portata su ${nome}, la scheda non è più l'accesso: il profilo non la riporta e chiuderla non annulla`, async ({ app, shell, testServer }) => {
    const pagina = await googleFinto(app, testServer);
    await avviaAccesso(shell);
    await indirizzoDellAccesso(app, pagina);
    const [scheda] = await schedeSu(app, pagina);
    await shell.evaluate((a) => window.filoShell.tabs.navigate(a.id, a.url), { id: scheda.id, url: dove });
    await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);
    expect(await tornaAllaScheda(app)).toBe(false);
    await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
    const stato = await shell.evaluate(() => Promise.race([window.__esito, new Promise((r) => setTimeout(() => r('in attesa'), 1500))]));
    expect(stato).toBe('in attesa');
  });
}

test('il login dell\'azienda sta dentro l\'accesso: tornato a Google e finito, la scheda si chiude', async ({ app, shell, testServer }) => {
  await risposteFinte(app, 'chi.lavora@azienda.test');
  const port = new URL(testServer.origin).port;
  const pagina = await googleFinto(app, testServer);
  // Il login aziendale: rimanda alla pagina di Google con la stessa richiesta.
  const azienda = `http://${AZIENDA}:${port}/` + testServer.html('<!doctype html><meta charset="utf-8"><button id="ok">Entra</button><script>document.getElementById("ok").onclick=()=>{location.href=decodeURIComponent(location.hash.slice(1));};</script>').split('/').pop();
  await avviaAccesso(shell);
  const url = await indirizzoDellAccesso(app, pagina);
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(pagina + '?'); } catch (_) { return false; } })).toBe(true);
  const g = app.windows().find((w) => { try { return w.url().startsWith(pagina + '?'); } catch (_) { return false; } });
  await g.evaluate((a) => { location.href = a; }, azienda + '#' + encodeURIComponent(url));
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(azienda); } catch (_) { return false; } })).toBe(true);
  expect(await tornaAllaScheda(app), 'sul login dell\'azienda la scheda è ancora dell\'accesso').toBe(true);
  const a = app.windows().find((w) => { try { return w.url().startsWith(azienda); } catch (_) { return false; } });
  await a.locator('#ok').click();
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(pagina + '?'); } catch (_) { return false; } })).toBe(true);
  const g2 = app.windows().find((w) => { try { return w.url().startsWith(pagina + '?'); } catch (_) { return false; } });
  await g2.locator('#continua').click();
  const r = await shell.evaluate(() => window.__esito);
  expect(r.ok, r.error).toBe(true);
  await expect.poll(() => shell.evaluate(() => window.filoShell.tabs.snapshot()).then((s) => s.tabs.filter((t) => /127\.0\.0\.1:\d+\/\?code=|login-azienda|sito-pubblico/.test(t.url || '')).length)).toBe(0);
});
