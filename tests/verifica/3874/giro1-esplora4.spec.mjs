// Esplorazione della verifica di #3874, giro 1, quarta parte: due risposte a metà negli editor, e un «mi piace» arrivato.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, elenco, quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
const torna = (p, sel, t) => expect.poll(() => testo(p, sel), { timeout: 9000 }).toBe(t);
const CORTI = [['anna', 'Anna', 'Auguri!'], ['bruno', 'Bruno', 'Auguri!'], ['carla', 'Carla', 'Auguri!']];
const LUNGHI = [['anna', 'Anna', 'Ci vediamo alle otto davanti al cinema, chi viene con me?'], ['bruno', 'Bruno', 'Purtroppo lavoro fino a tardi, sarà per la prossima volta'], ['carla', 'Carla', 'Io porto il dolce, qualcuno è allergico alle noci oppure al latte?']];
const DISC = (campo, M) => `<!doctype html><html><head><meta charset="utf-8"><title>Discussione</title></head><body style="padding:24px;font-family:sans-serif"><h1>Buon compleanno a Luca</h1><div id="el"></div><script>
document.getElementById('el').innerHTML = ${JSON.stringify(M)}.map(([id, n, t]) => '<div id="' + id + '" class="msg"><b>' + n + '</b><p>' + t + '</p>' + (localStorage.piace && id === 'carla' ? '<p>Piace a Gianni</p>' : '') + '<a href="#" class="rispondi">Rispondi</a><div class="qui"></div></div>').join('');
for (const m of document.querySelectorAll('.msg')) m.querySelector('.rispondi').onclick = (e) => { e.preventDefault(); const q = m.querySelector('.qui'); if (!q.firstChild) q.innerHTML = ${JSON.stringify(CAMPO[campo])}; q.firstChild.focus(); };
</script></body></html>`;

for (const [lung, M] of [['corti', CORTI], ['lunghi', LUNGHI]]) for (const ferma of [300, 5000]) {
  test(`editor, messaggi ${lung}: due risposte a metà, riaperte a ${ferma} ms l'una dall'altra`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, DISC('editor', M));
    for (const c of ['carla', 'anna']) {
      await page.locator(`#${c} .rispondi`).click();
      await page.keyboard.type(`per ${c}`);
      await page.waitForTimeout(1500);
    }
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);
    expect((await elenco(app)).sort()).toEqual(['per anna', 'per carla']);
    await ricarica(page);
    for (const c of ['anna', 'carla']) { await page.locator(`#${c} .rispondi`).click(); await page.waitForTimeout(ferma); }
    await torna(page, '#carla .scrivi', 'per carla');
    await torna(page, '#anna .scrivi', 'per anna');
  });
}
for (const [lung, M] of [['corti', CORTI], ['lunghi', LUNGHI]]) for (const campo of ['casella', 'editor']) {
  test(`mi piace (${campo}), messaggi ${lung}: il messaggio di Carla ha preso un «Piace a Gianni»`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, DISC(campo, M));
    await page.locator('#carla .rispondi').click();
    await page.keyboard.type('per carla');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await page.evaluate(() => { localStorage.piace = '1'; });
    await ricarica(page);
    await page.locator('#carla .rispondi').click();
    await torna(page, '#carla .scrivi', 'per carla');
  });
}
