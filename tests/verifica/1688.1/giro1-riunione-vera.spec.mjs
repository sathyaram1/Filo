// Verifica #1688.1 giro 1: i passi della segnalazione con permessi veri (dispositivi finti), non con lo stato messo a mano.
// Nove schede in 1280 px, una riunione dietro con microfono e fotocamera che suona, un sito con le notifiche negate.
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

const RIUNIONE = `<title>Riunione del lunedì con tutta la squadra</title><p>riunione</p><script>
  window.__esiti = [];
  navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then((s) => {
    window.__flusso = s; window.__esiti.push('concesso');
    const c = new AudioContext(); const o = c.createOscillator(); o.connect(c.destination); o.start();
  }, (e) => window.__esiti.push('negato:' + e.name));
</script>`;
const CHAT = `<title>Chat di lavoro con i colleghi di sempre</title><button id="b" style="width:200px;height:80px">avvisami</button><script>
  window.__esiti = [];
  document.getElementById('b').addEventListener('click', () => Notification.requestPermission().then((r) => window.__esiti.push(r)));
</script>`;

const esiti = (page) => page.evaluate(() => window.__esiti);
const attiva = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const schede = (shell) => shell.locator('#tabs .tab');

// Cosa c'è sotto il centro di ogni segno e dove sta la X, con il puntatore già sulla scheda.
const leggi = (shell, id) => shell.evaluate((id) => {
  const el = document.querySelector(`#tabs .tab[data-id="${id}"]`);
  const q = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, y: (r.top + r.bottom) / 2 }; };
  const vede = (n) => getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
  const x = el.querySelector('.close');
  return {
    x: vede(x) ? { ...q(x), opaca: getComputedStyle(x).opacity } : null,
    nome: q(el.querySelector('.title')),
    segni: [...el.querySelectorAll('.tab-permessi .segno, .tab-alert')].filter(vede).map((n) => {
      const r = q(n);
      return { ...r, cls: n.className, sottoLaCroce: !!document.elementFromPoint((r.l + r.r) / 2, r.y)?.closest('.close') };
    }),
  };
}, id);

test('una riunione vera dietro: il clic su ogni segno non la chiude, la X sulla fine del nome sì', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(1280, 800));
  const barra = shell.locator('#permesso-bar');

  // La chat prima: il no alle notifiche vale per il sito, e il server di prova è uno solo.
  const chat = await openTab(testServer.html(CHAT));
  const idChat = await attiva(shell);
  await chat.click('#b');
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const no = barra.getByRole('button', { name: 'Non consentire', exact: true });
  await expect(no).toBeEnabled();
  await no.click();
  await expect.poll(() => esiti(chat), { timeout: 10_000 }).toEqual(['denied']);

  const riunione = await openTab(testServer.html(RIUNIONE));
  const idRiunione = await attiva(shell);
  for (let i = 0; i < 2 && !(await esiti(riunione)).length; i++) {
    const si = barra.getByRole('button', { name: 'Consenti', exact: true });
    await expect(si).toBeEnabled({ timeout: 10_000 });
    await si.click();
    await shell.waitForTimeout(800);
  }
  await expect.poll(() => esiti(riunione), { timeout: 10_000 }).toEqual(['concesso']);

  for (let i = 0; i < 6; i++) await openTab(testServer.html(`<title>Sito numero ${i} con un titolo abbastanza lungo</title><p>x</p>`));
  await expect(schede(shell)).toHaveCount(9, { timeout: 15_000 });
  await expect(shell.locator('#tabs .tab .spinner')).toHaveCount(0, { timeout: 15_000 });
  const idDavanti = await attiva(shell);

  const tab = (id) => shell.locator(`#tabs .tab[data-id="${id}"]`);
  await expect(tab(idRiunione).locator('.tab-permessi .segno')).toHaveCount(2);
  await expect(tab(idRiunione).locator('.audio-ind')).toHaveCount(1, { timeout: 15_000 });
  await expect(tab(idChat).locator('.tab-permessi .segno')).toHaveCount(1);

  for (const [id, quanti] of [[idRiunione, 3], [idChat, 1]]) {
    for (let k = 0; k < quanti; k++) {
      await shell.evaluate((i) => window.filoShell.tabs.activate(i), idDavanti);
      await expect(tab(idDavanti)).toHaveClass(/active/);
      const ico = await tab(id).locator('.favicon').boundingBox();
      await shell.mouse.move(ico.x + 5, ico.y + 8);
      await expect(tab(id).locator('.close')).toHaveCSS('opacity', '1');
      const s = await leggi(shell, id);
      const dove = JSON.stringify(s);
      expect(s.segni.length, dove).toBeGreaterThan(0);
      expect(s.segni.some((x) => x.sottoLaCroce), dove).toBe(false);
      if (!s.x) { await shell.waitForTimeout(1500); console.log('SENZA X', id, k, dove, '\nDOPO', JSON.stringify(await leggi(shell, id)), await tab(id).evaluate((e) => e.outerHTML.replace(/<svg.*?<\/svg>/gs, '') + e.getBoundingClientRect().width)); await shell.screenshot({ path: 'tests/.shots/v1688.1-senzax.png', clip: { x: 0, y: 0, width: 1280, height: 60 } }); }
      expect(s.x, dove).not.toBeNull();
      expect(Math.abs(s.x.r - s.nome.r), dove).toBeLessThanOrEqual(1);
      if (!s.segni[k]) continue;
      if (process.env.FILO_FOTO && k === 0) await shell.screenshot({ path: `tests/.shots/v1688.1-${id === idChat ? 'chat' : 'riunione'}.png`, clip: { x: 0, y: 0, width: 1280, height: 60 } });
      const audio = /tab-alert/.test(s.segni[k].cls);
      await shell.mouse.move((s.segni[k].l + s.segni[k].r) / 2, s.segni[k].y, { steps: 4 });
      await shell.mouse.down();
      await shell.mouse.up();
      if (audio) await expect(tab(id).locator('.mute-ind')).toHaveCount(1, { timeout: 5_000 });
      else await expect(tab(id)).toHaveClass(/active/, { timeout: 5_000 });
      await expect(schede(shell)).toHaveCount(9);
    }
  }
  // La chiamata è ancora viva.
  expect(await riunione.evaluate(() => window.__flusso.getTracks().every((t) => t.readyState === 'live'))).toBe(true);

  // La X fa ancora il suo mestiere.
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), idDavanti);
  await expect(tab(idDavanti)).toHaveClass(/active/);
  const ico = await tab(idRiunione).locator('.favicon').boundingBox();
  await shell.mouse.move(ico.x + 5, ico.y + 8);
  const s = await leggi(shell, idRiunione);
  await shell.mouse.move((s.x.l + s.x.r) / 2, s.x.y, { steps: 4 });
  await shell.mouse.down();
  await shell.mouse.up();
  await expect(tab(idRiunione)).toHaveCount(0, { timeout: 5_000 });
  await expect(schede(shell)).toHaveCount(8);
});
