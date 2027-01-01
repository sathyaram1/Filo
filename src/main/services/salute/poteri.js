// Una richiesta di Windows sola per tutto il giro (#4269): il processo con i poteri parte con i suoi passi già scritti, si
// collega a una pipe di Filo e ne fa uno alla volta, quando Filo lo chiama per id. Il copione sta in poteriScript.js.
// Regole: patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md. Prove: tests/unit/salutePoteri.test.mjs.
'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { copione, innesco, PS_LANCIO } = require('./poteriScript');
const { leggiUscita } = require('../uscitaScript');

// La richiesta di Windows sparisce da sola dopo un paio di minuti: oltre, vale un no.
const ATTESA_SI_MS = 4 * 60 * 1000;
const RIGA_MAX = 256 * 1024;

const indirizzo = (pipe) => (process.platform === 'win32' ? `\\\\.\\pipe\\${pipe}` : path.join(os.tmpdir(), `CoreFxPipe_${pipe}`));

async function chiediAWindows(comando) {
  const terminale = require('../terminal');
  const r = await terminale.runCommand(PS_LANCIO, {
    shell: terminale.resolveShell('powershell'), env: { ...process.env, FILO_SIS_INNESCO: Buffer.from(comando, 'utf16le').toString('base64') }, timeoutMs: ATTESA_SI_MS, preludio: false,
  });
  const u = leggiUscita(r.stdout);
  return u.primo('lanciato') === '1' ? '' : u.primo('errore') || 'poteri';
}

// I programmi installati per un account solo li toglie lo stesso copione, lanciato come l'utente.
function senzaPoteri(comando) {
  const ps = path.join(process.env.SystemRoot || process.env.windir || '', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((ok) => {
    const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(comando, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' });
    p.once('error', () => ok('poteri'));
    p.once('spawn', () => ok(''));
  });
}

/**
 * Chiede il permesso e tiene aperto il processo. `voci`: tutte quelle che potrà mai fare. → { ok, passo(chi, ms), chiudi() }
 * oppure { ok: false, causa }. `passo` torna sempre, allo scadere con «occupato»: di chi tace non si sa se sta scrivendo.
 */
async function apri(voci, { mio = false, lancia = mio ? senzaPoteri : chiediAWindows, attesaMs = ATTESA_SI_MS } = {}) {
  const pipe = `filo-salute-${crypto.randomUUID()}`;
  const segno = crypto.randomUUID();
  const testo = Buffer.from(copione({ voci, pipe, segno, mio }), 'utf8');
  const file = path.join(os.tmpdir(), `${pipe}.ps1`);
  let presa = null;
  let arrivato = () => {};
  const attese = new Map();
  let n = 0;
  const chiudiAttese = () => { for (const fine of attese.values()) fine({ ok: false, causa: 'poteri' }); attese.clear(); };
  const server = net.createServer((s) => {
    let resto = '';
    let suo = false;
    s.setEncoding('utf8');
    s.on('error', () => {});
    s.on('data', (d) => {
      resto += d;
      if (resto.length > RIGA_MAX) { s.destroy(); return; }
      for (let i; (i = resto.indexOf('\n')) >= 0; resto = resto.slice(i + 1)) {
        let m;
        try { m = JSON.parse(resto.slice(0, i).replace(/^\ufeff/, '')); } catch (_) { continue; }
        if (!m || typeof m !== 'object') continue;
        if (!suo) {
          // Il segno sta solo nel copione: chi si collega senza saperlo non è il processo lanciato da qui.
          if (presa || m.pronto !== segno) { s.destroy(); return; }
          suo = true;
          presa = s;
          arrivato('');
        } else if (attese.has(m.n)) { const fine = attese.get(m.n); attese.delete(m.n); fine(m); }
      }
    });
    s.on('close', () => { if (suo) { presa = null; chiudiAttese(); } });
  });
  const chiudi = () => { try { if (presa) { presa.write(`${JSON.stringify({ fai: 'basta' })}\n`); presa.end(); } } catch (_) { /* già chiusa */ } server.close(); };
  try {
    await new Promise((ok, no) => { server.once('error', no); server.listen(indirizzo(pipe), ok); });
    await fsp.writeFile(file, testo, { flag: 'wx', mode: 0o600 });
    let t;
    const collegato = new Promise((ok) => { arrivato = ok; t = setTimeout(() => ok('poteri'), attesaMs); });
    const lanciato = Promise.resolve(lancia(innesco(file, crypto.createHash('sha256').update(testo).digest('hex').toUpperCase())));
    const causa = (await Promise.race([collegato, lanciato.then((c) => c || collegato, () => 'poteri')])) || '';
    clearTimeout(t);
    if (causa) { chiudi(); return { ok: false, causa }; }
  } catch (e) {
    console.warn('[Filo] salute, permesso non chiesto:', e?.message || e);
    chiudi();
    return { ok: false, causa: 'poteri' };
  } finally { fsp.rm(file, { force: true }).catch(() => {}); }
  return {
    ok: true,
    chiudi,
    passo({ fai, id = '' }, ms) {
      if (!presa) return Promise.resolve({ ok: false, causa: 'poteri' });
      const mio = ++n;
      return new Promise((fine) => {
        const t = setTimeout(() => { attese.delete(mio); fine({ ok: false, causa: 'occupato' }); }, ms);
        attese.set(mio, (r) => { clearTimeout(t); fine(r); });
        presa.write(`${JSON.stringify({ n: mio, fai, id })}\n`);
      });
    },
  };
}

module.exports = { apri, scripts: require('./poteriScript').scripts };
