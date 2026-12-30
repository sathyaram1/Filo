// «FIDATO E IN CODA» IN GESTIONE (#3140): sui feedback non fidati di una sessione locale dell'owner un gesto solo fa
// «Segna fidato» e poi «→ In coda». Se il secondo non va resta fidato e il messaggio dice che non è in coda e perché;
// sui feedback degli utenti il tasto non c'è. Come segna-fidato.spec.mjs: canale verso il main finto, pagina vera.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';

function pratica(over = {}) {
  return Object.assign({
    _id: 'sessione-3140',
    name: 'Le sessioni locali nascono non fidate',
    text: 'Testo scritto da una sessione locale.',
    seq: 3140, subSeq: 0,
    status: 'aligned', statusPublic: 'open',
    clientId: 'local:sessione-abc', senderProof: 'admin',
    createdAt: '2026-12-11T19:49:54Z',
    images: [],
  }, over);
}

async function apri(page, fbs, { updateErr = '' } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((cfg) => {
    window.__gesti = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fiducia_segna') { window.__gesti.push(msg); return { ok: true, fiducia: 'fidato' }; }
      if (t === 'feedback_update') {
        window.__gesti.push({ type: t, id: msg.id, status: msg.status, reviewDecision: msg.reviewDecision });
        return cfg.updateErr ? { ok: false, error: cfg.updateErr } : { ok: true };
      }
      return orig(msg);
    };
  }, { updateErr });
  await page.evaluate((list) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(list); window.__mgTest.setTab('inbox'); }, fbs);
}

test('un clic: fidato e in coda, coi due gesti di sempre nell’ordine', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const fb = pratica();
  await apri(page, [fb]);
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  const btn = page.locator('#mgFidatoInCodaBtn');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('🤝 Fidato e in coda');
  await expect(btn).toHaveAttribute('title', 'Segna fidato e mette in coda');
  // «→ In coda» resta; «Segna fidato» no: dai Ricevuti fa lo stesso gesto di questo tasto (#3225).
  await expect(page.locator('#mgAcceptBtn')).toBeVisible();
  await expect(page.locator('#mgFiduciaBtn')).toBeHidden();
  await page.locator('#mgOwnerBar').screenshot({ path: 'tests/.shots/fidato-e-in-coda-tasti.png' });
  const t0 = Date.now();
  await btn.click();
  await expect(page.locator('#mgToast')).toContainText('Da ora (#3140) è fidato, ed è nella Fila.');
  console.log(`[fidato-e-in-coda] dal clic al messaggio: ${Date.now() - t0} ms`);
  expect(await page.evaluate(() => window.__gesti)).toEqual([
    { type: 'fiducia_segna', feedbackId: fb._id },
    { type: 'feedback_update', id: fb._id, status: 'todo', reviewDecision: 'accepted' },
  ]);
  // È uscito dai Ricevuti ed è In coda.
  await expect(page.locator(`.mg-item[data-id="${fb._id}"]`)).toHaveCount(0);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(page.locator(`.mg-item[data-id="${fb._id}"]`)).toBeVisible();
});

test('se «In coda» fallisce resta fidato, e il messaggio dice che non è in coda e perché', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const fb = pratica();
  await apri(page, [fb], { updateErr: 'Il server non ha accettato il cambio di stato' });
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgActionMsg')).toContainText('È fidato (#3140), ma non è entrato nella Fila: Il server non ha accettato il cambio di stato. Riprova con «→ Fila».');
  await expect(page.locator('#mgFiduciaBtn')).toHaveAttribute('aria-pressed', 'true');
  // Ormai fidato, il gesto doppio non serve più: resta «→ In coda» per riprovare.
  await expect(page.locator('#mgFidatoInCodaBtn')).toHaveCount(0);
  await expect(page.locator('#mgAcceptBtn')).toBeEnabled();
  await page.locator('#mgOwnerBar').screenshot({ path: 'tests/.shots/fidato-e-in-coda-fallito.png' });
  await expect(page.locator(`.mg-item[data-id="${fb._id}"]`)).toBeVisible();
});

test('sui feedback degli utenti, e su un locale già fidato, il tasto e la voce del tasto destro non ci sono', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const utente = pratica({ _id: 'utente-1', seq: 3141, clientId: 'tester@esempio', senderProof: '' });
  // Un `local:` senza la prova del mittente è un utente che si dà quel nome.
  const finto = pratica({ _id: 'finto-1', seq: 3142, senderProof: '' });
  const fidato = pratica({ _id: 'fidato-1', seq: 3143, fiducia: 'fidato' });
  await apri(page, [pratica(), utente, finto, fidato]);
  // Il controllo: sul non fidato della sessione locale accanto c'è.
  await page.evaluate((x) => window.__mgTest.openDetail(x), pratica()._id);
  await expect(page.locator('#mgFidatoInCodaBtn')).toBeVisible();
  for (const id of ['utente-1', 'finto-1', 'fidato-1']) {
    await page.evaluate((x) => window.__mgTest.openDetail(x), id);
    await expect(page.locator('#mgAcceptBtn')).toBeVisible();
    await expect(page.locator('#mgFidatoInCodaBtn'), id).toHaveCount(0);
  }
  await page.locator('.mg-item[data-id="utente-1"]').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  expect((await menu.vociScritte()).join('\n')).not.toContain('Fidato e in coda');
});

// #3225: il server mette in coda già col «Segna fidato», e la pratica che lo chiedeva non lo chiede più dopo.
test('chi chiede la fiducia: un tasto solo, anche col tasto destro, e in Fila non dice più che aspetta il tuo sì', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  // Aperta da una routine (#3225.2): il gesto non dipende da chi l'ha aperta.
  const fb = pratica({
    clientId: 'routine:verifier', senderProof: 'server',
    status: 'design', statusReason: 'chiede_fiducia', fiducia: 'non_fidato',
    pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia', 'chiede_fiducia'] },
  });
  await apri(page, [fb]);
  await page.evaluate(() => {
    const prima = window.filo.message;
    window.filo.message = async (msg) => (msg && msg.type === 'fiducia_segna' ? (window.__gesti.push(msg), { ok: true, fiducia: 'fidato', inCoda: true }) : prima(msg));
  });
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  await expect(page.locator('#mgDetail')).toContainText('aspetta il tuo «Segna fidato»');
  await expect(page.locator('#mgFidatoInCodaBtn')).toBeVisible();
  await expect(page.locator('#mgFiduciaBtn')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/fidato-e-in-coda-routine.png' });
  await page.locator(`.mg-item[data-id="${fb._id}"]`).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const voci = (await menu.vociScritte()).join('\n');
  expect(voci).toContain('Fidato e in coda');
  expect(voci).not.toContain('Segna fidato');
  await page.keyboard.press('Escape');
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgToast')).toContainText('Da ora (#3140) è fidato, ed è nella Fila.');
  // Il server l'ha già messo in coda: nessun secondo gesto.
  expect(await page.evaluate(() => window.__gesti)).toEqual([{ type: 'fiducia_segna', feedbackId: fb._id }]);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await page.locator(`.mg-item[data-id="${fb._id}"]`).click();
  await expect(page.locator('#mgFiduciaBtn')).toHaveText('🤝 Fidato');
  await expect(page.locator('#mgDetail')).toContainText('niente giudici, l’hai segnato fidato tu.');
  await expect(page.locator('#mgDetail')).not.toContainText('aspetta il tuo «Segna fidato»');
  await expect(page.locator('#mgDetail')).not.toContainText('chiede di renderlo fidato');
  await page.screenshot({ path: 'tests/.shots/fidato-e-in-coda-3225-fila.png' });
});

// #3917: la fiducia mette in coda senza passare da «→ Fila», e il commento scritto sopra i tasti si perdeva.
const COMMENTO = 'Usa il blu, non il verde.';
const CHIEDE = { clientId: 'routine:verifier', senderProof: 'server', status: 'design', statusReason: 'chiede_fiducia', fiducia: 'non_fidato' };
async function conRisposte(page, fb, { fiducia = {}, commentoErr = '' } = {}) {
  await apri(page, [fb]);
  await page.evaluate((cfg) => {
    window.__scritti = [];
    const prima = window.filo.message;
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'fiducia_segna') { window.__scritti.push('fiducia'); return Object.assign({ ok: true, fiducia: 'fidato' }, cfg.fiducia); }
      if (msg && msg.type === 'feedback_update') { window.__scritti.push(msg.reviewComment); return cfg.commentoErr ? { ok: false, error: cfg.commentoErr } : { ok: true }; }
      return prima(msg);
    };
  }, { fiducia, commentoErr });
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  await page.locator('#mgAcceptComment').fill(COMMENTO);
}
const scritti = (page) => page.evaluate(() => window.__scritti);

for (const [nome, over, tasto] of [
  ['Fidato e in coda', CHIEDE, '#mgFidatoInCodaBtn'],
  ['Segna fidato', { clientId: 'tester@esempio', senderProof: '' }, '#mgFiduciaBtn'],
]) {
  test(`il commento scritto prima di «${nome}» si salva, e poi si legge nella pratica`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    const fb = pratica(over);
    await conRisposte(page, fb, { fiducia: { inCoda: true } });
    await page.locator(tasto).click();
    await expect(page.locator('#mgFiduciaBtn')).toHaveText('🤝 Fidato');
    expect(await scritti(page)).toEqual([COMMENTO, 'fiducia']);
    await expect(page.locator('#mgDetail')).toContainText(COMMENTO);
  });
}

test('se la pratica resta ferma il commento resta nella casella; se il commento non si salva, il gesto non parte', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await conRisposte(page, pratica(CHIEDE), { fiducia: { fiducia: 'non_fidato' } });
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgActionMsg')).toContainText('Resta non fidato');
  await expect(page.locator('#mgAcceptComment')).toHaveValue(COMMENTO);
  await conRisposte(page, pratica(CHIEDE), { commentoErr: 'Il testo è troppo lungo.' });
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgActionMsg')).toContainText('il commento non si è salvato. Il testo è troppo lungo.');
  await expect(page.locator('#mgAcceptComment')).toHaveValue(COMMENTO);
  expect(await scritti(page)).toEqual([COMMENTO]);
});

test('dal tasto destro sulla scheda fa la stessa cosa del tasto', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const fb = pratica();
  await apri(page, [fb]);
  await page.locator(`.mg-item[data-id="${fb._id}"]`).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/fidato-e-in-coda-menu.png' });
  await menu.scegli('Fidato e in coda');
  await expect(page.locator('#mgToast')).toContainText('Da ora (#3140) è fidato, ed è nella Fila.');
  expect(await page.evaluate(() => window.__gesti)).toEqual([
    { type: 'fiducia_segna', feedbackId: fb._id },
    { type: 'feedback_update', id: fb._id, status: 'todo', reviewDecision: 'accepted' },
  ]);
});
