// Esplorazione, da cancellare: la forma dei primi cluster che Chromium scrive per lo schermo col microfono.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { premiNellaBarra } from '../../helpers/barra.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

function vint(b, o, marca) {
  let len = 1;
  while (len <= 8 && !(b[o] & (0x80 >> (len - 1)))) len++;
  let v = marca ? b[o] : b[o] & (0xff >> len);
  let ign = v === (0xff >> len);
  for (let i = 1; i < len; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 0xff) ign = false; }
  return { v, len, ign: !marca && ign };
}
function forma(b) {
  const out = [];
  let o = 0;
  const h = vint(b, 0, true); const m = vint(b, h.len, false); o = h.len + m.len + m.v;
  const s = vint(b, o, true); const sm = vint(b, o + s.len, false); o += s.len + sm.len;
  let cl = null;
  while (o < b.length && out.length < 6) {
    const i = vint(b, o, true); const mm = vint(b, o + i.len, false);
    const d = o + i.len + mm.len;
    if (i.v === 0x1f43b675) { cl = { ignota: mm.ign, blocchi: [] }; out.push(cl); o = mm.ign ? d : d; continue; }
    if (i.v === 0xa3 && cl) { const t = vint(b, d, false); cl.blocchi.push(`${t.v}@${b.readInt16BE(d + t.len)}`); }
    o = mm.ign ? d : d + mm.v;
  }
  return out.map((c) => `${c.ignota ? 'ignota' : 'nota'}: ${c.blocchi.slice(0, 12).join(' ')}${c.blocchi.length > 12 ? ` …(${c.blocchi.length})` : ''}`);
}

test('primo fotogramma in ritardo', async ({ app }) => {
  const r = await app.evaluate(async ({ BrowserWindow }) => {
    const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, partition: 'prova-ritardo' } });
    w.webContents.session.setPermissionRequestHandler((_wc, _p, cb) => cb(true));
    w.webContents.session.setPermissionCheckHandler(() => true);
    try {
      await w.loadURL('file:///tmp/claude-0/-home-user-Filo/aa5d2f31-ab89-584b-847e-eff19a2c50ec/scratchpad/vuota.html');
      return await w.webContents.executeJavaScript(`(async () => {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        const c = document.createElement('canvas'); c.width = 320; c.height = 240; document.body.appendChild(c);
        const g = c.getContext('2d');
        const v = c.captureStream(30);
        const s = new MediaStream([...v.getVideoTracks(), ...mic.getAudioTracks()]);
        const rec = new MediaRecorder(s, { mimeType: 'video/webm;codecs=vp8,opus' });
        const parti = [];
        rec.ondataavailable = (e) => parti.push(e.data);
        rec.start(250);
        await new Promise((ok) => setTimeout(ok, 1500));
        let n = 0; const t = setInterval(() => { g.fillStyle = n++ % 2 ? 'red' : 'blue'; g.fillRect(0, 0, 320, 240); }, 33);
        await new Promise((ok) => setTimeout(ok, 2000));
        clearInterval(t);
        const fine = new Promise((ok) => { rec.onstop = ok; });
        rec.stop(); await fine;
        const b = new Uint8Array(await new Blob(parti).arrayBuffer());
        let bin = ''; for (const x of b) bin += String.fromCharCode(x);
        return btoa(bin);
      })().catch((e) => 'ERR ' + e.name + ' ' + e.message)`, true);
    } catch (e) { return 'ERRMAIN ' + (e && e.message ? e.message : JSON.stringify(e)); } finally { w.destroy(); }
  });
  if (r.startsWith("ERR")) console.log("[ritardo] " + r);
  const b = Buffer.from(r, "base64");
  console.log(`[ritardo] ${b.length} byte\n  ${forma(b).join('\n  ')}`);
  const { writeFileSync } = await import('node:fs');
  writeFileSync('/tmp/claude-0/-home-user-Filo/aa5d2f31-ab89-584b-847e-eff19a2c50ec/scratchpad/ritardo.webm', b);
});

test('forma dei cluster', async ({ app }) => {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require; const p = rq('node:path');
    globalThis.__reg = rq(p.join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
  });
  await premiNellaBarra(app, 'registra');
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!p; }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await p.waitForTimeout(4_000);
  await p.locator('#ferma').click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  const dir = (await app.evaluate(() => globalThis.__reg._perProve.stato())).dir;
  for (const s of ['schermo', 'telecamera', 'microfono']) {
    try { console.log(`[forma] ${s}:\n  ${forma(readFileSync(join(dir, `${s}.webm`))).join('\n  ')}`); } catch (e) { console.log(`[forma] ${s}: ${e.message}`); }
  }
});
