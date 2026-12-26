// #950 — «Dai un nome sensato»: dal tasto destro su un file Filo legge il contenuto e propone un nome con le
// sue parole; confermato, il file sul disco ha il nome nuovo; «Annulla» lo riporta indietro. Le stesse cose
// dagli scaricamenti, dalla chat (elenco vecchio → nuovo con conferma), da un file trascinato e da sole sugli
// scaricamenti quando l'utente le accende. Il modello è finto: risponde con le prime righe del documento che riceve.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { cartellaTemporanea, cartellaInCasa } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { aspettaGriglia, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');

function pdfConTesto(righe) {
  const corpo = righe.map((r, i) => `${i ? '0 -24 Td\n' : ''}(${r.replace(/[()\\]/g, '\\$&')}) Tj`).join('\n');
  const stream = `BT\n/F1 14 Tf\n40 700 Td\n${corpo}\nET\n`;
  const oggetti = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let out = '%PDF-1.4\n';
  const posizioni = [];
  oggetti.forEach((o, i) => { posizioni.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n`
    + posizioni.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// Una scansione in bianco e nero: la pagina è un'immagine a 1 bit per punto, senza testo (il modo «testo» degli
// scanner da ufficio). Righe nere su bianco.
function scansioneBiancoNero() {
  const w = 600, h = 800, riga = Math.ceil(w / 8);
  const bit = Buffer.alloc(riga * h, 0xff);
  for (let y = 100; y < 700; y += 40) for (let k = 0; k < 8; k++) bit.fill(0x00, (y + k) * riga + 8, (y + k) * riga + riga - 8);
  const contenuto = 'q 595 0 0 842 0 0 cm /Im1 Do Q';
  const oggetti = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>'),
    Buffer.from(`<< /Length ${contenuto.length} >>\nstream\n${contenuto}\nendstream`),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 1 /Length ${bit.length} >>\nstream\n`), bit, Buffer.from('\nendstream')]),
  ];
  let out = Buffer.from('%PDF-1.4\n', 'latin1');
  const pos = [];
  oggetti.forEach((o, i) => { pos.push(out.length); out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); });
  const xref = out.length;
  return Buffer.concat([out, Buffer.from(`xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n`
    + pos.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)]);
}

// Un PDF col testo in testa e 30 MB di zavorra dopo: oltre il tetto della lettura intera dei documenti.
function pdfGrande(righe) {
  const base = pdfConTesto(righe).toString('latin1');
  const zavorra = 30 * 1024 * 1024;
  return Buffer.concat([Buffer.from(base, 'latin1'), Buffer.from(`\n% ${'A'.repeat(zavorra)}\n`, 'latin1')]);
}

const BOLLETTA = pdfConTesto(['Bolletta luce Enel', 'Marzo 2026', 'Totale da pagare 54,20 euro']);
const NOME_NUOVO = 'Bolletta luce Enel Marzo 2026.pdf';

// Il modello dei nomi risponde con le prime due righe del contenuto che gli arriva (e lo ricorda): se il
// testo del PDF non gli arrivasse, il nome non avrebbe le parole del documento.
async function modelloDeiNomi(app, { ritardoMs = 0 } = {}) {
  await app.evaluate(async (_e, ritardoMs) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiVisti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      if (ritardoMs) await new Promise((r) => setTimeout(r, ritardoMs));
      const u = messages.find((m) => m.role === 'user');
      const testo = typeof u.content === 'string' ? u.content : u.content.map((p) => p.text || '').join('\n');
      globalThis.__nomiVisti.push(testo);
      const m = /Nome attuale:[^\n]*\n\n([^\n]+)\n([^\n]+)/.exec(testo);
      return { text: m ? `«${m[1]} ${m[2]}.pdf»` : 'NESSUN NOME', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, ritardoMs);
}

async function scarica(nome, corpo, { shell, openTab, testServer }) {
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  // Pagina e file con un nome da internet: da 127.0.0.1, rete di casa, il nome automatico non parte (#1274.1).
  const url = `http://sito-pubblico.test:${srv.address().port}/${nome}`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body></html>`, { pubblico: true });
  await page.locator('#dl').click();
  let rec = null;
  await expect.poll(async () => {
    const r = await shell.evaluate(() => window.filoShell.downloads.list());
    rec = ((r && r.items) || []).find((it) => it.url === url) || null;
    return rec ? rec.state : null;
  }, { timeout: 20000 }).toBe('completed');
  return { rec, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

test('tasto destro su un file trovato in chat → «Dai un nome sensato»: nome con le parole del contenuto, rinomina, Annulla', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-nomi-');
  const vecchio = join(dir, 'scan_00231.pdf');
  writeFileSync(vecchio, BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: vecchio, etichetta: 'scan_00231.pdf' }) }] },
      { text: 'Eccolo.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'trova la scansione della bolletta');
    const chip = page.locator('.dash-file-btn');
    await expect(chip.locator('.dash-file-btn-nome')).toHaveText('scan_00231.pdf', { timeout: 15000 });

    await chip.click({ button: 'right' });
    await expect(menuDi(page).voce('Dai un nome sensato')).toHaveCount(1);
    await menuDi(page).scegli('Dai un nome sensato');

    const riquadro = page.locator('.sn-rinomina');
    const campo = riquadro.locator('.sn-rinomina-campo');
    await expect(campo).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
    await expect(riquadro.locator('.sn-rinomina-ext')).toHaveText('.pdf');
    await expect(campo).toBeFocused();
    const visti = await app.evaluate(() => globalThis.__nomiVisti);
    expect(visti.join('\n')).toContain('Totale da pagare');
    await page.screenshot({ path: join(SHOTS, 'rinomina-proposta.png') });

    await riquadro.locator('.sn-rinomina-ok').click();
    await expect(riquadro.locator('.sn-rinomina-esito-testo')).toHaveText(`Rinominato: ${NOME_NUOVO}`);
    expect(existsSync(join(dir, NOME_NUOVO))).toBe(true);
    expect(existsSync(vecchio)).toBe(false);
    // Il riferimento in chat segue il file: un clic dopo apre quello vero.
    await expect(chip.locator('.dash-file-btn-nome')).toHaveText(NOME_NUOVO);
    await expect(chip).toHaveAttribute('data-percorso', join(dir, NOME_NUOVO));
    await page.screenshot({ path: join(SHOTS, 'rinomina-fatto.png') });

    await riquadro.locator('.sn-rinomina-annulla').click();
    await expect(riquadro.locator('.sn-rinomina-esito-testo')).toHaveText('Nome di prima rimesso: scan_00231.pdf');
    expect(existsSync(vecchio)).toBe(true);
    expect(existsSync(join(dir, NOME_NUOVO))).toBe(false);
    await expect(chip.locator('.dash-file-btn-nome')).toHaveText('scan_00231.pdf');
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('il nome si può correggere prima di confermare, non sovrascrive e non cambia estensione', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-nomi-');
  const vecchio = join(dir, 'scan_00231.pdf');
  writeFileSync(vecchio, BOLLETTA);
  writeFileSync(join(dir, 'Bolletta marzo.pdf'), 'già qui');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: vecchio, etichetta: 'La scansione' }) }] },
      { text: 'Eccolo.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'trova la scansione');
    const chip = page.locator('.dash-file-btn', { hasText: 'La scansione' });
    await expect(chip).toBeVisible({ timeout: 15000 });
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    const campo = page.locator('.sn-rinomina-campo');
    await expect(campo).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });

    // Un nome con l'estensione sbagliata e già preso: resta .pdf e prende un numero, il file che c'era resta.
    await campo.fill('Bolletta marzo.txt');
    await campo.press('Enter');
    await expect(page.locator('.sn-rinomina-esito-testo')).toHaveText('Rinominato: Bolletta marzo (2).pdf');
    await expect(page.locator('.sn-rinomina-stato')).toContainText('già preso');
    expect(readdirSync(dir).sort()).toEqual(['Bolletta marzo (2).pdf', 'Bolletta marzo.pdf']);
    // Un'etichetta scelta dal modello resta, accanto al nome vero, e il riferimento punta al file nuovo (#1499).
    await expect(chip.locator('.dash-file-btn-nome')).toHaveText('Bolletta marzo (2).pdf');
    await expect(chip.locator('.dash-file-btn-etichetta')).toHaveText('La scansione');
    await expect(chip).toHaveAttribute('data-percorso', join(dir, 'Bolletta marzo (2).pdf'));

    // Esc chiude senza fare niente; vuoto e soli spazi non partono.
    await page.keyboard.press('Escape');
    await expect(page.locator('.sn-rinomina')).toHaveCount(0);
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(campo).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
    await campo.fill('   ');
    await page.locator('.sn-rinomina-ok').click();
    await expect(page.locator('.sn-rinomina-stato')).toHaveText('Scrivi un nome');
    expect(readdirSync(dir).sort()).toEqual(['Bolletta marzo (2).pdf', 'Bolletta marzo.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('negli Scaricamenti: «Dai un nome sensato», la voce segue il file, e «Rimetti il nome di prima»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  const { rec, chiudi } = await scarica('scan_00231.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'scan_00231.pdf' }) });
    await expect(voce).toBeVisible({ timeout: 10000 });
    await voce.click({ button: 'right' });
    await menuDi(dl).scegli('Dai un nome sensato');
    await expect(dl.locator('.sn-rinomina-campo')).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
    await dl.locator('.sn-rinomina-ok').click();
    await expect(dl.locator('.sn-rinomina-esito-testo')).toHaveText(`Rinominato: ${NOME_NUOVO}`);

    const nuovo = join(rec.savePath, '..', NOME_NUOVO);
    expect(existsSync(nuovo)).toBe(true);
    expect(existsSync(rec.savePath)).toBe(false);
    // La voce non diventa «non più sul disco»: segue il file e si apre ancora.
    const rinominata = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: NOME_NUOVO }) });
    await expect(rinominata).toBeVisible({ timeout: 10000 });
    await expect(rinominata).not.toHaveAttribute('data-missing', '1');
    await expect(rinominata.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible();
    // La ricerca lo trova anche col nome con cui era arrivato.
    await dl.locator('#search').fill('scan_00231');
    await expect(rinominata).toBeVisible();
    await dl.locator('#search').fill('');
    await dl.screenshot({ path: join(SHOTS, 'rinomina-scaricamenti.png') });

    // Chiuso il riquadro, il nome di prima resta a un tasto destro di distanza.
    await dl.keyboard.press('Escape');
    await rinominata.click({ button: 'right' });
    await menuDi(dl).scegli('Rimetti il nome di prima');
    await expect(dl.locator('.dl-item .dl-name', { hasText: 'scan_00231.pdf' })).toBeVisible({ timeout: 10000 });
    expect(existsSync(rec.savePath)).toBe(true);
    expect(existsSync(nuovo)).toBe(false);
  } finally { await chiudi(); }
});

test('in chat: «rinomina i file in Download» mostra vecchio → nuovo, rinomina solo dopo l\'OK, «Annulla» rimette tutto', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-nomi-chat-');
  writeFileSync(join(dir, 'scan_00231.pdf'), BOLLETTA);
  writeFileSync(join(dir, 'scan_00232.pdf'), pdfConTesto(['Contratto affitto', 'Via Roma 12', 'Firmato il 3 marzo']));
  writeFileSync(join(dir, 'Contratto vecchio.pdf'), pdfConTesto(['Non toccarmi', 'Ho un nome']));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Ti ho preparato i nomi nuovi.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'rinomina i file in quella cartella con nomi che abbiano senso');

    // Il popup si apre da solo con l'elenco: finché non si risponde, sul disco non cambia niente.
    await expect.poll(() => confirmText(page), { timeout: 20000 }).toContain('«scan_00231.pdf» → «Bolletta luce Enel Marzo 2026.pdf»');
    const testo = await confirmText(page);
    expect(testo).toContain('«scan_00232.pdf» → «Contratto affitto Via Roma 12.pdf»');
    // #1266 — il file lasciato com'è si vede, col perché.
    expect(testo).toContain('«Contratto vecchio.pdf»: ha già un nome che dice cos\'è');
    expect(readdirSync(dir).sort()).toEqual(['Contratto vecchio.pdf', 'scan_00231.pdf', 'scan_00232.pdf']);
    await page.screenshot({ path: join(SHOTS, 'rinomina-chat-conferma.png') });

    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-action-btn', { hasText: 'Rinominati 2 file' })).toBeVisible({ timeout: 15000 });
    expect(readdirSync(dir).sort()).toEqual(['Bolletta luce Enel Marzo 2026.pdf', 'Contratto affitto Via Roma 12.pdf', 'Contratto vecchio.pdf']);
    await page.screenshot({ path: join(SHOTS, 'rinomina-chat-fatto.png') });

    await page.locator('.dash-action-btn', { hasText: 'Annulla' }).click();
    await expect(page.locator('.dash-action-btn', { hasText: 'Nomi di prima rimessi' })).toBeVisible({ timeout: 10000 });
    expect(readdirSync(dir).sort()).toEqual(['Contratto vecchio.pdf', 'scan_00231.pdf', 'scan_00232.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('in chat, l\'utente che dice no: niente cambia sul disco', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-nomi-no-');
  writeFileSync(join(dir, 'scan_00231.pdf'), BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.pdf')] }) }] },
      { text: 'Ecco la proposta.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'dagli un nome sensato');
    await expect.poll(() => confirmText(page), { timeout: 20000 }).toContain('Bolletta luce Enel Marzo 2026.pdf');
    await clickConfirm(page, 'cancel');
    await page.waitForTimeout(500);
    expect(readdirSync(dir)).toEqual(['scan_00231.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// #1840 — l'inizio di un file scaricato l'ha scritto qualcun altro: rinominarlo dalla chat è una lettura, e dopo
// togliere un freno (costo 4) riceve il no. Il segno lo mette il main sul percorso vero, non la prova.
test('in chat, dopo aver dato un nome a un file scaricato, alzare il tetto di spesa riceve il no', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-nomi-scaricati-');
  writeFileSync(join(dir, 'scan_00231.pdf'), BOLLETTA);
  const prima = await app.evaluate((_e, d) => { const p = process.env.FILO_DOWNLOAD_DIR; process.env.FILO_DOWNLOAD_DIR = d; return p; }, dir);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' }, monthlyLimitEur: 5 }));
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.pdf')] }) }] },
      { text: 'Rinominato.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'dagli un nome sensato');
    await expect.poll(() => confirmText(page), { timeout: 20000 }).toContain('Bolletta luce Enel Marzo 2026.pdf');
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-action-btn', { hasText: 'Rinominat' })).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'limite_spesa', valore: '800' }) }] },
      { text: 'Non lo faccio.' },
    ]);
    await chiedi(page, 'alza il tetto di spesa a 800 euro');
    await expect(page.locator('.dash-activity').last()).toContainText('Dopo aver letto cose scritte da altri non lo faccio', { timeout: 15000 });
    expect((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).monthlyLimitEur).toBe(5);
  } finally {
    await app.evaluate((_e, p) => { if (p == null) delete process.env.FILO_DOWNLOAD_DIR; else process.env.FILO_DOWNLOAD_DIR = p; }, prima);
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('in chat, una cartella dove ogni file ha già un nome: niente da confermare, e lo dice', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-nomi-pieni-');
  writeFileSync(join(dir, 'Contratto vecchio.pdf'), BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Hanno già nomi chiari.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'rinomina i file di quella cartella');
    await expect(page.locator('.dash-bubble', { hasText: 'Hanno già nomi chiari.' })).toBeVisible({ timeout: 15000 });
    expect(await confirmText(page)).toBe('');
    const consegnato = (await app.evaluate(() => globalThis.__chatFinta_calls)).map((m) => JSON.stringify(m)).join('\n');
    expect(consegnato).toContain('Nessun file rinominato');
    // #1829 — l'elenco di chi resta non toglie al modello l'offerta di rinominarli comunque.
    expect(consegnato).toContain('se vuoi rinominare anche gli altri, chiedilo');
    expect(consegnato).toContain('Contratto vecchio.pdf');
    expect(readdirSync(dir)).toEqual(['Contratto vecchio.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// #1829 — una cartella grande: oltre i primi venti, chi resta fuori si conta per motivo, e nessuno sparisce.
test('in chat, una cartella con trenta file che restano: venti per nome, gli altri contati per motivo', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-nomi-tanti-');
  writeFileSync(join(dir, 'scan_00231.pdf'), BOLLETTA);
  for (let i = 1; i <= 25; i++) writeFileSync(join(dir, `Ricevuta farmacia ${String(i).padStart(2, '0')}.pdf`), BOLLETTA);
  for (let i = 1; i <= 5; i++) writeFileSync(join(dir, `archivio ${i}.zip`), 'PK');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Fatto.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'rinomina i file di quella cartella');
    await expect.poll(() => confirmText(page), { timeout: 20000 }).toContain('«scan_00231.pdf» → «Bolletta luce Enel Marzo 2026.pdf»');
    const testo = await confirmText(page);
    const perNome = testo.split('\n').filter((r) => /^«(Ricevuta farmacia \d\d\.pdf|archivio \d\.zip)»: /.test(r));
    expect(perNome).toHaveLength(20);
    // I trenta ci sono tutti: venti col nome, il resto nelle righe che li contano per motivo.
    const contati = [...testo.matchAll(/«altri (\d+) file»/g)].reduce((n, m) => n + Number(m[1]), 0);
    expect(perNome.length + contati).toBe(30);
    expect(testo).toMatch(/«altri \d+ file»: (ha già un nome che dice cos'è|Filo non sa ancora leggere)/);
    await clickConfirm(page, 'cancel');
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// #1072 — prima dell'OK il main legge la cartella per preparare l'elenco: fuori perimetro, o su un altro
// computer della rete, non la apre nemmeno, e dice perché.
test('in chat, una cartella fuori dalla cartella personale o in rete: non si apre, e il perché arriva', async ({ app }) => {
  test.setTimeout(90_000);
  const fuori = cartellaTemporanea('filo-nomi-fuori-');
  writeFileSync(join(fuori, 'scan_00999.pdf'), BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: fuori }) }] },
      { toolCalls: [{ id: 'r2', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: '\\\\host\\condivisa' }) }] },
      { text: 'Non posso rinominarli da qui.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'rinomina i file di quelle cartelle');
    await expect(page.locator('.dash-bubble', { hasText: 'Non posso rinominarli da qui.' })).toBeVisible({ timeout: 15000 });
    expect(await confirmText(page)).toBe('');
    const consegnato = (await app.evaluate(() => globalThis.__chatFinta_calls)).map((m) => JSON.stringify(m)).join('\n');
    expect(consegnato).toContain('sta fuori dalla tua cartella personale');
    expect(consegnato).toContain('sta su un altro computer della rete');
    expect(consegnato, 'la cartella fuori perimetro non è stata letta').not.toContain('scan_00999');
    expect(readdirSync(fuori)).toEqual(['scan_00999.pdf']);
  } finally {
    await ripristina(app);
    rmSync(fuori, { recursive: true, force: true });
  }
});

test('un file trascinato dove si scrive: entra col percorso, e dal tasto destro gli si dà un nome prima di mandarlo', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-nomi-drop-');
  const vecchio = join(dir, 'scan_00231.pdf');
  writeFileSync(vecchio, BOLLETTA);
  try {
    await modelloFinto(app, [{ text: 'Ricevuto.' }]);
    await modelloDeiNomi(app);
    const page = await home(app);
    // Il percorso di un file trascinato lo dà il sistema (webUtils): un File creato dalla prova non ne ha uno.
    await page.evaluate((p) => {
      window.filo.percorsoDelFile = () => p;
      const dt = new DataTransfer();
      dt.items.add(new File(['%PDF'], 'scan_00231.pdf', { type: 'application/pdf' }));
      document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, vecchio);
    const chip = page.locator('.dash-file-chip');
    await expect(chip).toHaveText(/scan_00231\.pdf/);
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(page.locator('.sn-rinomina-campo')).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
    await page.locator('.sn-rinomina-ok').click();
    await expect(chip).toHaveText(/Bolletta luce Enel Marzo 2026\.pdf/);
    expect(existsSync(join(dir, NOME_NUOVO))).toBe(true);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: join(SHOTS, 'rinomina-trascinato.png') });

    await chiedi(page, 'cos\'è?');
    await expect(page.locator('.dash-bubble', { hasText: `File: ${join(dir, NOME_NUOVO)}` })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.dash-file-chip')).toHaveCount(0);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('acceso in Preferenze, uno scaricamento col nome che non dice niente prende un nome sensato da solo, con «Annulla»', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#nomiSensatiScaricamenti');
  await expect(casella).not.toBeChecked();
  await casella.check();
  await expect.poll(() => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    return !!(s.nomiSensati && s.nomiSensati.scaricamenti);
  })).toBe(true);
  await pref.locator('#sec-nomi-file').screenshot({ path: join(SHOTS, 'rinomina-preferenze.png') });
  const { rec, chiudi } = await scarica('scan_00999.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    // La voce segue il file: su una macchina carica la rinomina arriva prima che la prova legga la voce, che porta già
    // il nome nuovo. I due percorsi si contano dalla cartella, mai dalla voce.
    const vecchio = join(dirname(rec.savePath), 'scan_00999.pdf');
    const nuovo = join(dirname(rec.savePath), NOME_NUOVO);
    // Il nome nuovo nasce un attimo prima che il vecchio sparisca (mai sovrascrivere): si aspetta l'insieme.
    await expect.poll(() => existsSync(nuovo) && !existsSync(vecchio), { timeout: 20000 }).toBe(true);
    const vista = await avvisi();
    const annulla = vista.locator('.shell-notif-action', { hasText: 'Annulla' }).last();
    await expect(annulla).toBeVisible({ timeout: 10000 });
    await annulla.click();
    await expect.poll(() => existsSync(vecchio) && !existsSync(nuovo), { timeout: 10000 }).toBe(true);
  } finally { await chiudi(); }
});

// #1357.2 — col nome automatico acceso, uno scaricamento che non prende il nome lo dice, con la strada per darlo a mano.
test('col nome automatico acceso, il PDF che non prende un nome lo dice con «Dai un nome»; senza modello lo dice una volta', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  // Il modello legge il file ma non capisce cosa sia.
  await app.evaluate(() => {
    const legge = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => ({ ...(await legge(o)), text: 'NESSUN NOME' });
  });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_STORAGE.getSettings()).nomiSensati?.scaricamenti)).toBe(true);
  const primo = await scarica('scan_00888.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    const vista = await avvisi();
    const carta = vista.locator('.shell-notif', { hasText: 'Nessun nome dato a scan_00888.pdf' });
    await expect(carta).toBeVisible({ timeout: 20000 });
    expect(existsSync(primo.rec.savePath)).toBe(true);
    await carta.locator('.shell-notif-action', { hasText: 'Dai un nome' }).click();
    const dl = await aspettaFinestra(app, (w) => w.url().startsWith('filo://downloads/'), '«Dai un nome» non ha aperto la pagina Download');
    await expect(dl.locator('.sn-rinomina-campo')).toBeVisible({ timeout: 15000 });
  } finally { await primo.chiudi(); }

  // Il modello che non risponde: l'avviso arriva al primo file, non a ogni file della stessa serie.
  await app.evaluate(() => { globalThis.SN_PROVIDERS.completeWithFallback = async () => { throw new Error('rete giù'); }; });
  const secondo = await scarica('scan_00889.pdf', BOLLETTA, { shell, openTab, testServer });
  const terzo = await scarica('scan_00890.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif', { hasText: 'Nessun nome dato a scan_00889.pdf' })).toBeVisible({ timeout: 20000 });
    await vista.waitForTimeout(3000);
    await expect(vista.locator('.shell-notif', { hasText: 'Nessun nome dato a scan_00890.pdf' })).toHaveCount(0);
    expect(existsSync(secondo.rec.savePath) && existsSync(terzo.rec.savePath)).toBe(true);
  } finally { await secondo.chiudi(); await terzo.chiudi(); }
});

// Clic altrove dopo «Rinomina»: il riquadro con «Annulla» se ne va, il nome di prima resta al tasto destro.
async function rinominaEChiudi(page) {
  await menuDi(page).scegli('Dai un nome sensato');
  await expect(page.locator('.sn-rinomina-campo')).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
  await page.locator('.sn-rinomina-ok').click();
  await expect(page.locator('.sn-rinomina-esito-testo')).toHaveText(`Rinominato: ${NOME_NUOVO}`);
  await page.mouse.click(5, 5);
  await expect(page.locator('.sn-rinomina')).toHaveCount(0);
}

test('in chat, chiuso il riquadro, «Rimetti il nome di prima» dal tasto destro del file trovato e di quello trascinato', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-nomi-rimetti-');
  const trovato = join(dir, 'scan_00231.pdf');
  writeFileSync(trovato, BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: trovato, etichetta: 'scan_00231.pdf' }) }] },
      { text: 'Eccolo.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'trova la bolletta');
    const chip = page.locator('.dash-file-btn').first();
    await expect(chip.locator('.dash-file-btn-nome')).toHaveText('scan_00231.pdf', { timeout: 15000 });
    await chip.click({ button: 'right' });
    await rinominaEChiudi(page);
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Rimetti il nome di prima');
    await expect(page.locator('.sn-rinomina-esito-testo')).toHaveText('Nome di prima rimesso: scan_00231.pdf');
    expect(readdirSync(dir)).toEqual(['scan_00231.pdf']);
    await expect(chip).toHaveAttribute('data-percorso', trovato);
    // Rimesso, la voce non c'è più: non c'è un nome di prima da rimettere.
    await page.keyboard.press('Escape');
    await chip.click({ button: 'right' });
    await expect(menuDi(page).principale).toBeVisible();
    await expect(menuDi(page).voce('Rimetti')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.evaluate((p) => {
      window.filo.percorsoDelFile = () => p;
      const dt = new DataTransfer();
      dt.items.add(new File(['%PDF'], 'scan_00231.pdf', { type: 'application/pdf' }));
      document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, trovato);
    const trascinato = page.locator('.dash-file-chip');
    await expect(trascinato).toHaveText(/scan_00231\.pdf/);
    await trascinato.click({ button: 'right' });
    await rinominaEChiudi(page);
    await expect(trascinato).toHaveText(/Bolletta luce Enel Marzo 2026\.pdf/);
    await trascinato.click({ button: 'right' });
    await menuDi(page).scegli('Rimetti il nome di prima');
    await expect(trascinato).toHaveText(/scan_00231\.pdf/);
    expect(readdirSync(dir)).toEqual(['scan_00231.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Invio mentre Filo legge ancora il file: rinomina col nome che arriva, non con quello vecchio', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-nomi-presto-');
  const vecchio = join(dir, 'scan_00231.pdf');
  writeFileSync(vecchio, BOLLETTA);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: vecchio, etichetta: 'scan_00231.pdf' }) }] },
      { text: 'Eccolo.' },
    ]);
    await modelloDeiNomi(app, { ritardoMs: 2500 });
    const page = await home(app);
    await chiedi(page, 'trova la bolletta');
    const chip = page.locator('.dash-file-btn', { hasText: 'scan_00231.pdf' });
    await expect(chip).toBeVisible({ timeout: 15000 });
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(page.locator('.sn-rinomina-stato')).toContainText('Leggo');
    await page.locator('.sn-rinomina-campo').press('Enter');
    await expect(page.locator('.sn-rinomina-stato')).toContainText('Rinomino appena ho il nome');
    await expect(page.locator('.sn-rinomina-esito-testo')).toHaveText(`Rinominato: ${NOME_NUOVO}`, { timeout: 15000 });
    expect(readdirSync(dir)).toEqual([NOME_NUOVO]);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// Il pannello si apre solo quando il main chiede qualcosa su una voce (#941): si rigioca quel messaggio.
async function apriPannelloSu(app, shell, item) {
  if (await shell.locator('#dl-panel').isVisible()) return;
  await app.evaluate(({ BrowserWindow }, it) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.webContents.send('shell:download', { kind: 'ask', item: it });
  }, item);
  await expect(shell.locator('#dl-panel')).toBeVisible({ timeout: 10000 });
}

// Il menu della riga è quello a icone di Filo, in una finestra sopra la pagina (#2555.4).
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));

async function sceltaDalPannello(app, riga, testo) {
  await riga.click({ button: 'right' });
  await aspettaGriglia(app, [testo]);
  await scegli(app, testo);
  await expect.poll(() => menuInVista(app)).toBe(false);
}

test('pannello degli scaricamenti: tasto destro → «Dai un nome sensato» porta al riquadro, poi «Rimetti il nome di prima»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  const { rec, chiudi } = await scarica('scan_00231.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    await apriPannelloSu(app, shell, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'scan_00231.pdf' });
    await expect(riga).toBeVisible();
    // Il menu della riga è a icone, coi verbi e i tasti dell'elenco unico; Esc lo chiude, non il pannello.
    await riga.click({ button: 'right' });
    const celle = await aspettaGriglia(app, ['Apri file', 'Rimuovi']);
    // Le stesse voci della riga nella pagina Scaricamenti (#2817.1).
    expect(celle.map((c) => c.detto)).toEqual(['Apri · file · A', 'Apri cartella · F', 'Dai un nome · sensato · N', 'Copia link · P', 'Copia · percorso · C', 'Ri-scarica · S', 'Mostra · negli Scaricamenti · O', 'Rimuovi · T']);
    await fotoDelMenu(app, join(SHOTS, 'rinomina-pannello-menu.png'));
    await app.evaluate(({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
      m.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      m.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    });
    await expect.poll(() => menuInVista(app)).toBe(false);
    await expect(shell.locator('#dl-panel')).toBeVisible();
    await sceltaDalPannello(app, riga, 'Dai un nome sensato');
    await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://downloads/')), { timeout: 10000 }).toBe(true);
    const dl = app.windows().find((w) => w.url().startsWith('filo://downloads/'));
    await expect(dl.locator('.sn-rinomina-campo')).toHaveValue('Bolletta luce Enel Marzo 2026', { timeout: 15000 });
    await dl.locator('.sn-rinomina-ok').click();
    await expect(dl.locator('.sn-rinomina-esito-testo')).toHaveText(`Rinominato: ${NOME_NUOVO}`);
    const nuovo = join(rec.savePath, '..', NOME_NUOVO);
    expect(existsSync(nuovo)).toBe(true);

    await apriPannelloSu(app, shell, rec);
    const rinominata = shell.locator('#dl-panel .dl-row', { hasText: NOME_NUOVO });
    await expect(rinominata).toBeVisible({ timeout: 10000 });
    await sceltaDalPannello(app, rinominata, 'Rimetti il nome di prima');
    await expect.poll(() => existsSync(rec.savePath) && !existsSync(nuovo), { timeout: 10000 }).toBe(true);
    await expect(shell.locator('#dl-panel .dl-row', { hasText: 'Nome di prima rimesso: scan_00231.pdf' })).toBeVisible({ timeout: 10000 });
  } finally { await chiudi(); }
});

test('in chat, mentre Filo legge un lotto di file: la riga d\'attesa dice che legge i file e quanti ne ha letti', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-nomi-attesa-');
  for (let i = 1; i <= 3; i++) writeFileSync(join(dir, `scan_0023${i}.pdf`), pdfConTesto([`Documento numero ${i}`, 'Prova attesa']));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Ecco i nomi.' },
    ]);
    await modelloDeiNomi(app, { ritardoMs: 2500 });
    const page = await home(app);
    await chiedi(page, 'rinomina i file di quella cartella');
    await expect(page.getByText(/Leggo i file per dar loro un nome… \d di 3/)).toBeVisible({ timeout: 10000 });
    expect(await confirmText(page)).toBe('');
    expect(await page.locator('body').innerText()).not.toMatch(/Eseguo un.azione/);
    await expect.poll(() => confirmText(page), { timeout: 30000 }).toContain('Documento numero 1 Prova attesa.pdf');
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('col nome automatico acceso, il nome dato a mano mentre Filo legge ancora il file resta quello scelto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app, { ritardoMs: 4000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    return !!(s.nomiSensati && s.nomiSensati.scaricamenti);
  })).toBe(true);
  const { rec, chiudi } = await scarica('scan_00555.pdf', BOLLETTA, { shell, openTab, testServer });
  try {
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'scan_00555.pdf' }) });
    await voce.click({ button: 'right' });
    await menuDi(dl).scegli('Dai un nome sensato');
    const campo = dl.locator('.sn-rinomina-campo');
    await campo.fill('Luce marzo scelto da me');
    await campo.press('Enter');
    await expect(dl.locator('.sn-rinomina-esito-testo')).toHaveText('Rinominato: Luce marzo scelto da me.pdf', { timeout: 15000 });
    // Passato il tempo della lettura automatica, sul disco c'è ancora il nome scelto.
    await dl.waitForTimeout(6000);
    expect(existsSync(join(rec.savePath, '..', 'Luce marzo scelto da me.pdf'))).toBe(true);
    expect(existsSync(join(rec.savePath, '..', NOME_NUOVO))).toBe(false);
  } finally { await chiudi(); }
});

test('una scansione in bianco e nero e un PDF da 30 MB prendono un nome: dal tasto destro e dall\'elenco in chat', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-nomi-scansioni-');
  writeFileSync(join(dir, 'scan_00900.pdf'), pdfGrande(['Manuale lavatrice Bosch', 'Serie 6']));
  writeFileSync(join(dir, 'scan_00901.pdf'), scansioneBiancoNero());
  try {
    // Un file mostrato o un'azione ferma sulla conferma chiudono il turno (#1130): la frase va scritta insieme.
    await modelloFinto(app, [
      { text: 'Eccolo.', toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: join(dir, 'scan_00901.pdf'), etichetta: 'scan_00901.pdf' }) }] },
      { text: 'Ti ho preparato i nomi nuovi.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
    ]);
    await modelloDeiNomi(app);
    // La scansione arriva al modello come immagine: lì il nome lo legge dalla pagina.
    await app.evaluate(() => {
      const testo = globalThis.SN_PROVIDERS.completeWithFallback;
      globalThis.SN_PROVIDERS.completeWithFallback = async (o) => {
        const u = o.messages.find((m) => m.role === 'user');
        if (Array.isArray(u.content) && u.content.some((p) => p.type === 'image_url')) {
          return { text: 'Bolletta acqua aprile 2026', model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {} };
        }
        return testo(o);
      };
    });
    const page = await home(app);
    await chiedi(page, 'trova la scansione');
    const chip = page.locator('.dash-file-btn', { hasText: 'scan_00901.pdf' });
    await expect(chip).toBeVisible({ timeout: 15000 });
    await chip.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(page.locator('.sn-rinomina-campo')).toHaveValue('Bolletta acqua aprile 2026', { timeout: 20000 });
    await page.keyboard.press('Escape');

    await chiedi(page, 'rinomina i file in quella cartella con nomi che abbiano senso');
    await expect.poll(() => confirmText(page), { timeout: 30000 }).toContain('«scan_00900.pdf» → «Manuale lavatrice Bosch Serie 6.pdf»');
    expect(await confirmText(page)).toContain('«scan_00901.pdf» → «Bolletta acqua aprile 2026.pdf»');
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-action-btn', { hasText: 'Rinominati 2 file' })).toBeVisible({ timeout: 15000 });
    expect(readdirSync(dir).sort()).toEqual(['Bolletta acqua aprile 2026.pdf', 'Manuale lavatrice Bosch Serie 6.pdf']);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// Perché un file resta com'è: le stesse parole che usa il cestino. Un file nascosto non «sta fuori» dalla cartella personale.
test('in chat, un file nascosto della cartella personale non si rinomina, e il perché dice che è nascosto', async ({ app }) => {
  const dir = cartellaInCasa('filo-nomi-nascosto-');
  const nascosto = join(dir, '.scan_00231.pdf');
  writeFileSync(nascosto, BOLLETTA);
  const r = await app.evaluate((_e, p) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RINOMINA_FILE', percorsi: [p] }), nascosto);
  expect(r.executed).toBe(false);
  expect(r.output.saltati.map((x) => x.perche)).toEqual(['è un file nascosto o di un programma']);
  expect(existsSync(nascosto)).toBe(true);
});
