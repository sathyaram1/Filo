// #2120, giro 3: esplorazione, da togliere prima della critica.
import { test, expect } from '@playwright/test';
import { avvia, calma, carte, vive, U } from './banco.mjs';

const dillo = (t, x) => console.log(`## ${t}:`, JSON.stringify(x));

for (const piattaforma of ['win32', 'linux', 'darwin']) {
  test(`giro completo ${piattaforma}`, async () => {
    const { u, mondo, ricordo, registro } = await avvia({ piattaforma });
    dillo('scaricata', [u.scaricate, vive()]);
    mondo.ritirate = ['0.3.12'];
    await u.giro();
    dillo('ritirata', [u.scaricate, vive(), carte.filter((n) => !n.dismissed).map((n) => n.text), ricordo()?.versione]);
    dillo('chat', await U.aggiornaDaChat());
    await calma();
    dillo('riavvia', [registro.lanciati.length, u.installate]);
    mondo.ritirate = [];
    await u.giro();
    dillo('rimessa', [u.scaricate, vive(), ricordo()?.versione]);
    mondo.ritirate = null;
    await u.giro();
    dillo('illeggibile', [vive(), ricordo()?.versione]);
  });
  test(`ha la ritirata ${piattaforma}`, async () => {
    const { u, mondo } = await avvia({ piattaforma, inUso: '0.3.12', ritirate: ['0.3.12'] });
    dillo('avviso', [u.scaricate, carte.map((n) => n.text)]);
    dillo('chat', await U.aggiornaDaChat());
    mondo.ultima = '0.3.13'; mondo.suGitHub.unshift('0.3.13'); mondo.ancorate.unshift('0.3.13');
    await u.giro();
    dillo('correzione', [u.scaricate, vive()]);
    dillo('chat2', await U.aggiornaDaChat({ riavvio: false }));
    mondo.ritirate = ['0.3.13', '0.3.12'];
    await u.giro();
    dillo('ritirata anche la correzione', [vive()]);
    dillo('chat3', await U.aggiornaDaChat());
  });
}

test('spento: chat aggiornati con ritirata', async () => {
  const { u, mondo } = await avvia({ automatici: false, ritirate: ['0.3.12'] });
  dillo('carte', [vive(), u.scaricate]);
  dillo('chat', await U.aggiornaDaChat());
  await calma();
  dillo('dopo', [vive(), u.scaricate]);
  mondo.ritirate = ['0.3.12', '0.3.11'];
  await u.giro();
  dillo('tutte ritirate', [vive()]);
  dillo('installa', await U.installaAggiornamento());
  dillo('annulla', await U.annullaInstallazione());
  dillo('chat', await U.aggiornaDaChat());
  expect(vive()).toEqual([]);
});

test('ritirata mentre si scarica da solo, poi la sostituta', async () => {
  const { u, mondo } = await avvia({ automatici: true, ultima: '0.3.11' });
  mondo.ultima = '0.3.12';
  const orig = u.doDownloadUpdate.bind(u);
  u.doDownloadUpdate = async (o) => { u.doDownloadUpdate = orig; mondo.ritirate = ['0.3.12']; await U.aggiornaRitirate(); return orig(o); };
  await u.giro();
  dillo('durante', [u.scaricate, vive(), (await U.statoAggiornamento()).fase]);
  await u.giro();
  dillo('giro dopo', [u.scaricate, vive()]);
  await U.primaDellaChiusura();
});
