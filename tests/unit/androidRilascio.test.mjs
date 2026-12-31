// L'uscita dell'app Android (#3577): numero, novità, release separata da quelle del PC, firma sempre la stessa, e la
// prova d'aggiornamento sul telefono finto (qui il telefono è in memoria: quello vero lo accende il workflow).

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCHEDA, TAG, clienteGitHub, difettoApk, improntaDi, leggiEtichetta, leggiScheda, nomeApk, nomeVersione, paginaRelease,
  prossimaVersione, provaAggiornamento, pubblica, rigaNovita, statoPubblicato,
} from '../../scripts/lib/android-rilascio.mjs';
import { GitHubFinto, REPO } from '../helpers/githubRelease.mjs';

const require = createRequire(import.meta.url);
const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider.js');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(resolve(ROOT, f), 'utf8');
const ISTRUZIONI = leggi('docs/filo-sul-telefono.md');
const FIRMA = 'a'.repeat(64);
const subito = async () => {};

const schedaDi = (versione, altro = {}) => {
  const apk = Buffer.from(`apk ${versione}`);
  const file = nomeApk(versione);
  return {
    versione, nome: nomeVersione(versione), file, url: `https://github.com/${REPO}/releases/download/${TAG}/${file}`, sha256: improntaDi(apk),
    dimensione: apk.length, firma: FIRMA, androidMinimo: 26, novita: 'Prova.', commit: 'c'.repeat(40), data: '2026-12-23T10:00:00.000Z', ...altro,
  };
};
const clienteDi = (gh) => clienteGitHub({ token: 't', repo: REPO, fetchImpl: gh.fetch, attendi: subito });
const esci = (gh, versione, altro) => pubblica({
  chiama: clienteDi(gh), scheda: schedaDi(versione, altro), apk: Buffer.from(`apk ${versione}`), istruzioni: ISTRUZIONI, attendi: subito, log: () => {},
});
const schedaFuori = (gh) => leggiScheda(gh.file(TAG, SCHEDA).toString());

describe('numero e novità', () => {
  test('il numero supera sempre quello pubblicato, e tiene la fila anche senza release', () => {
    assert.equal(prossimaVersione(undefined, '1'), 2, 'la prima lascia posto a una versione prima, per la prova');
    assert.equal(prossimaVersione(7, '3'), 8);
    assert.equal(prossimaVersione(undefined, '41'), 41, 'release cancellata: si riparte dalla corsa, non da capo');
    assert.equal(prossimaVersione(41, '41'), 42, 'corsa rilanciata');
  });

  test('escono le righe aggiunte dall\'ultima versione, su una riga sola', () => {
    assert.equal(rigaNovita({ prima: 'Vecchia.\n', adesso: 'Nuova uno.\r\nNuova due.\n\nVecchia.\n' }), 'Nuova uno. Nuova due.');
  });

  test('senza righe nuove: i numeri dei lavori entrati, senza doppioni', () => {
    assert.equal(rigaNovita({ prima: 'V.', adesso: 'V.', messaggi: 'merge-gate: #3121 via server\nmerge-gate: #3130.2 via server\nx #3121' }),
      'Correzioni e miglioramenti (#3121, #3130.2).');
    assert.equal(rigaNovita({}), 'Correzioni e miglioramenti.');
    assert.match(rigaNovita({ primaVersione: true }), /prima versione/);
  });
});

describe('il file costruito', () => {
  const badging = (extra = '') => `package: name='red.filo.app' versionCode='7' versionName='0.0.7' platformBuildVersionName='17'\nminSdkVersion:'26'\ntargetSdkVersion:'37'\n${extra}`;
  test('numero, nome e API minima si leggono dal file', () => {
    assert.deepEqual(leggiEtichetta(badging()), { pacchetto: 'red.filo.app', versione: 7, nome: '0.0.7', androidMinimo: 26, ispezionabile: false });
    assert.equal(leggiEtichetta("sdkVersion:'26'\n").androidMinimo, 26);
  });
  test('un numero non arrivato fino al file, o una costruzione di debug, fermano tutto', () => {
    assert.equal(difettoApk(leggiEtichetta(badging()), 7), '');
    assert.match(difettoApk(leggiEtichetta(badging()), 8), /versione 7/);
    assert.match(difettoApk(leggiEtichetta(badging('application-debuggable\n')), 7), /di prova/);
  });
});

describe('la release Android', () => {
  test('la prima: file e scheda, segnata anteprima; la scheda dice numero, impronta e novità', async () => {
    const gh = new GitHubFinto();
    await esci(gh, 2);
    const r = gh.del(TAG);
    assert.deepEqual(gh.nomi(TAG), ['Filo-2.apk', SCHEDA]);
    assert.equal(r.prerelease, true);
    assert.equal(r.make_latest, 'false');
    const s = schedaFuori(gh);
    assert.equal(s.versione, 2);
    assert.equal(s.sha256, improntaDi(gh.file(TAG, s.file)));
    assert.equal(s.novita, 'Prova.');
    assert.ok(s.url.endsWith(`/download/${TAG}/${s.file}`));
  });

  test('il telefono cerca la versione dove si pubblica, e legge i campi che si scrivono', () => {
    const area = 'android/app/src/soloFile/kotlin/red/filo/app/aree/aggiornamenti';
    const motore = leggi(`${area}/Motore.kt`);
    const scheda = leggi(`${area}/Scheda.kt`);
    const costante = (nome) => new RegExp(`const val ${nome} = "([^"]+)"`).exec(motore)?.[1];
    assert.equal(`${costante('INDIRIZZO')}/${costante('SCHEDA')}`, `https://github.com/${REPO}/releases/download/${TAG}/${SCHEDA}`);
    assert.equal(/val file get\(\) = "([^"]+)"/.exec(scheda)?.[1].replace('$versione', '7'), nomeApk(7));

    const daTesto = scheda.slice(scheda.indexOf('fun daTesto('), scheda.indexOf('}.getOrNull()'));
    const letti = [...daTesto.matchAll(/j\.(?:get|opt)\w+\("(\w+)"/g)].map((m) => m[1]);
    assert.ok(letti.includes('versione') && letti.includes('sha256') && letti.includes('firma'), `campi letti: ${letti}`);
    const scritta = /const scheda = \{([\s\S]*?)\n {4}\};/.exec(leggi('scripts/release-android.mjs'))[1];
    for (const campo of letti) assert.match(scritta, new RegExp(`(^|[\\s,])${campo}\\s*[:,]`), `chi pubblica non scrive «${campo}»`);
  });

  test('le versioni dopo: stessa release, scheda nuova, e del vecchio resta un file solo', async () => {
    const gh = new GitHubFinto();
    for (const v of [2, 9, 10, 11]) await esci(gh, v);
    assert.equal(gh.release.length, 1);
    assert.deepEqual(gh.nomi(TAG), ['Filo-10.apk', 'Filo-11.apk', SCHEDA]);
    assert.equal(schedaFuori(gh).versione, 11);
    assert.match(gh.del(TAG).name, /0\.0\.11/);
    assert.match(gh.del(TAG).body, /Filo-11\.apk/);
  });

  test('l\'app del PC vede la stessa versione, prima e dopo un\'uscita Android', async () => {
    const gh = new GitHubFinto();
    gh.aggiungi({ tag: 'v0.3.36' });
    const executor = {
      async request({ path }) {
        if (path.endsWith('/releases/latest')) return JSON.stringify({ tag_name: gh.ultima().tag_name });
        if (path.endsWith('/releases.atom')) {
          return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">${gh.release.map((r) => `<entry><link rel="alternate" type="text/html" href="${r.html_url}"/><title>${r.name}</title><content type="html">note di ${r.tag_name}</content></entry>`).join('')}</feed>`;
        }
        const m = new RegExp(`^/${REPO}/releases/download/v([\\d.]+)/latest[^/]*\\.yml$`).exec(path);
        assert.ok(m, `l'aggiornamento del PC chiede ${path}`);
        return `version: ${m[1]}\nfiles:\n  - url: Filo-Setup.exe\n    sha512: x\n    size: 1\npath: Filo-Setup.exe\nsha512: x\nreleaseDate: '2026-12-23T10:00:00.000Z'\n`;
      },
    };
    const vista = async () => new GitHubProvider({ provider: 'github', owner: 'sathyaram1', repo: 'Filo' },
      { allowPrerelease: false, currentVersion: { version: '0.3.35' }, _logger: console, channel: null, fullChangelog: false }, { executor, isUseMultipleRangeRequest: false, platform: 'win32' }).getLatestVersion();
    const prima = await vista();
    await esci(gh, 2);
    await esci(gh, 3);
    assert.equal(gh.release[0].tag_name, TAG, 'la release Android è la più recente');
    assert.deepEqual(await vista(), prima);
    assert.equal(prima.version, '0.3.36');
    assert.match(prima.releaseNotes, /v0\.3\.36/);
  });

  test('una release Android segnata «latest» a mano torna anteprima alla prossima uscita', async () => {
    const gh = new GitHubFinto();
    await esci(gh, 2);
    Object.assign(gh.del(TAG), { prerelease: false, make_latest: 'true' });
    assert.equal(gh.ultima().tag_name, TAG);
    await esci(gh, 3);
    assert.equal(gh.ultima(), null);
  });

  test('un\'altra chiave o un numero non nuovo non escono, e la release resta com\'era', async () => {
    const gh = new GitHubFinto();
    await esci(gh, 5);
    await assert.rejects(esci(gh, 6, { firma: 'b'.repeat(64) }), /la chiave non è quella/);
    await assert.rejects(esci(gh, 5), /già uscita la 5/);
    assert.deepEqual(gh.nomi(TAG), ['Filo-5.apk', SCHEDA]);
    assert.equal(schedaFuori(gh).versione, 5);
  });

  test('fermata a un passo qualunque: c\'è sempre una scheda col suo file, e la volta dopo esce', async () => {
    const intero = new GitHubFinto();
    await esci(intero, 2);
    const da = intero.passi.length;
    await esci(intero, 3);
    const passi = intero.passi.length - da;
    for (let n = 1; n <= passi; n += 1) {
      const gh = new GitHubFinto();
      await esci(gh, 2);
      const vero = gh.fetch;
      let fatti = 0;
      gh.fetch = (...a) => { fatti += 1; if (fatti >= n) throw new Error('macchina spenta'); return vero(...a); };
      await assert.rejects(esci(gh, 3), /macchina spenta/, `passo ${n}`);
      gh.fetch = vero;
      const { scheda } = await statoPubblicato(clienteDi(gh));
      assert.ok(gh.file(TAG, scheda.file), `fermata al passo ${n}: la scheda nomina ${scheda.file}, che non c'è`);
      assert.equal(scheda.sha256, improntaDi(gh.file(TAG, scheda.file)));
      await esci(gh, 4);
      assert.equal(schedaFuori(gh).versione, 4, `passo ${n}`);
      assert.ok(!gh.nomi(TAG).some((x) => x.includes('nuova')), `passo ${n}: resta la scheda in arrivo`);
    }
  });

  test('una connessione che cade si riprova, anche a metà di un caricamento', async () => {
    const gh = new GitHubFinto();
    gh.guasti.push(/^GET releases\/tags/, /^POST releases\/\d+\/assets\?name=Filo-2\.apk/, /^PATCH releases\/assets/);
    await esci(gh, 2);
    assert.equal(schedaFuori(gh).versione, 2);
  });

  test('un file senza la sua scheda, o una scheda rovinata, non passano per «mai uscita»', async () => {
    const gh = new GitHubFinto();
    gh.aggiungi({ tag: TAG, allegati: { 'Filo-5.apk': 'x' }, prerelease: true });
    await assert.rejects(statoPubblicato(clienteDi(gh)), /non la sua scheda/);
    const rovinata = new GitHubFinto();
    rovinata.aggiungi({ tag: TAG, allegati: { [SCHEDA]: '{"versione":5}' }, prerelease: true });
    await assert.rejects(statoPubblicato(clienteDi(rovinata)), /incompleta/);
    assert.deepEqual(await statoPubblicato(clienteDi(new GitHubFinto())), { release: null, scheda: null });
  });

  test('la pagina dice come installare, aggiornare e dare i permessi, col nome vero del file', () => {
    const p = paginaRelease(schedaDi(7), ISTRUZIONI);
    assert.match(p, /\[Scarica Filo-7\.apk\]\(https:\/\/github\.com\/.+\/Filo-7\.apk\)/);
    assert.doesNotMatch(p, /<numero>/);
    for (const parte of ['### Installare', '### Aggiornare', '### I permessi']) assert.ok(p.includes(parte), parte);
  });
});

// ── Il telefono finto ──

/**
 * Un Android in memoria: tiene l'app, la sua firma e i suoi dati. `file`: percorso → { versione, firma, siApre, vecchia }.
 * `davanti`: cosa si vede quando Filo ha una versione pronta, dalla riga alla conferma. `letture`: cosa dice la rete
 * a ogni lettura dopo che la si è spenta (1 accesa, 0 spenta), poi resta spenta; `posti`: quante volte Filo, aperto con la rete, ne ha chiesto uno vero.
 */
function telefono(file, { nome = 'emulator-5554', altri = '', dimentica = false, accettaTutto = false, senzaConferma = false, senzaNota = false, ruoloPerso = false, letture = '1' } = {}) {
  let app = null; let tolta = null; let utente = 10000; let pronta = null; let davanti = 'casa';
  let accesa = true; let restano = letture; let posti = 0;
  const chiede = () => { if (app && (accesa || restano.includes('1'))) posti += 1; };
  const VISTE = { casa: ['Telefono', ''], altraCasa: ['Gmail', ''], riga: ['Filo nuovo pronto · Installa', ''], conferma: ['Aggiorna', 'android:id/button1'] };
  const aggiorna = () => { app = { ...app, ...pronta, aggiornata: true }; pronta = null; davanti = 'altraCasa'; };
  const ok = (uscita = '') => ({ ok: true, uscita });
  const no = (uscita) => ({ ok: false, uscita });
  const adb = (args) => {
    const [cosa] = args;
    if (cosa === 'devices') return ok(`List of devices attached\n${nome}\tdevice\n${altri}`);
    if (cosa === 'uninstall') { tolta = app ?? tolta; app = null; return ok('Success'); }
    if (cosa === 'install') {
      const f = file[args.at(-1)];
      if (app && f.firma !== app.firma && !accettaTutto) return no('adb: failed to install: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]');
      if (app && f.versione < app.versione) return no('Failure [INSTALL_FAILED_VERSION_DOWNGRADE]');
      app = app && !dimentica ? { ...app, ...f } : { ...f, utente: utente += 1, nata: `giorno ${utente}`, dati: null };
      return ok('Success');
    }
    if (cosa === 'push') { pronta = file[args[1]]; return ok(); }
    if (cosa !== 'shell') return ok();
    const c = args[1];
    if (c === 'id -u') return ok('0\n');
    if (c.startsWith('sha256sum')) return ok(`${'a'.repeat(64)}  file\n`);
    if (c.startsWith('stat')) return ok('9\n');
    if (c.startsWith('mkdir')) { app.dati = 'dati di prima'; davanti = 'riga'; return ok(); }
    if (c.includes('uiautomator')) return ok(`<hierarchy><node text="${VISTE[davanti][0]}" resource-id="${VISTE[davanti][1]}" bounds="[0,10][100,30]" /></hierarchy>`);
    if (c === 'input tap 50 20') { if (davanti === 'conferma' || senzaConferma) aggiorna(); else davanti = 'conferma'; return ok(); }
    if (c.endsWith('KEYCODE_HOME')) { if (davanti === 'altraCasa' && !ruoloPerso) davanti = 'casa'; return ok(); }
    if (c.includes('grep -i resumedactivity')) return ok({ conferma: 'com.google.android.packageinstaller/.Conferma', altraCasa: 'com.google.android.apps.nexuslauncher/.NexusLauncherActivity' }[davanti] || 'red.filo.app/.CasaDelTelefono');
    if (c.includes('Ora hai Filo 0.0.7')) return app.aggiornata && !senzaNota ? ok() : no('');
    if (c.includes('svc wifi disable')) { accesa = false; return ok(); }
    if (c.includes('svc wifi enable')) { accesa = true; chiede(); return ok(); }
    if (c.startsWith('dumpsys connectivity')) {
      const su = accesa || restano[0] === '1';
      if (!accesa) restano = restano.slice(1);
      return ok(`Active default network: ${su ? '100' : 'none'}\n`);
    }
    if (c.startsWith('dumpsys')) return ok(app ? `    userId=${app.utente}\n    versionCode=${app.versione} minSdk=26\n    firstInstallTime=${app.nata}\n${app.vecchia ? '' : '  red.filo.app/.aree.aggiornamenti.EsitoInstallazione\n'}` : '');
    if (c.startsWith('cmd package resolve-activity')) return ok(app?.senzaIcona ? 'No activity found\n' : 'priority=0 preferredOrder=0\nred.filo.app/.AttivitaPrincipale\n');
    if (c.startsWith('am start')) chiede();
    if (c.startsWith('am start')) return ok(c.endsWith('-n red.filo.app/.AttivitaPrincipale') ? 'Status: ok\nComplete\n' : 'Error: Activity not started\n');
    if (c.startsWith('pidof'))return app?.siApre ? ok('4242\n') : no('');
    if (c.startsWith('echo')) { app.dati = 'dati di prima'; return ok(); }
    if (c.startsWith('cat')) return app?.dati ? ok(`${app.dati}\n`) : no('No such file or directory');
    return ok();
  };
  // La prova alla fine la toglie: conta com'era allora.
  return { adb, get app() { return app ?? tolta; }, get posti() { return posti; }, get inRete() { return accesa; } };
}
const FILE = {
  prima: { versione: 6, firma: 'una', siApre: true },
  nuova: { versione: 7, firma: 'una', siApre: true },
  altra: { versione: 7, firma: 'altra', siApre: true },
};
const provaSu = (t) => provaAggiornamento({ adb: t.adb, base: 'prima', nuova: 'nuova', altraFirma: 'altra', pacchetto: 'red.filo.app', versione: 7, log: () => {}, attendi: subito });

describe('la prova d\'aggiornamento', () => {
  test('passa quando la nuova va sopra la vecchia coi dati, e l\'altra firma è rifiutata', async () => {
    const t = telefono(FILE);
    await provaSu(t);
    assert.equal(t.app.versione, 7);
    assert.equal(t.app.firma, 'una');
  });

  test('è rossa se i dati si perdono, se l\'altra firma passa, se l\'app non resta aperta', async () => {
    await assert.rejects(provaSu(telefono(FILE, { dimentica: true })), /dati non ci sono più/);
    await assert.rejects(provaSu(telefono(FILE, { accettaTutto: true })), /non viene rifiutato per la firma/);
    await assert.rejects(provaSu(telefono({ ...FILE, nuova: { ...FILE.nuova, siApre: false } })), /la versione nuova: si apre e si chiude/);
    await assert.rejects(provaSu(telefono({ ...FILE, nuova: { ...FILE.nuova, senzaIcona: true } })), /la versione nuova: non ha un'icona/);
    await assert.rejects(provaSu(telefono({ ...FILE, nuova: { ...FILE.nuova, firma: 'terza' } })), /non si installa sopra/);
    await assert.rejects(provaSu(telefono({ ...FILE, nuova: { ...FILE.nuova, versione: 6 } })), /doveva essere la 7/);
  });

  test('dalla riga: rossa se si aggiorna senza conferma, se nel filo non resta scritto, se il tasto casa non porta più a Filo, o se la nuova non sa più aggiornarsi', async () => {
    await assert.rejects(provaSu(telefono(FILE, { ruoloPerso: true })), /il tasto casa non porta a Filo/);
    await assert.rejects(provaSu(telefono(FILE, { senzaConferma: true })), /la conferma di Android non si apre|senza la conferma/);
    await assert.rejects(provaSu(telefono(FILE, { senzaNota: true })), /nel filo non c'è scritto/);
    await assert.rejects(provaSu(telefono({ ...FILE, nuova: { ...FILE.nuova, vecchia: true } })), /non sa aggiornarsi/);
    // Quella di prima può non saperlo fare ancora: lì la riga non si prova, e la versione esce lo stesso.
    await provaSu(telefono({ ...FILE, prima: { ...FILE.prima, vecchia: true }, nuova: { ...FILE.nuova, vecchia: false } }));
  });

  // #4444: appena acceso il telefono non ha ancora rete, sembra spenta e arriva dopo: ogni corsa prendeva un posto vero.
  test('non chiede mai un posto vero, neanche se la rete tarda a spegnersi, torna, non si spegne o la prova è rossa', async () => {
    for (const [opzioni, file, rossa] of [
      [{ letture: '111' }, FILE, null],
      [{ letture: '00111' }, FILE, null],
      [{ letture: '1'.repeat(1000) }, FILE, /rete del telefono non si spegne/],
      [{}, { ...FILE, nuova: { ...FILE.nuova, siApre: false } }, /si apre e si chiude/],
      [{ senzaNota: true }, FILE, /nel filo non c'è scritto/],
    ]) {
      const t = telefono(file, opzioni);
      if (rossa) await assert.rejects(provaSu(t), rossa); else await provaSu(t);
      assert.equal(t.posti, 0, String(rossa));
      assert.ok(t.inRete, 'alla fine la rete è di nuovo accesa');
    }
  });

  test('non tocca un telefono vero: disinstallerebbe l\'app di chi lo usa', async () => {
    for (const t of [telefono(FILE, { nome: 'ZY22G' }), telefono(FILE, { altri: 'ZY22G\tdevice\n' })]) {
      t.adb = ((vero) => (a) => { assert.equal(a[0], 'devices', 'ha già toccato il telefono'); return vero(a); })(t.adb);
      await assert.rejects(provaSu(t), /telefono vero/);
    }
  });
});

// ── Il workflow ──

describe('.github/workflows/android.yml', () => {
  const wf = leggi('.github/workflows/android.yml');
  const lavoro = (nome) => wf.split(/^ {2}(?=[a-z]+:$)/m).find((p) => p.startsWith(`${nome}:`));

  test('parte dalle fusioni su main che cambiano android/, e a mano', () => {
    const su = wf.split(/^on:$/m)[1].split(/^concurrency:/m)[0];
    assert.match(su, /push:\n {4}branches: \[main\]\n {4}paths: \['android\/\*\*'\]/);
    assert.match(su, /^ {2}workflow_dispatch:/m);
    assert.doesNotMatch(wf, /PROVA TEMPORANEA/);
  });

  test('prima le prove e il telefono finto, poi il file; pubblica solo main e solo dopo', () => {
    const c = lavoro('costruisci');
    const ordine = ['npm run android:prepara', 'npm run android:test', 'npm run android:costruisci', 'mjs controlla', 'mjs prova', 'npm run android:prova-telefono', 'upload-artifact'];
    const posti = ordine.map((x) => c.indexOf(x));
    assert.ok(posti.every((p, i) => p > (posti[i - 1] ?? 0)), JSON.stringify(posti));
    assert.doesNotMatch(c, /continue-on-error/);
    assert.match(lavoro('pubblica'), /needs: costruisci\n {4}if: \$\{\{ success\(\) && github\.ref == 'refs\/heads\/main'/);
  });

  test('schermata e registri restano da vedere anche quando una prova è rossa', () => {
    const passi = lavoro('costruisci').split(/^ {6}- name: /m);
    const passo = passi.find((p) => p.startsWith('Schermata e registri'));
    assert.ok(passo, 'manca il passo che li salva');
    assert.match(passo, /^ {8}if: always\(\) && /m, 'dopo un rosso GitHub salta i passi senza always()');
    assert.match(passo, /name: android-prove-\$\{\{ github\.run_attempt \}\}/, 'due tentativi della stessa corsa non possono avere lo stesso nome');
    for (const p of ['outputs/connected_android_test_additional_output/', 'outputs/androidTest-results/', 'reports/']) assert.ok(passo.includes(`android/app/build/${p}`), p);
    assert.match(passo, /^ {12}emulatore\.log$/m);
    assert.ok(passi.findIndex((p) => p.includes('android:prova-telefono')) < passi.indexOf(passo));
    const registro = passi.find((p) => p.startsWith('Registro dell\'emulatore'));
    assert.match(registro, /if: failure\(\)[\s\S]*'<failure' androidTest-results/, 'chi non scarica gli artefatti legge qui perché è rossa');
    assert.match(lavoro('avviso'), /android-prove/, 'chi riceve l\'avviso deve sapere che ci sono');
    // Una prova rossa si ferma all'asserzione: la schermata si prende dopo, qualunque sia l'esito.
    const prova = leggi('android/app/src/androidTest/kotlin/red/filo/app/AvvioSulTelefonoTest.kt');
    assert.match(prova, /@After\s+fun \w+\(\) \{\s+takeScreenshot\(\)/);
  });

  test('la chiave la vede solo «pubblica», che non costruisce niente', () => {
    assert.deepEqual(['costruisci', 'pubblica', 'avviso'].filter((n) => /secrets\.FILO_ANDROID_FIRMA/.test(lavoro(n))), ['pubblica']);
    assert.doesNotMatch(lavoro('pubblica'), /npm run|gradle|npm ci/);
    assert.match(wf, /^permissions:\n {2}contents: read$/m);
  });

  // Un lavoro oltre il suo tempo, o su una macchina persa, GitHub può segnarlo annullato: la versione non esce lo stesso.
  test('l\'avviso parte per ogni versione che doveva uscire e non è uscita, e solo per quelle', () => {
    const a = lavoro('avviso');
    const valuta = (testo, { costruisci, pronta = '', pubblica = 'skipped', ref = 'refs/heads/main', fermata = false }) => new Function('always', 'cancelled', 'github', 'needs', `return ${testo}`)(
      () => true, () => fermata, { ref }, { costruisci: { result: costruisci, outputs: { pronta } }, pubblica: { result: pubblica } },
    );
    const quando = /^ {4}if: \$\{\{(.+)\}\}$/m.exec(a)[1];
    const dove = /DOVE: \$\{\{(.+)\}\}$/m.exec(a)[1];
    for (const esito of ['failure', 'cancelled', 'skipped']) {
      assert.equal(valuta(quando, { costruisci: esito }), true, `costruisci ${esito}`);
      assert.equal(valuta(dove, { costruisci: esito }), 'costruisci');
      const ferma = { costruisci: 'success', pronta: 'si', pubblica: esito };
      assert.equal(valuta(quando, ferma), true, `pubblica ${esito}`);
      assert.equal(valuta(dove, ferma), 'pubblica');
    }
    assert.equal(valuta(quando, { costruisci: 'success', pronta: 'si', pubblica: 'success' }), false, 'uscita');
    assert.equal(valuta(quando, { costruisci: 'success', pronta: 'no' }), false, 'niente da far uscire');
    assert.equal(valuta(quando, { costruisci: 'failure', ref: 'refs/heads/claude/x' }), false, 'da un ramo');
    assert.equal(valuta(quando, { costruisci: 'cancelled', fermata: true }), false, 'fermata da una persona');
  });
});

test('il numero entra in ogni variante dall\'esterno, e senza i due valori Gradle si ferma', () => {
  const g = leggi('scripts/android-versione.init.gradle');
  assert.match(g, /versionCode\.set\(numero as Integer\)/);
  assert.match(g, /versionName\.set\(nome\)/);
  assert.match(g, /throw new GradleException/);
  assert.match(g, /checkReleaseBuilds = false/, 'col controllo acceso Gradle chiede librerie che senza rete non ci sono');
});
