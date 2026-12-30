// Verifica #2124: il giro intero di una scelta visiva. Il JSON coi percorsi delle schermate passa dagli strumenti veri
// (cifratura vera con una chiave di prova, deposito finto), e la Gestione mostra all'owner proprio quelle schermate.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { esegui } from '../../../scripts/domanda.mjs';
import { deliver } from '../../../scripts/routine-channel.mjs';
import { leggiDomandeDaFile } from '../../../scripts/lib/dispatch-stato.mjs';
import { moduloAllegati } from '../../../scripts/lib/prova-allegata.mjs';

const req = createRequire(import.meta.url);
const IMG = req('../../../src/shared/feedbackImage.js');
const D = () => globalThis.SN_DOMANDE;

async function chiavi() {
  const p = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const b64 = (ab) => Buffer.from(new Uint8Array(ab)).toString('base64');
  return {
    pub: b64(await crypto.subtle.exportKey('raw', p.publicKey)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    priv: b64(await crypto.subtle.exportKey('pkcs8', p.privateKey)),
  };
}

const opzione = (testo, tipo, bozza) => ({ testo, pro: `Il pro di ${testo}.`, contro: `Il contro di ${testo}.`, azione: { tipo, feedbackId: 'fb1' }, bozza });

test('dal file della domanda alla scelta dell’owner, con le schermate vere', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());

  // Due schermate vere, diverse.
  const dir = cartellaTemporanea('filo-verifica-2124-');
  const file = [join(dir, 'chiara.png'), join(dir, 'scura con spazio.PNG')];
  writeFileSync(file[0], await page.screenshot());
  await page.evaluate(() => { document.documentElement.style.filter = 'invert(1)'; });
  writeFileSync(file[1], await page.screenshot());
  await page.evaluate(() => { document.documentElement.style.filter = ''; });

  const k = await chiavi();
  moduloAllegati();
  globalThis.SN_FEEDBACK_PUBKEY = k.pub;
  const deposito = new Map();
  const veraFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    const u = String(url);
    if (!u.startsWith('https://firebasestorage.googleapis.com/')) return veraFetch(url, o);
    const nome = new URL(u).searchParams.get('name');
    const token = randomUUID();
    deposito.set(nome, new Uint8Array(await o.body.arrayBuffer()));
    return new Response(JSON.stringify({ name: nome, downloadTokens: token }), { status: 200 });
  };
  const apriDalDeposito = async (link) => {
    const nome = decodeURIComponent(new URL(link).pathname.split('/o/')[1]);
    const byte = await globalThis.SN_FEEDBACK_CRYPTO.decryptBytes(deposito.get(nome), k.priv);
    return byte;
  };

  try {
    const json = join(dir, 'domanda.json');
    const domanda = {
      titolo: 'Barra chiara o scura?', priorita: 'importante', problema: 'Scegli quale tenere.', blocca: true,
      opzioni: [opzione('Chiara', 'riprendi', file[0]), opzione('Scura', 'archivia', file[1])],
      consiglio: { opzione: 0, perche: 'Si legge meglio.' },
    };
    writeFileSync(json, JSON.stringify(domanda));

    // Strada 1: domanda.mjs chiedi, col caricamento vero.
    const mandate = [];
    const errori = [];
    const codice = await esegui(['chiedi', json], {
      biglietto: async () => '', bigliettoLocale: async () => '', credenziale: async () => ({ tipo: 'admin' }),
      scrivi: () => {}, errore: (s) => errori.push(s), chiama: async (d) => { mandate.push(d); return { id: 'D-1', fiducia: 'fidato' }; },
    });
    expect(codice, errori.join('\n')).toBe(0);

    // Strada 2: il rilievo col «?» di una verifica.
    const { blocca: _via, ...senzaBlocca } = domanda;
    writeFileSync(json, JSON.stringify(senzaBlocca));
    const lette = await leggiDomandeDaFile(json, { elenco: true });
    expect(lette.ok, lette.errore).toBe(true);
    const corpi = [];
    const r = await deliver('b'.repeat(43), 'verdict', { findings: [{ text: 'x', level: 2, sede: 'i', decision: true, domanda: lette.domande[0] }] }, {
      base: 'http://127.0.0.1:9', attempts: 1,
      fetchImpl: async (_u, q) => { corpi.push(JSON.parse(q.body)); const t = JSON.stringify({ ok: true }); return { ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t) }; },
    });
    expect(r.outcome).toBe('ok');
    const corpo = corpi[0].data.findings ? corpi[0].data : corpi[0].data.data;

    for (const q of [mandate[0].domanda, corpo.findings[0].domanda]) {
      // Come la controlla il server.
      const v = D().validaDomanda(q, { conOrigine: false });
      expect(v.ok, v.dettaglio).toBe(true);
      expect(JSON.stringify(q)).not.toContain(dir);
      for (let i = 0; i < 2; i++) expect(Buffer.from(await apriDalDeposito(q.opzioni[i].bozza)).equals(readFileSync(file[i]))).toBe(true);
    }
    // Nel deposito niente in chiaro.
    for (const b of deposito.values()) expect(Buffer.from(b).includes(Buffer.from('IHDR'))).toBe(false);

    // La Gestione: le stesse schermate, ognuna nella sua opzione.
    const arrivata = mandate[0].domanda;
    const dati = {};
    for (const o of arrivata.opzioni) dati[o.bozza] = IMG.bytesToDataUrl(await apriDalDeposito(o.bozza));
    await page.evaluate((m) => {
      const orig = window.filo.message.bind(window.filo);
      window.filo.message = async (msg) => (msg && msg.type === 'feedback_decrypt_image' ? (m[msg.url] ? { ok: true, dataUrl: m[msg.url] } : { ok: false, error: 'no' }) : orig(msg));
    }, dati);
    await page.evaluate((d) => window.__mgTest.setDomande([d], { riferimenti: { fb1: { num: '#1', priorita: 1, stato: 'design', motivo: 'decisione' } } }), {
      ...arrivata, id: 'D-1', numero: 1, stato: 'aperta', fiducia: 'fidato', conversazione: [], creataIl: Date.now(), modificataIl: Date.now(),
    });
    await page.locator('.mg-sezione[data-sezione="domande"]').click();
    await page.locator('#mgDomandeLista .mg-domanda[data-id="D-1"]').click();
    const dq = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-1"]');
    for (let i = 0; i < 2; i++) {
      const o = dq.locator(`.mg-dq-opzione[data-indice="${i}"]`);
      await expect(o.locator('img')).toHaveJSProperty('src', dati[arrivata.opzioni[i].bozza]);
      await expect.poll(() => o.locator('img').evaluate((e) => e.naturalWidth)).toBeGreaterThan(300);
      await expect(o.locator('button.mg-dq-azione')).toBeEnabled();
    }
    if (process.env.FILO_VERIFICA_SHOT) await page.screenshot({ path: process.env.FILO_VERIFICA_SHOT });
  } finally { globalThis.fetch = veraFetch; }
});
