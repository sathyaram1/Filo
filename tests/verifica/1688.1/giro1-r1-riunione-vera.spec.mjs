// Verifica #1688.1 giro 1: i passi della segnalazione con permessi veri (dispositivi finti), non con lo stato messo a mano.
// Nove schede in 1280 px, una riunione dietro con microfono e fotocamera che suona, un sito con le notifiche negate.
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

const RIUNIONE = `<title>Riunione del lunedì con tutta la squadra</title><p>riunione</p><script>
  window.__esiti = [];
  window.__suona = () => { const c = new AudioContext(); const o = c.createOscillator(); o.connect(c.destination); o.start(); };
  navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then((s) => {
    window.__flusso = s; window.__esiti.push('concesso');
  }, (e) => window.__esiti.push('negato:' + e.name));
</script>`;
const CHAT = `<title>Chat di lavoro con i colleghi di sempre</title><button id="b" style="width:200px;height:80px">avvisami</button><script>
  window.__esiti = [];
  document.getElementById('b').addEventListener('click', () => Notification.requestPermission().then((r) => window.__esiti.push(r)));
</script>`;

const esiti = (page) => page.evaluate(() => window.__esiti);
const attiva = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const schede = (shell) => shell.locator('#tabs .tab');
const scheda = (shell, id) => shell.locator(`#tabs .tab[data-id="${id}"]`);

async function davanti(shell, id) {
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
  await expect(scheda(shell, id)).toHaveClass(/active/);
}
async function passaSopra(shell, id) {
  const ico = await scheda(shell, id).locator('.favicon').boundingBox();
  await shell.mouse.move(ico.x + 5, ico.y + 8);
  await expect(scheda(shell, id).locator('.close')).toHaveCSS('opacity', '1');
  await shell.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Cosa c'è sotto il centro di ogni segno e dove sta la X, con il puntatore già sulla scheda.
const leggi = (shell, id) => shell.evaluate((id) => {
  const el = document.querySelector(`#tabs .tab[data-id="${id}"]`);
  const q = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, y: (r.top + r.bottom) / 2 }; };
  const vede = (n) => getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
  const x = el.querySelector('.close');
  return {
    larga: el.getBoundingClientRect().width,
    x: vede(x) ? q(x) : null,
    nome: q(el.querySelector('.title')),
    segni: [...el.querySelectorAll('.tab-permessi .segno, .tab-alert')].filter(vede).map((n) => {
      const r = q(n);
      return { ...r, cls: n.className, sottoLaCroce: !!document.elementFromPoint((r.l + r.r) / 2, r.y)?.closest('.close') };
    }),
  };
}, id);

// Chat (notifiche negate), riunione (microfono e fotocamera concessi) e sei siti: con la Home nove, davanti l'ultimo.
async function prepara({ app, shell, openTab, testServer }) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(1280, 800));
  const barra = shell.locator('#permesso-bar');
  const chat = await openTab(testServer.html(CHAT));
  const idChat = await attiva(shell);
  await chat.click('#b');
  const no = barra.getByRole('button', { name: 'Non consentire', exact: true });
  await expect(no).toBeEnabled({ timeout: 10_000 });
  await no.click();
  await expect.poll(() => esiti(chat), { timeout: 10_000 }).toEqual(['denied']);

  const riunione = await openTab(testServer.html(RIUNIONE));
  const idRiunione = await attiva(shell);
  const si = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(si).toBeEnabled({ timeout: 10_000 });
  await si.click();
  await expect.poll(() => esiti(riunione), { timeout: 10_000 }).toEqual(['concesso']);

  for (let i = 0; i < 6; i++) await openTab(testServer.html(`<title>Sito numero ${i} con un titolo abbastanza lungo</title><p>x</p>`));
  await expect(schede(shell)).toHaveCount(9, { timeout: 15_000 });
  await expect(shell.locator('#tabs .tab .spinner')).toHaveCount(0, { timeout: 15_000 });
  const idDavanti = await attiva(shell);
  await expect(scheda(shell, idRiunione).locator('.tab-permessi .segno')).toHaveCount(2);
  await expect(scheda(shell, idChat).locator('.tab-permessi .segno')).toHaveCount(1);
  return { riunione, idRiunione, idChat, idDavanti };
}

const foto = (shell, nome) => (process.env.FILO_FOTO
  ? shell.screenshot({ path: `tests/.shots/v1688.1-${nome}.png`, clip: { x: 0, y: 0, width: 1280, height: 60 } }) : null);

test('una riunione vera dietro: il clic su ogni segno non la chiude, la X sì', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const { riunione, idRiunione, idChat, idDavanti } = await prepara({ app, shell, openTab, testServer });
  await riunione.evaluate(() => window.__suona());
  await expect(scheda(shell, idRiunione).locator('.audio-ind')).toHaveCount(1, { timeout: 15_000 });

  for (const id of [idRiunione, idChat]) {
    for (let k = 0; ; k++) {
      await davanti(shell, id);
      await davanti(shell, idDavanti);
      await passaSopra(shell, id);
      const s = await leggi(shell, id);
      const dove = JSON.stringify(s);
      expect(s.segni.length, dove).toBeGreaterThan(0);
      if (k >= s.segni.length) break;
      expect(s.segni.some((x) => x.sottoLaCroce), dove).toBe(false);
      if (k === 0) await foto(shell, id === idChat ? 'chat' : 'riunione');
      const audio = /tab-alert/.test(s.segni[k].cls);
      await shell.mouse.move((s.segni[k].l + s.segni[k].r) / 2, s.segni[k].y, { steps: 4 });
      await shell.mouse.down();
      await shell.mouse.up();
      if (audio) await expect(scheda(shell, id).locator('.mute-ind')).toHaveCount(1, { timeout: 5_000 });
      else await expect(scheda(shell, id)).toHaveClass(/active/, { timeout: 5_000 });
      await expect(schede(shell)).toHaveCount(9);
    }
  }
  expect(await riunione.evaluate(() => window.__flusso.getTracks().every((t) => t.readyState === 'live')), 'la chiamata è viva').toBe(true);

  await davanti(shell, idRiunione);
  await davanti(shell, idDavanti);
  await passaSopra(shell, idRiunione);
  const s = await leggi(shell, idRiunione);
  expect(s.x, JSON.stringify(s)).not.toBeNull();
  await shell.mouse.move((s.x.l + s.x.r) / 2, s.x.y, { steps: 4 });
  await shell.mouse.down();
  await shell.mouse.up();
  await expect(scheda(shell, idRiunione)).toHaveCount(0, { timeout: 5_000 });
  await expect(schede(shell)).toHaveCount(8);
});

test('r1 la riunione che comincia a suonare da dietro tiene la X sulla fine del nome al passaggio', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const { riunione, idRiunione } = await prepara({ app, shell, openTab, testServer });
  await passaSopra(shell, idRiunione);
  const zitta = await leggi(shell, idRiunione);
  expect(zitta.x, `zitta: ${JSON.stringify(zitta)}`).not.toBeNull();
  await shell.mouse.move(600, 400);
  await riunione.evaluate(() => window.__suona());
  await expect(scheda(shell, idRiunione).locator('.audio-ind')).toHaveCount(1, { timeout: 15_000 });
  await passaSopra(shell, idRiunione);
  const s = await leggi(shell, idRiunione);
  await foto(shell, 'suona-da-dietro');
  expect(s.x, `mentre suona: ${JSON.stringify(s)}`).not.toBeNull();
  expect(Math.abs(s.x.r - s.nome.r), JSON.stringify(s)).toBeLessThanOrEqual(1);
  expect(s.segni.some((x) => x.sottoLaCroce), JSON.stringify(s)).toBe(false);
});
