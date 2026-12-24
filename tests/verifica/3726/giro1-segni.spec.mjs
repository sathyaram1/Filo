// Verifica #3726, giro 1: le due segnalazioni rifatte coi tasti veri, incolla compreso, e quello che resta dopo la ricarica.

import { test, expect } from '../../fixtures/electron.mjs';

const righe = (page) => page.evaluate(() => [...document.querySelectorAll('#doc > *')].map((el) => {
  const testo = (n) => {
    const c = n.cloneNode(true);
    c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
    c.querySelectorAll('img').forEach((i) => i.replaceWith('[img]'));
    return c.textContent.replace(/\u00a0/g, ' ');
  };
  return /^[UO]L$/.test(el.tagName) ? `${el.tagName}:${[...el.children].map(testo).join('|')}` : `${el.tagName}:${el.tagName === 'IMG' ? '[img]' : testo(el)}`;
}));

async function apri(openTab) {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  return page;
}

async function vuota(page) {
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.evaluate(() => {
    const d = document.getElementById('doc');
    d.innerHTML = '<p><br></p>';
    d.focus();
    getSelection().collapse(d.firstChild, 0);
  });
}

async function salvaERicarica(page) {
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc');
}

async function copiaImmagine(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 30;
    c.getContext('2d').fillRect(0, 0, 40, 30);
    const b = await new Promise((r) => c.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
  });
}

test('un segno scritto davanti a un\'immagine incollata la lascia lì, anche dopo la ricarica', async ({ openTab }) => {
  test.setTimeout(180000);
  const page = await apri(openTab);
  const visti = [];
  for (const prima of ['', 'sopra\n', '# Titolo\n', '- uno\n', '1. uno\n', '> cit\n']) {
    for (const segno of ['# ', '## ', '### ', '> ', '- ', '* ', '1. ']) {
      await vuota(page);
      await copiaImmagine(page);
      await page.locator('#doc').focus();
      for (const c of prima) { if (c === '\n') await page.keyboard.press('Enter'); else await page.keyboard.type(c); }
      await page.keyboard.press('Control+v');
      await expect(page.locator('#doc img')).toHaveCount(1);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type(`${segno}x`);
      const ora = await righe(page);
      await salvaERicarica(page);
      const dopo = await righe(page);
      visti.push(JSON.stringify({ prima, segno, ora, dopo }));
      expect.soft(ora.join('\n'), `${JSON.stringify(prima)} ${segno}`).toContain('[img]');
      expect.soft(ora.join('\n'), `${JSON.stringify(prima)} ${segno}`).toContain(`${segno}x`);
      expect.soft(dopo.join('\n'), `${JSON.stringify(prima)} ${segno} ricaricato`).toContain('[img]');
      expect.soft(dopo.join('\n'), `${JSON.stringify(prima)} ${segno} ricaricato`).toContain(`${segno}x`);
      await page.locator('#doc').click();
    }
  }
  console.log(visti.join('\n'));
});

// `|` è Invio.
const batti = async (page, seq) => {
  for (const c of seq) { if (c === '|') await page.keyboard.press('Enter'); else await page.keyboard.type(c); }
};

for (const [nome, seq] of [
  ['numeri', '1. uno||- 1. due'],
  ['punti', '- uno||1. - due'],
  ['asterisco', '* uno||1. * due'],
  ['voci in più', '1. uno|due||- 1. tre|quattro'],
  ['due ripensamenti', '1. uno||- 1. - due'],
  ['titolo sopra', '# T|1. uno||- 1. due'],
]) {
  test(`cambiando idea sul tipo di elenco ogni testo sta nella sua voce: ${nome}`, async ({ openTab }) => {
    const page = await apri(openTab);
    await batti(page, seq);
    const ora = await righe(page);
    await salvaERicarica(page);
    const dopo = await righe(page);
    console.log(nome, JSON.stringify({ ora, dopo }));
    const voci = seq.match(/uno|due|tre|quattro/g);
    expect(ora.filter((r) => /^[UO]L/.test(r)).flatMap((r) => r.slice(3).split('|'))).toEqual(voci);
    expect(dopo).toEqual(ora);
  });
}

test('esplora: confronti', async ({ openTab }) => {
  test.setTimeout(120000);
  const page = await apri(openTab);
  for (const seq of ['1. uno||1. due', '1. uno||- a|1. due', '1. uno||- |b']) {
    await vuota(page);
    await batti(page, seq);
    console.log('SEQ', seq, JSON.stringify(await righe(page)));
  }
  for (const [html, segno] of [
    ['<ol><li>uno</li></ol><ul><li id="q"><br></li><li>b</li></ul>', '1. '],
    ['<ol><li>uno</li></ol><ul><li>a</li><li id="q"><br></li><li>b</li></ul>', '1. '],
    ['<ul><li>a</li><li id="q"><br></li></ul><ol><li>uno</li></ol>', '1. '],
    ['<ol><li>uno</li></ol><p><br></p><ul><li id="q"><br></li></ul>', '1. '],
    ['<ol><li>uno</li></ol><ul><li id="q"><br></li></ul><p>sotto</p>', '1. '],
    ['<p>s</p><p id="q" style="text-align:center"><br></p><ol><li>uno</li></ol>', '1. '],
    ['<h1>s</h1><div id="q"><br></div><ol><li>uno</li><li>b</li></ol>', '1. '],
    ['<p id="q"><b><br></b></p><ol><li>uno</li></ol>', '1. '],
  ]) {
    await page.evaluate((h) => {
      const d = document.getElementById('doc');
      d.innerHTML = h; d.focus();
      const q = document.getElementById('q'); q.removeAttribute('id');
      getSelection().collapse(q, 0);
    }, html);
    await page.keyboard.type(`${segno}due`);
    const ora = await righe(page);
    await salvaERicarica(page);
    console.log('HTML', html, JSON.stringify({ ora, dopo: await righe(page) }));
    await page.locator('#doc').click();
  }
});
