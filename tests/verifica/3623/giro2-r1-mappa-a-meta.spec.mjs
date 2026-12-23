// Giro 2, rilievo 1: un caricamento caduto a metà lascia su GitHub un allegato «starter» con lo stesso nome (lo dice la sua
// documentazione, per il 502). La riparazione deve toglierlo e riprovare, non restare rossa per sempre.
import { test, expect } from '@playwright/test';
import { esegui } from '../../../scripts/release-pagina.mjs';

const MAPPA = 'Filo-Setup.exe.blockmap';
const no = (stderr) => { throw Object.assign(new Error('Command failed'), { stderr }); };

test('r1 la mappa caduta a metà si ricarica, e la bozza doppia si toglie', async () => {
  const pagine = [
    { id: 1, bozza: true, assets: [{ id: 51, name: MAPPA, state: 'uploaded' }] },
    { id: 2, bozza: false, assets: [{ id: 61, name: 'Filo-Setup.exe', state: 'uploaded' }] },
  ];
  let caduta = false;
  const gh = (args) => {
    const via = args.find((x) => /^(https:|repos\/)/.test(x));
    const filtro = args.includes('--jq') ? args[args.indexOf('--jq') + 1] : '';
    if (args.includes('DELETE')) {
      const id = Number(via.split('/').pop());
      if (via.includes('/assets/')) for (const p of pagine) p.assets = p.assets.filter((a) => a.id !== id);
      else pagine.splice(pagine.findIndex((p) => p.id === id), 1);
      return '';
    }
    if (args.includes('POST')) {
      const p = pagine.find((x) => x.id === 2);
      if (p.assets.some((a) => a.name === MAPPA)) no('gh: Validation Failed (HTTP 422)');
      p.assets.push({ id: 99, name: MAPPA, state: caduta ? 'uploaded' : 'starter' });
      if (!caduta) { caduta = true; no('gh: HTTP 502'); }
      return '99\n';
    }
    if (/\/releases\/assets\/\d+$/.test(via)) return null;
    const una = via.match(/\/releases\/(\d+)(\/assets.*)?$/);
    if (una) return pagine.find((p) => p.id === Number(una[1])).assets.filter((a) => filtro.includes(a.name)).map((a) => a.id).join('\n');
    return pagine.map((p) => JSON.stringify({
      id: p.id, tag: 'v0.3.36', bozza: p.bozza, file: p.assets.filter((a) => a.state === 'uploaded').map((a) => a.name),
    })).join('\n');
  };
  const id = await esegui({ argv: ['--pubblicata', '--versione', 'v0.3.36', '--repo', 'a/b'], gh, attendi: async () => {} })
    .catch((e) => e.message);
  expect(id).toBe(2);
  expect(pagine.map((p) => p.id)).toEqual([2]);
  expect(pagine[0].assets.filter((a) => a.name === MAPPA).map((a) => a.state)).toEqual(['uploaded']);
});
