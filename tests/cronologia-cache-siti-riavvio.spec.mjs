// Dopo un riavvio, cancellare pagine e schede chiuse toglie ancora dalla cache le copie dei loro siti e di ciò che
// hanno preso da altri indirizzi (#1810.1): la pagina rimasta solo fra le visite, la scheda chiusa, il sito fidato.

import { expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { test } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, rmSync } from 'node:fs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import {
  serverContato, conti, visita, naviga, privacy, registrabile, cancellaPagine, togliSchedeChiuse,
} from './helpers/cacheContata.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function lancia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '--host-resolver-rules=MAP sito-pubblico.test 127.0.0.1', '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await expect.poll(() => app.evaluate(() => !!globalThis.SN_IL_FILO && !!globalThis.SN_CACHE_SITI), { timeout: 30_000 }).toBe(true);
  return { app, shell };
}

// Esci, come dal menu: l'uscita che chiude Filo per bene.
async function esci(app) {
  const uscita = new Promise((r) => app.process().once('exit', r));
  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {});
  await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
  await chiudiApp(app);
}

// Un avvio dopo l'altro sulla stessa cartella dei dati, che alla fine se ne va.
async function dueAvvii(primo, secondo) {
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-cache-riavvio-');
  try {
    for (const passo of [primo, secondo]) {
      const { app, shell } = await lancia(userData);
      try { await passo({ app, shell, srv, userData }); } finally { await esci(app); }
    }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
}

const fileTerzi = (userData) => { try { return readFileSync(join(userData, 'cache-siti-terzi.json'), 'utf8'); } catch (_) { return ''; } };

test('una pagina rimasta solo fra le visite: dopo un riavvio, cancellando tutta la cronologia va via anche la cache presa altrove', async () => {
  test.setTimeout(180_000);
  let url = '';
  await dueAvvii(async ({ app, shell, srv }) => {
    url = `${srv.origin}/sito-visite`;
    // Due schede sul sito, poi tutte e due altrove: nessuna scheda chiusa lo ricorda, solo il filo. Altrove non è
    // l'indirizzo delle copie prese da fuori: cancellando le sue pagine andrebbero via per lui, e la prova non direbbe niente.
    const a = await visita(app, shell, srv, url, { chiudi: false });
    await naviga(app, shell, a.id, `${srv.pubblico}/altro`);
    const b = await visita(app, shell, srv, url, { chiudi: false });
    await naviga(app, shell, b.id, `${srv.pubblico}/altro?b`);
    expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
    expect(await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).length, url)).toBe(0);
  }, async ({ app, shell, srv, userData }) => {
    expect(await app.evaluate(async (_e, u) => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).some((p) => p.url === u), url)).toBe(true);
    await app.evaluate(async () => globalThis.SN_IL_FILO.cancellaPeriodo(globalThis.SN_FILO_EVENTI.periodo('tutto')));
    await new Promise((r) => setTimeout(r, 2500));
    expect(fileTerzi(userData), 'il sito cancellato non resta nemmeno nel ricordo sul disco').not.toContain(srv.origin);
    await visita(app, shell, srv, url);
    expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
  });
});

test('una scheda chiusa: dopo un riavvio, togliendola va via anche la cache presa altrove', async () => {
  test.setTimeout(180_000);
  let url = '';
  await dueAvvii(async ({ app, shell, srv }) => {
    url = `${srv.origin}/sito-schede`;
    await visita(app, shell, srv, url);
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([1, 1]);
  }, async ({ app, shell, srv }) => {
    await togliSchedeChiuse(app, url);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
  });
});

// Primo avvio: il sito diventa fidato in Privacy, due visite chiuse; Filo esce, e il barattolo resta solo sul disco.
const sitoFidatoVisitato = (percorso) => async ({ app, shell, srv }) => {
  await privacy(app, shell, [await registrabile(app, `${srv.pubblico}/`)]);
  const url = `${srv.pubblico}${percorso}`;
  await visita(app, shell, srv, url, { sessione: 'fidato' });
  await visita(app, shell, srv, url, { sessione: 'fidato' });
  expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
};

test('un sito fidato in Privacy, senza schede aperte dopo un riavvio: cancellando le sue pagine va via la cache del suo barattolo', async () => {
  test.setTimeout(180_000);
  await dueAvvii(sitoFidatoVisitato('/sito-fidato'), async ({ app, shell, srv }) => {
    const url = `${srv.pubblico}/sito-fidato`;
    await cancellaPagine(app, url);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url, { sessione: 'fidato' });
    expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
  });
});

test('un sito fidato in Privacy, senza schede aperte dopo un riavvio: «Svuota la cache» toglie anche la sua', async () => {
  test.setTimeout(180_000);
  await dueAvvii(sitoFidatoVisitato('/sito-fidato-svuota'), async ({ app, shell, srv }) => {
    const url = `${srv.pubblico}/sito-fidato-svuota`;
    expect(await app.evaluate(() => globalThis.SN_CACHE_SITI.svuota())).toBe(true);
    await visita(app, shell, srv, url, { sessione: 'fidato' });
    expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
  });
});
