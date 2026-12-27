// Esplorazione: lo stesso giro largo di Gestione sul ramo e su main, con tutto ciò che si vede e si chiede al main
// scritto in un file per lato. Il confronto si fa fuori.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const RAMO = existsSync('src/pages/manage/manageRicerca.js');
const FUORI = process.env.FILO_CONFRONTO || '/tmp/claude-0/-home-user-Filo/1bbd417a-95cc-584e-8911-7db1a2e2e102/scratchpad/confronto';

const giudici = (classe) => ['uno', 'due', 'tre', 'quattro'].map((g) => ({ judge: g, model: `m/${g}`, class: classe, reasoning: `Parere **${g}** su <b>questo</b>` }));
const PIPE = (classe, action = 'human_review') => ({ action, stage: 'l2', l2Class: classe, expectedJudges: 4, l1Category: 'ok', filoSummary: 'Riassunto <i>x</i>', verdicts: giudici(classe), decidedAt: '2026-10-02T10:01:00Z' });
const BASE = { images: [], subSeq: 0, statusPublic: 'open', senderProof: 'admin', clientId: 'owner:me' };
const STATI = ['unlabeled', 'suspicious_file', 'attack', 'spam', 'design', 'aligned', 'todo', 'working', 'revision_capability', 'revision_security', 'done', 'archived', 'attack_confirmed', 'spam_confirmed'];
function lista() {
  const out = [];
  let n = 100;
  for (const s of STATI) for (let k = 0; k < 3; k++) {
    n++;
    const chiuso = ['done', 'archived'].includes(s);
    out.push({ ...BASE, _id: `f${n}`, seq: n, name: k === 2 ? `😀 <img src=x onerror=alert(1)> ${'lungo '.repeat(30)}` : `Pratica ${n}`,
      text: `Testo di ${n} <script>1</script>\n\n**grassetto** vedi #101`, status: s, createdAt: `2026-10-0${1 + (n % 9)}T0${n % 8}:00:00Z`, updatedAt: `2026-10-1${n % 9}T00:00:00Z`,
      clientId: k === 0 ? 'owner:me' : k === 1 ? 'tester@example.com' : 'worker:abc', senderProof: k === 1 ? 'user' : 'admin', priority: k + 1,
      statusPublic: chiuso ? 'closed' : 'open', starred: k === 1,
      ...(k !== 2 ? { pipeline: PIPE(s === 'attack' ? 'attack' : s === 'spam' ? 'spam' : 'aligned') } : {}),
      ...(k === 0 ? { fiducia: { at: 1, by: 'owner' } } : {}),
      ...(s === 'design' ? { statusReason: ['clarify', 'l5', 'l4'][k], ...(k === 0 ? { domandeAperte: ['D-3'] } : {}) } : {}),
      ...(s === 'todo' && k === 1 ? { waitsFor: [{ id: 'f101', num: '101' }, { id: 'fuori', num: '900' }] } : {}),
      ...(s === 'todo' && k === 0 ? { domandeBloccanti: ['D-3'] } : {}),
      ...(s === 'done' ? { resolvedInVersion: k ? '0.1.1' : '9.9.9', userNote: 'Grazie, ora va.' } : {}),
      ...(s === 'working' ? { branch: `worker/f${n}`, notes: 'Nota\n- uno\n- due' } : {}),
      ...(s === 'archived' && k === 0 ? { name: 'Fuso', resolvedInVersion: '0.1.0' } : {}),
      ...(k === 1 && s === 'todo' ? { localOnly: { at: 1, by: 'owner' } } : {}),
    });
  }
  return out;
}

const STATO = () => {
  const vis = (el) => !!el && !el.closest('[hidden]') && el.getClientRects().length > 0;
  const pulisci = (h) => h.replace(/\s+/g, ' ');
  const pezzi = {};
  for (const id of ['mgSezioni', 'mgTabs', 'mgListHeadRow', 'mgSearchBar', 'mgList', 'mgListEmpty', 'mgArchiveFilter', 'mgLivelliFiltro', 'mgFiduciaFiltro', 'mgReevalBar', 'mgAlignedBar', 'mgDetail', 'mgDetailEmpty', 'mgOwnerBar', 'mgManage', 'mgActions', 'mgSide', 'mgSideBody', 'mgManageMsg']) {
    const el = document.getElementById(id);
    pezzi[id] = el ? `${vis(el) ? 'V' : '-'} ${pulisci(el.outerHTML)}` : 'manca';
  }
  pezzi.menu = [...document.body.children].filter((e) => /menu/i.test(e.className || '')).map((e) => pulisci(e.outerHTML)).join('');
  pezzi.toast = [...document.querySelectorAll('[class*=toast]')].map((e) => pulisci(e.outerHTML)).join('');
  pezzi.fuoco = document.activeElement ? `${document.activeElement.tagName}#${document.activeElement.id}` : '';
  const m = window.__messaggi.splice(0);
  return { pezzi, messaggi: m };
};

test('r0: giro largo di Gestione', async ({ openTab }) => {
  test.setTimeout(900000);
  const page = await openTab(MANAGE);
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errori.push(`console: ${m.text()}`); });
  await page.addInitScript(() => {
    window.__ascolti = [];
    const orig = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (t, f, o) {
      const nome = this === window ? 'window' : this === document ? 'document' : this instanceof Element ? `${this.tagName}#${this.id}.${this.className}` : null;
      if (nome && !window.__ascoltiFermi) window.__ascolti.push(`${nome} ${t} ${typeof o === 'object' ? JSON.stringify(o) : o || ''}`);
      return orig.call(this, t, f, o);
    };
  });
  await page.reload();
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  const ascolti = await page.evaluate(() => { window.__ascoltiFermi = true; return window.__ascolti; });
  await page.evaluate(() => {
    window.__messaggi = [];
    const orig = window.filo.message.bind(window.filo);
    window.__rifiuta = false;
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      window.__messaggi.push(JSON.stringify(msg).replace(/"jobId":"[^"]*"/, '"jobId":"J"').replace(/"(at|adesso|now)":\d+/g, '"$1":0'));
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (/^(feedback_update|fiducia_segna|feedback_)/.test(t || '')) return window.__rifiuta ? { ok: false, error: 'rifiutato dalla prova' } : { ok: true };
      if (t === 'manage_search_classify') return { ok: false, code: 'NO_MODEL_FOR_ACTION', error: 'NO_MODEL_FOR_ACTION' };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 864e5 };
      if (t === 'llm_call' || t === 'manage_search') return { ok: false, error: 'no' };
      return orig(msg);
    };
  });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setReleasedVersion('0.3.0'); window.__mgTest.setData(l); window.__mgTest.finisciRighe(); }, lista());
  const passi = [];
  const scatta = async (nome) => {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
    await page.evaluate(() => window.__mgTest.finisciRighe());
    passi.push({ nome, ...(await page.evaluate(STATO)) });
  };
  await scatta('avvio');
  const mostra = async (tab) => { await page.evaluate((t) => window.__mgTest.setTab(t), tab); await scatta(`scheda ${tab}`); };
  for (const tab of ['inbox', 'queue', 'waiting', 'resolved', 'archived']) {
    await mostra(tab);
    const ids = await page.evaluate(() => [...document.querySelectorAll('#mgList .mg-item')].map((e) => e.dataset.id));
    for (const id of ids) {
      await mostra(tab);
      const riga = page.locator(`#mgList .mg-item[data-id="${id}"]`);
      if (!(await riga.count())) continue;
      await riga.scrollIntoViewIfNeeded();
      await riga.click({ position: { x: 20, y: 8 } });
      await scatta(`${tab}/${id} aperto`);
      if (await page.evaluate(() => document.querySelector('.mg-tab--active')?.dataset.tab) !== tab) await mostra(tab);
      if (!(await riga.count())) continue;
      await riga.click({ button: 'right', position: { x: 20, y: 8 } });
      await scatta(`${tab}/${id} tasto destro`);
      await page.keyboard.press('Escape');
      // Ogni tasto della barra e delle forme, uno alla volta, senza scrivere niente di definitivo.
      const tasti = await page.evaluate(() => [...document.querySelectorAll('#mgOwnerBar button, #mgForme button, #mgForme [role=button], #mgActionsRow button')].filter((b) => b.getClientRects().length && !b.disabled).length);
      for (let i = 0; i < tasti; i++) {
        const nome = await page.evaluate(({ k, dove }) => {
          window.__mgTest.setData(window.__dati || (window.__dati = null) || dove);
          return k;
        }, { k: i, dove: lista() });
        await page.evaluate((x) => window.__mgTest.openDetail(x), id);
        const testo = await page.evaluate((k) => {
          const b = [...document.querySelectorAll('#mgOwnerBar button, #mgForme button, #mgForme [role=button], #mgActionsRow button')].filter((e) => e.getClientRects().length && !e.disabled)[k];
          if (!b) return null;
          b.click();
          return b.id || b.textContent;
        }, nome);
        await scatta(`${tab}/${id} tasto ${i} ${testo}`);
      }
      await page.evaluate((l) => window.__mgTest.setData(l), lista());
    }
  }
  // Rifiuti del main.
  await page.evaluate(() => { window.__rifiuta = true; });
  await mostra('inbox');
  await page.locator('#mgList .mg-dot').first().click();
  await scatta('priorità rifiutata');
  await page.evaluate(() => { window.__rifiuta = false; });
  await page.locator('#mgList .mg-dot').first().click();
  await scatta('priorità scritta');
  // Ordine, dal glifo e dal tasto destro.
  await page.locator('#mgSortBtn').click(); await scatta('menu ordine');
  const voci = await page.locator('[role=menuitemradio], .mg-sort-opt').count();
  await page.keyboard.press('Escape');
  for (let i = 0; i < voci; i++) {
    await page.locator('#mgListHeadRow').click({ button: 'right', position: { x: 10, y: 5 } });
    await page.locator('[role=menuitemradio], .mg-sort-opt').nth(i).click();
    await scatta(`ordine ${i}`);
  }
  // Filtri.
  const filtri = await page.locator('#mgLivelliFiltro button, #mgFiduciaFiltro button, #mgFiduciaFiltro input, #mgLivelliFiltro input').count();
  for (let i = 0; i < filtri; i++) for (const v of ['acceso', 'spento']) {
    await page.evaluate((k) => document.querySelectorAll('#mgLivelliFiltro button, #mgFiduciaFiltro button, #mgFiduciaFiltro input, #mgLivelliFiltro input')[k]?.click(), i);
    await scatta(`filtro ${i} ${v}`);
  }
  await mostra('archived');
  const arch = await page.locator('#mgArchiveFilter button, #mgArchiveFilter input').count();
  for (let i = 0; i < arch; i++) for (const v of ['acceso', 'spento']) {
    await page.evaluate((k) => document.querySelectorAll('#mgArchiveFilter button, #mgArchiveFilter input')[k]?.click(), i);
    await scatta(`archivio ${i} ${v}`);
  }
  // Ricerca.
  await mostra('inbox');
  await page.locator('#mgSearchToggle').click(); await scatta('ricerca aperta');
  for (const q of ['', '   ', 'pratica 107', '#110', '<b>', 'niente di niente zz', '😀', 'x'.repeat(5000)]) {
    await page.locator('#mgSearchInput').fill(q);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await scatta(`ricerca ${q.slice(0, 20)}`);
  }
  await page.locator('#mgSearchInput').fill('pratica');
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  if (await page.locator('#mgList .mg-item').count()) { await page.locator('#mgList .mg-item').first().click(); await scatta('risultato aperto'); }
  await page.keyboard.press('Escape'); await scatta('ricerca chiusa');
  // Blocchi e barre.
  for (const s of ['#mgReevalBar button', '#mgAlignedBar button', '#mgFidatiBar button']) {
    const k = await page.locator(s).count();
    for (let i = 0; i < k; i++) { await page.evaluate(({ s: q, i: j }) => document.querySelectorAll(q)[j]?.click(), { s, i }); await page.waitForTimeout(300); await scatta(`${s} ${i}`); }
  }
  // Nessun dato, stato illeggibile, caricamento fallito.
  await page.evaluate(() => window.__mgTest.setData([])); await scatta('vuoto');
  await page.evaluate((l) => window.__mgTest.setData(l.map((f) => ({ ...f, status: { enc: 'x' } }))), lista()); await scatta('illeggibile');
  await page.evaluate(() => window.__mgTest.simulaCaricamentoFallito()); await scatta('fallito');
  await page.evaluate(() => { window.__mgTest.setData([]); });
  for (const h of ['#rivaluta', '#feedback=101', '#domanda=D-3', '#automation', '#feedback=999']) {
    await page.evaluate(({ l, x }) => { window.__mgTest.setData(l); location.hash = x; }, { l: lista(), x: h });
    await page.waitForTimeout(200); await scatta(`indirizzo ${h}`);
  }
  for (const t of ['log', 'fbstats', 'automation', 'crediti', 'domande']) { await page.evaluate((x) => window.__mgTest.setTab(x), t); await page.waitForTimeout(400); await scatta(`altra scheda ${t}`); }
  mkdirSync(FUORI, { recursive: true });
  writeFileSync(`${FUORI}/${RAMO ? 'ramo' : 'main'}.json`, JSON.stringify({ ascolti, passi, errori }, null, 1));
  expect(passi.length).toBeGreaterThan(50);
});
