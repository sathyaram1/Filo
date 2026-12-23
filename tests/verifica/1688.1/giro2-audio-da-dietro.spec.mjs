// Verifica #1688.1 giro 2: la riunione vera (permessi concessi dalla barra, suono vero) che da dietro comincia a suonare,
// si silenzia dal suo altoparlante, si riattiva e tace: a ogni passaggio tiene il nome e la X sulla sua fine.
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

const RIUNIONE = `<title>Riunione del lunedì con tutta la squadra</title><p>riunione</p><script>
  window.__esiti = [];
  window.__suona = () => { const c = window.__c = new AudioContext(); const o = c.createOscillator(); o.connect(c.destination); o.start(); };
  navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then((s) => {
    window.__flusso = s; window.__esiti.push('concesso');
  }, (e) => window.__esiti.push('negato:' + e.name));
</script>`;

const scheda = (shell, id) => shell.locator(`#tabs .tab[data-id="${id}"]`);
const dueFotogrammi = (shell) => shell.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const leggi = (shell, id) => shell.evaluate((id) => {
  const el = document.querySelector(`#tabs .tab[data-id="${id}"]`);
  const q = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, y: (r.top + r.bottom) / 2 }; };
  const vede = (n) => getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden' && n.getBoundingClientRect().width > 0;
  const x = el.querySelector('.close');
  return {
    larga: el.getBoundingClientRect().width,
    x: vede(x) ? { ...q(x), opaca: getComputedStyle(x).opacity } : null,
    nome: vede(el.querySelector('.title')) ? q(el.querySelector('.title')) : null,
    segni: [...el.querySelectorAll('.tab-permessi .segno, .tab-alert')].filter(vede).map((n) => {
      const r = q(n);
      return { ...r, cls: n.className, sottoLaCroce: !!document.elementFromPoint((r.l + r.r) / 2, r.y)?.closest('.close') };
    }),
  };
}, id);

for (const tema of ['light', 'dark']) {
  test(`la riunione vera che da dietro suona, si silenzia, si riattiva e tace tiene nome e X (${tema})`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120_000);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(1280, 800));
    await shell.evaluate((theme) => window.filoShell.message({ type: 'update_settings', settings: { theme } }), tema);
    await shell.emulateMedia({ colorScheme: tema }); // Playwright altrimenti impone il chiaro alla barra
    const riunione = await openTab(testServer.html(RIUNIONE));
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    const si = shell.locator('#permesso-bar').getByRole('button', { name: 'Consenti', exact: true });
    await expect(si).toBeEnabled({ timeout: 10_000 });
    await si.click();
    await expect.poll(() => riunione.evaluate(() => window.__esiti), { timeout: 10_000 }).toEqual(['concesso']);
    for (let i = 0; i < 7; i++) await openTab(testServer.html(`<title>Sito numero ${i} con un titolo abbastanza lungo</title><p>x</p>`));
    await expect(shell.locator('#tabs .tab')).toHaveCount(9, { timeout: 15_000 });
    await expect(shell.locator('#tabs .tab .spinner')).toHaveCount(0, { timeout: 15_000 });
    await expect(scheda(shell, id).locator('.tab-permessi .segno')).toHaveCount(2);

    const guarda = async (nome, quantiSegni) => {
      await shell.mouse.move(600, 400);
      const ico = await scheda(shell, id).locator('.favicon').boundingBox();
      await shell.mouse.move(ico.x + 5, ico.y + 8);
      await expect(scheda(shell, id).locator('.close'), nome).toHaveCSS('opacity', '1');
      await dueFotogrammi(shell);
      const s = await leggi(shell, id);
      const dove = `${nome}: ${JSON.stringify(s)}`;
      if (process.env.FILO_FOTO) await shell.screenshot({ path: `tests/.shots/v1688.1-g2-${tema}-${nome}.png`, clip: { x: 0, y: 0, width: 640, height: 60 } });
      expect(s.nome, dove).not.toBeNull();
      expect(s.x, dove).not.toBeNull();
      expect(Math.abs(s.x.r - s.nome.r), dove).toBeLessThanOrEqual(1);
      expect(s.segni.length, dove).toBe(quantiSegni);
      expect(s.segni.some((x) => x.sottoLaCroce), dove).toBe(false);
      return s;
    };
    const clicAltoparlante = async () => {
      const b = await scheda(shell, id).locator('.tab-alert').boundingBox();
      await shell.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
      await shell.mouse.down();
      await shell.mouse.up();
    };

    const zitta = await guarda('zitta', 1);
    await riunione.evaluate(() => window.__suona());
    await expect(scheda(shell, id).locator('.audio-ind')).toHaveCount(1, { timeout: 15_000 });
    const suona = await guarda('suona', 2);
    expect(suona.larga, 'la fila resta ferma').toBeCloseTo(zitta.larga, 0);
    await clicAltoparlante();
    await expect(scheda(shell, id).locator('.mute-ind')).toHaveCount(1, { timeout: 5_000 });
    await guarda('muta', 2);
    await clicAltoparlante();
    await expect(scheda(shell, id).locator('.audio-ind')).toHaveCount(1, { timeout: 5_000 });
    await guarda('riattivata', 2);
    await riunione.evaluate(() => window.__c.suspend());
    await expect(scheda(shell, id).locator('.tab-alert')).toHaveCount(0, { timeout: 15_000 });
    await guarda('tace', 1);

    // Con meno schede e un nome che ci sta la fila si rimisura: tornano tutti e due i segni, anche dopo i ridisegni
    // dell'audio, e un altro ridisegno dell'audio non li riduce.
    await app.evaluate(({ BrowserWindow }, id) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      for (const x of [...t.tabs].filter((x) => /^https?:/.test(x.url || '') && x.id !== id).slice(1)) t.closeTab(x.id);
    }, id);
    await riunione.evaluate(() => { document.title = 'Riunione'; });
    await shell.mouse.move(600, 400);
    await expect(shell.locator('#tabs .tab')).toHaveCount(3, { timeout: 10_000 });
    await expect(scheda(shell, id)).not.toHaveClass(/segni-stretti/, { timeout: 5_000 });
    await guarda('larga', 2);
    await riunione.evaluate(() => window.__c.resume());
    await expect(scheda(shell, id).locator('.audio-ind')).toHaveCount(1, { timeout: 15_000 });
    await guarda('larga-suona', 3);
    const x = (await leggi(shell, id)).x;
    await shell.mouse.move((x.l + x.r) / 2, x.y, { steps: 4 });
    await shell.mouse.down();
    await shell.mouse.up();
    await expect(scheda(shell, id)).toHaveCount(0, { timeout: 5_000 });
  });
}
