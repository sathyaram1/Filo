// Esplorazione del verificatore sul telefono finto: solo di questo giro, esce col commit della critica.
export async function esplora({ shell, pausa, log }) {
  const dump = async () => {
    const xml = await shell('uiautomator dump /sdcard/v.xml >/dev/null 2>&1; cat /sdcard/v.xml');
    return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => ({
      testo: (n.match(/ text="([^"]*)"/) || [])[1] || (n.match(/ content-desc="([^"]*)"/) || [])[1] || '',
      p: ((n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/) || []).slice(1).map(Number)),
    })).filter((n) => n.testo);
  };
  const davanti = async () => (await shell('dumpsys activity activities | grep -i -m1 "topResumedActivity\\|ResumedActivity"')).trim();
  const dice = async (nome) => {
    const n = await dump();
    log(`[V] ${nome} | davanti: ${await davanti()}\n[V]   testi: ${JSON.stringify(n.map((x) => x.testo))}`);
    return n;
  };
  const tocca = async (testo, lungo = 0) => {
    const n = (await dump()).find((x) => x.testo === testo || x.testo.startsWith(testo));
    if (!n) { log(`[V] !! non trovo «${testo}»`); return false; }
    const x = Math.round((n.p[0] + n.p[2]) / 2);
    const y = Math.round((n.p[1] + n.p[3]) / 2);
    await shell(lungo ? `input swipe ${x} ${y} ${x} ${y} ${lungo}` : `input tap ${x} ${y}`);
    await pausa(2500);
    return true;
  };
  const casa = async () => { await shell('input keyevent KEYCODE_HOME'); await pausa(2500); };
  const foto = async (nome) => log(`[FOTO ${nome}] ${(await shell('screencap -p | base64 -w0'))} [FINE]`);
  const ruolo = () => shell('cmd role get-role-holders android.app.role.HOME');
  const pagina = async () => { await shell('input swipe 540 700 540 700 1200'); await pausa(2000); };
  const passo = async (nome, fai) => { try { log(`[V] ── ${nome}`); await fai(); } catch (e) { log(`[V] !! ${nome}: ${e.message}`); } };

  await passo('due chiusure in un minuto', async () => {
    await dice('prima');
    await shell('am crash red.filo.app'); await pausa(4000);
    await dice('dopo la prima chiusura');
    await casa(); await dice('casa dopo la prima');
    await shell('am crash red.filo.app'); await pausa(4000);
    await dice('dopo la seconda chiusura');
    await casa(); await dice('casa dopo la seconda: riserva?'); await foto('riserva');
  });
  await passo('la riserva si usa', async () => {
    const t = Date.now();
    await tocca('Settings'); await dice(`aperta un'app (${Date.now() - t} ms)`);
    await casa(); await dice('tasto casa dalla riserva');
    await tocca('Riprova Filo'); await dice('riprova');
    await pagina(); await dice('pagina di Filo dopo una chiusura'); await foto('pagina');
    await tocca('Filo si è chiuso'); await dice('ultima chiusura');
    await shell('am crash red.filo.app'); await pausa(4000); await casa();
    await dice('dopo riprova basta una chiusura');
    await tocca('Torna alla casa di prima'); await pausa(4000); await dice('casa di prima dalla riserva');
    await casa(); await dice('tasto casa'); log(`[V] ruolo: ${await ruolo()}`);
  });
  await shell('locksettings clear --old 1234');
  await passo("dall'icona, senza ruolo: interruttore", async () => {
    const apri = async () => { await shell('monkey -p red.filo.app -c android.intent.category.LAUNCHER 1'); await pausa(3000); };
    await apri(); await dice("dall'icona");
    await tocca('Riprova Filo'); await pagina(); await dice('pagina senza ruolo');
    await tocca('Filo è la casa'); await dice('domanda del ruolo');
    await tocca('Cancel'); await dice('rifiutata');
    await tocca('Filo è la casa'); await tocca('Filo'); await dice('scelta Filo'); await foto('ruolo');
    await tocca('Set as default'); await pausa(2000); await dice('accettata'); log(`[V] ruolo: ${await ruolo()}`);
    await casa(); await dice('tasto casa con Filo'); await pagina(); await dice('pagina dalla casa');
    await casa(); await dice('tasto casa dalla pagina: alla base');
  });
  await passo('schermo spento', async () => {
    await pagina(); await dice('pagina'); await shell('input keyevent KEYCODE_SLEEP'); await pausa(2000);
    await shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); await pausa(2500); await dice('dopo lo schermo spento, con Filo davanti');
    await pagina(); await shell('am start -a android.settings.SETTINGS'); await pausa(2500);
    await shell('input keyevent KEYCODE_SLEEP'); await pausa(2000);
    await shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); await pausa(2500); await dice("dopo lo schermo spento, con un'altra app davanti");
    await shell('input keyevent KEYCODE_BACK'); await pausa(2000); await dice('indietro');
  });
  await passo('ruolo perso da fuori', async () => {
    await casa(); await pagina(); await dice('pagina, ruolo dato');
    const altra = (await shell('cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME')).match(/([\w.]*launcher[\w.]*)\//i);
    log(`[V] altra casa: ${altra && altra[1]}`);
    await shell(`cmd role add-role-holder android.app.role.HOME ${altra[1]}`); await pausa(2000);
    log(`[V] ruolo: ${await ruolo()}`);
    await shell('monkey -p red.filo.app -c android.intent.category.LAUNCHER 1'); await pausa(3000); await dice("riaperta dall'icona"); await pagina(); await dice('pagina, ruolo perso');
    await tocca('Filo è la casa'); await tocca('Filo'); await tocca('Set as default'); await dice('di nuovo casa'); log(`[V] ruolo: ${await ruolo()}`);
  });
  await passo('permessi dalla pagina', async () => {
    await casa(); await pagina();
    await tocca('Vede quali app usi'); await dice('spiega'); await tocca('Apri'); await dice("pagina di Android dell'uso");
    await tocca('Filo'); await dice('dentro Filo'); await foto('uso');
    await shell('appops set red.filo.app GET_USAGE_STATS allow'); await shell('input keyevent KEYCODE_BACK'); await pausa(1500);
    if (!(await davanti()).includes('red.filo.app')) { await shell('input keyevent KEYCODE_BACK'); await pausa(1500); }
    await dice('tornati: uso acceso?');
    await tocca('Legge le notifiche'); await tocca('Apri'); await dice('pagina di Android delle notifiche');
    await shell('cmd notification allow_listener red.filo.app/red.filo.app.aree.ascolto.ServizioAscolto'); await shell('input keyevent KEYCODE_BACK'); await pausa(2500);
    await dice('tornati: notifiche accese?');
    await tocca('Legge le notifiche', 1200); await dice('pressione lunga'); await tocca('Il telefono può chiudermi'); await dice('domanda della batteria'); await foto('batteria');
    await tocca('Allow'); await dice('dopo il sì');
    await tocca('Cerca fra le persone'); await dice('persone: domanda'); await tocca('Allow'); await dice('persone date');
    await tocca('Cerca fra le persone'); await dice('persone: spegnere'); await foto('menu'); await tocca('Apri'); await dice('scheda di Filo');
  });
  await passo('spegnere dalla pagina', async () => {
    await casa(); await pagina(); await tocca('Filo è la casa'); await pausa(4000); await dice('spento'); log(`[V] ruolo: ${await ruolo()}`);
    await casa(); await dice('la casa di prima'); await foto('casadiprima');
    log(`[V] rotture: ${await shell('logcat -d -b crash | grep -A6 "Process: red.filo.app" | tail -60')}`);
  });
}
