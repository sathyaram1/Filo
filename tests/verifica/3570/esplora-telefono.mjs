// Esplorazione del verificatore sul telefono finto: solo di questo giro, esce col commit della critica.
export async function esplora({ shell, pausa, log }) {
  const leggi = async () => {
    const xml = await shell('uiautomator dump /sdcard/v.xml >/dev/null 2>&1; cat /sdcard/v.xml');
    return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => ({
      testo: (n.match(/ text="([^"]*)"/) || [])[1] || (n.match(/ content-desc="([^"]*)"/) || [])[1] || '',
      p: ((n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/) || []).slice(1).map(Number)),
    })).filter((n) => n.testo);
  };
  const premi = async (n, lungo) => {
    const x = Math.round((n.p[0] + n.p[2]) / 2);
    const y = Math.round((n.p[1] + n.p[3]) / 2);
    await shell(lungo ? `input swipe ${x} ${y} ${x} ${y} ${lungo}` : `input tap ${x} ${y}`);
    await pausa(2500);
  };
  const dump = async () => {
    for (let i = 0; i < 5; i += 1) {
      const n = await leggi();
      const aspetta = n.find((x) => x.testo === 'Wait');
      if (!aspetta) return n;
      log(`[V] (${n[0].testo}: aspetto)`);
      await premi(aspetta); await pausa(4000);
    }
    return leggi();
  };
  const davanti = async () => (await shell('dumpsys activity activities | grep -i ResumedActivity')).split('\n').map((r) => r.trim()).join(' / ').slice(0, 260);
  const dice = async (nome) => {
    const n = await dump();
    log(`[V] ${nome} | davanti: ${await davanti()}\n[V]   testi: ${JSON.stringify(n.map((x) => x.testo)).slice(0, 1300)}`);
    return n;
  };
  const tocca = async (testo, lungo = 0) => {
    const tutti = await dump();
    const n = tutti.find((x) => x.testo === testo) || tutti.find((x) => x.testo.startsWith(testo));
    if (!n) { log(`[V] !! non trovo «${testo}»`); return false; }
    await premi(n, lungo);
    return true;
  };
  const casa = async () => { await shell('input keyevent KEYCODE_HOME'); await pausa(2500); };
  const indietro = async () => { await shell('input keyevent KEYCODE_BACK'); await pausa(2000); };
  const ruolo = async () => log(`[V] ruolo: ${await shell('cmd role get-role-holders android.app.role.HOME')}`);
  const pagina = async () => { await shell('input swipe 540 1900 540 1900 1200'); await pausa(2000); };
  const icona = async () => { await shell('monkey -p red.filo.app -c android.intent.category.LAUNCHER 1'); await pausa(3000); };
  const rompi = async () => { log(`[V] pid ${await shell('pidof red.filo.app')}`); await shell('am crash red.filo.app'); await pausa(4000); };
  const passo = async (nome, fai) => { try { log(`[V] ── ${nome}`); await fai(); } catch (e) { log(`[V] !! ${nome}: ${e.message}`); } };
  const accendi = async () => { await shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); await pausa(2500); };

  await accendi(); await pausa(3000); await dice('schermata del codice');
  await shell('input text 1234; input keyevent KEYCODE_ENTER'); await pausa(4000); await dice('codice scritto');
  await shell('locksettings clear --old 1234; locksettings set-disabled true'); await pausa(1000);
  if ((await dump()).some((n) => n.testo === 'PIN area' || n.testo.startsWith('Unlock for'))) {
    await shell('input keyevent KEYCODE_SLEEP'); await pausa(2000); await accendi(); await shell('input swipe 540 1900 540 300 200'); await pausa(3000);
  }
  await dice('sbloccato');

  const t0 = Date.now();
  const ora = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
  const chi = async (nome) => log(`[V] ${ora()} ${nome}: casa → ${(await shell('cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME')).split('\n').pop()}, ruolo → ${await shell('cmd role get-role-holders android.app.role.HOME')}`);
  // Come farebbe l'utente: tasto casa, e se Android chiede quale casa, Filo «solo una volta».
  const casaFilo = async () => {
    await casa();
    const n = await dump();
    if (!n.some((x) => x.testo.startsWith('Select a Home') || x.testo.startsWith('Use '))) return;
    log(`[V] ${ora()} Android chiede quale casa: ${JSON.stringify(n.map((x) => x.testo))}`);
    if (n.some((x) => x.testo === 'Select a Home app')) await tocca('Filo');
    await tocca('Just once');
  };
  await passo('due chiusure in fretta', async () => {
    await chi('prima');
    await rompi(); await chi('dopo la prima'); await casaFilo(); await dice('riaperta');
    await rompi(); await chi('dopo la seconda'); await casaFilo(); await dice(`${ora()} riserva?`);
    await tocca('Phone'); await dice("aperta un'app dalla riserva"); await casaFilo(); await dice('tasto casa dalla riserva');
    await tocca('Riprova Filo'); await dice('riprova'); await pagina(); await dice('pagina: cosa dice della casa?');
    await tocca('Filo si è chiuso'); await dice('ultima chiusura'); await casaFilo(); await dice('di nuovo casa');
    await rompi(); await casaFilo(); await dice('dopo riprova basta una chiusura');
    await tocca('Torna alla casa di prima'); await pausa(4000); await dice('casa di prima dalla riserva'); await chi('dopo Torna');
    await casa(); await dice('tasto casa');
  });
  await passo('una chiusura sola, e quanto dura la domanda', async () => {
    await icona(); await tocca('Riprova Filo'); await pagina(); await tocca('Filo è la casa'); await tocca('Filo'); await dice('scelta');
    await tocca('Set as default'); await pausa(2000); await chi('di nuovo casa'); await casa(); await dice('tasto casa');
    await rompi();
    for (let i = 0; i < 20; i += 1) { await chi('attesa'); await pausa(3000); }
    await casa(); await dice('tasto casa un minuto dopo');
    await icona(); await dice("dall'icona"); await chi("aperta dall'icona"); await casa(); await pagina(); await dice('pagina'); await casa(); await dice('tasto casa ancora');
  });
  if (log) return;

  await passo('due chiusure in un minuto', async () => {
    await rompi(); await dice('dopo la prima chiusura');
    await casa(); await dice('casa dopo la prima');
    await rompi(); await dice('dopo la seconda chiusura');
    await casa(); await dice('casa dopo la seconda: riserva?');
  });
  await passo('la riserva si usa', async () => {
    await tocca('Phone'); await dice("aperta un'app");
    await casa(); await dice('tasto casa dalla riserva');
    await tocca('Riprova Filo'); await dice('riprova');
    await pagina(); await dice('pagina di Filo dopo una chiusura');
    await tocca('Filo si è chiuso'); await dice('ultima chiusura');
    await rompi(); await casa(); await dice('dopo riprova basta una chiusura');
    await tocca('Torna alla casa di prima'); await pausa(4000); await dice('casa di prima dalla riserva');
    await casa(); await dice('tasto casa'); await ruolo();
  });
  await passo("dall'icona, senza ruolo: interruttore", async () => {
    await icona(); await dice("dall'icona");
    await tocca('Riprova Filo'); await dice('riprovata'); await pagina(); await dice('pagina senza ruolo');
    await tocca('Filo è la casa'); await dice('domanda del ruolo');
    await tocca('Cancel'); await dice('rifiutata');
    await tocca('Filo è la casa'); await tocca('Filo'); await tocca('Set as default'); await pausa(2000); await dice('accettata'); await ruolo();
    await casa(); await dice('tasto casa con Filo'); await pagina(); await dice('pagina dalla casa');
    await casa(); await dice('tasto casa dalla pagina: alla base');
  });
  await passo('schermo spento', async () => {
    await pagina(); await dice('pagina'); await shell('input keyevent KEYCODE_SLEEP'); await pausa(2000);
    await accendi(); await dice('dopo lo schermo spento, con Filo davanti');
    await pagina(); await shell('am start -a android.settings.SETTINGS'); await pausa(2500);
    await shell('input keyevent KEYCODE_SLEEP'); await pausa(2000);
    await accendi(); await dice("dopo lo schermo spento, con un'altra app davanti");
    await indietro(); await dice('indietro');
  });
  await passo('permessi dalla pagina', async () => {
    await casa(); await pagina();
    await tocca('Vede quali app usi'); await dice('spiega'); await tocca('Apri'); await dice("pagina di Android dell'uso");
    await shell('appops set red.filo.app GET_USAGE_STATS allow'); await indietro(); await dice('tornati: uso acceso?');
    await tocca('Legge le notifiche'); await tocca('Apri'); await dice('pagina di Android delle notifiche');
    await tocca('Filo'); await dice('dentro Filo'); await tocca('Allow notification access'); await dice('conferma di Android');
    await tocca('Allow'); await shell('input keyevent KEYCODE_BACK; input keyevent KEYCODE_BACK'); await pausa(2500); await dice('tornati in fretta: notifiche accese?');
    log(`[V] ascolto: ${await shell('dumpsys package red.filo.app | grep -A4 enabledComponents; settings get secure enabled_notification_listeners')}`);
    await tocca('Legge le notifiche', 1200); await dice('pressione lunga'); await tocca('Il telefono può chiudermi'); await dice('domanda della batteria');
    await tocca('Allow'); await dice('dopo il sì');
    await tocca('Cerca fra le persone'); await dice('persone: domanda'); await tocca('Allow'); await dice('persone date');
    await tocca('Cerca fra le persone'); await dice('persone: spegnere'); await tocca('Apri'); await dice('scheda di Filo');
  });
  await passo('spegnere dalla pagina', async () => {
    await casa(); await pagina(); await tocca('Filo è la casa'); await pausa(4000); await dice('spento'); await ruolo();
    await casa(); await dice('la casa di prima');
    await icona(); await dice("dall'icona"); await pagina(); await dice('pagina, casa spenta');
    log(`[V] rotture: ${await shell('logcat -d -b crash | grep -A2 "Process: red.filo.app"')}`);
  });
}
