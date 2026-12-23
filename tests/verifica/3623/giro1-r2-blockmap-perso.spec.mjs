// #3623 giro 1, rilievo 2: la bozza doppia di v0.3.36 tiene l'unica copia della mappa dell'installer Windows, che né la
// metà Mac né la metà Linux ricostruiscono. Toglierla senza portarla sulla pagina pubblica la perde per sempre.

import { test, expect } from '@playwright/test';
import { esegui } from '../../../scripts/release-pagina.mjs';

const MAPPA = 'Filo-Setup.exe.blockmap';

test('r2 la mappa dell\'installer Windows non va persa con la bozza doppia', async () => {
  const bozza = { id: 2, tag: 'v0.3.36', bozza: true, file: ['Filo-Linux.AppImage', MAPPA] };
  const pubblica = { id: 1, tag: 'v0.3.36', bozza: false, file: ['Filo-Setup.exe', 'latest.yml'] };
  let pagine = [bozza, pubblica];
  const primaDelTaglio = [];
  const gh = (args) => {
    if (args.includes('DELETE') && args.some((a) => /releases\/2$/.test(a))) {
      pagine = pagine.filter((p) => p.id !== 2);
      return '';
    }
    if (args.includes('--paginate')) return pagine.map((p) => JSON.stringify(p)).join('\n');
    if (pagine.includes(bozza)) primaDelTaglio.push(args.join(' '));
    if (args.join(' ').includes('upload') && args.join(' ').includes(MAPPA)) pubblica.file.push(MAPPA);
    return '';
  };
  await esegui({ argv: ['--pubblicata', '--versione', 'v0.3.36', '--repo', 'a/b'], gh, attendi: async () => {} });
  const salvata = pubblica.file.includes(MAPPA) || primaDelTaglio.some((c) => c.includes('upload') && c.includes(MAPPA));
  expect(salvata || pagine.includes(bozza), 'la mappa stava solo sulla bozza tolta').toBe(true);
});
