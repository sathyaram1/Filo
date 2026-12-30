// PROVOCAZIONE, da togliere (#4408): riavvia molte volte col PIN e racconta ogni tentativo di sblocco.

const P = 'red.filo.app';
const PIN = '1234';

export async function provoca({ adb, apk, pausa, log = console.log, minuti = 38 }) {
  const fine = Date.now() + minuti * 60000;
  const shell = async (c) => String((await adb(['shell', c])).uscita || '').trim();
  await adb(['root']);
  await adb(['wait-for-device']);
  await adb(['uninstall', P]);
  await adb(['install', '-r', apk]);
  await shell('svc wifi disable; svc data disable');
  await shell(`pm enable ${P}/${P}.aree.diventarecasa.CasaDelTelefono; cmd role add-role-holder android.app.role.HOME ${P}; settings put global hide_error_dialogs 1`);
  log(await shell(`locksettings set-pin ${PIN}; nproc`));
  const schermo = async () => [...(await shell('uiautomator dump /data/local/tmp/u.xml >/dev/null 2>&1; cat /data/local/tmp/u.xml')).matchAll(/<node [^>]*>/g)]
    .map((m) => ['text', 'content-desc', 'resource-id'].map((k) => new RegExp(` ${k}="([^"]*)"`).exec(m[0])?.[1]).filter(Boolean).join('/').replace('com.android.systemui:id/', '#')).filter(Boolean).join(' · ').slice(0, 1500);
  for (let giro = 1; Date.now() < fine; giro += 1) {
    const carico = 1; // Quattro cicli a vuoto: dove il blocco usciva due volte su otto.
    const vecchi = giro % 2 ? 6 : 0; // Giri dispari: prima sei tentativi alla vecchia maniera, poi la nuova.
    await adb(['shell', 'svc power reboot']);
    await adb(['wait-for-disconnect']);
    await adb(['wait-for-device']);
    while ((await shell('getprop sys.boot_completed')) !== '1') await pausa(1000);
    if (carico) await shell(`for i in $(seq ${carico * 4}); do (timeout 40 sh -c 'while :; do :; done' >/dev/null 2>&1 &) ; done`);
    const t0 = Date.now();
    const righe = [];
    let riuscito = false;
    for (let n = 1; Date.now() - t0 < 150000; n += 1) {
      const fuoco = await shell('dumpsys window | grep mCurrentFocus');
      if (fuoco.includes(P)) { riuscito = true; break; }
      const s = () => `${Math.round((Date.now() - t0) / 100) / 10}s`;
      righe.push(`  ${n} a ${s()} ${fuoco.slice(-60)}`);
      const spegni = n > vecchi ? 'dumpsys window | grep mCurrentFocus | grep -q NotificationShade && input keyevent KEYCODE_SLEEP && sleep 1; ' : '';
      await shell(`${spegni}input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; sleep 3; dumpsys window | grep mCurrentFocus | grep -q NotificationShade && input text ${PIN} && input keyevent KEYCODE_ENTER; sleep 4`);
      if (n === vecchi) righe.push(`    ora si spegne lo schermo: ${(await schermo()).slice(-300)}`);
    }
    log(`GIRO ${giro} ${vecchi ? 'vecchia poi nuova' : 'nuova'} carico ${carico * 4}: ${riuscito ? 'aperto' : 'CHIUSO'} in ${Math.round((Date.now() - t0) / 1000)} s, ${righe.filter((r) => /^ {2}\d/.test(r)).length} tentativi`);
    if (righe.length > 2) {
      log(righe.join('\n'));
      log(await shell('logcat -d -b all | grep -iE "am_anr|am_kill.*systemui|am_proc_(died|start).*systemui|gatekeeper|LockSettings|SyntheticPassword|KeyguardUpdateMonitor|KeyguardSecur|KeyguardPin|KeyguardAbsKey|LockPatternChecker|weaver|LockoutTime|Bouncer|unlockUser|sysui_|WindowManager.*dismiss" | grep -v "isPrimaryUser\\|onTrust" | cut -c1-230 | tail -120'));
    }
    if (!riuscito) {
      log(`VERIFICA: ${await shell(`locksettings verify --old ${PIN}; sleep 3; getprop sys.user.0.ce_available; dumpsys window | grep mCurrentFocus`)}`);
      log(await schermo());
      log(await shell('input keyevent KEYCODE_SLEEP; sleep 2; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; sleep 4'));
      log(`DOPO SPENTO E ACCESO: ${await schermo()}`);
      log(await shell(`input text ${PIN}; input keyevent KEYCODE_ENTER; sleep 4; dumpsys window | grep mCurrentFocus`));
    }
  }
  throw new Error('provocazione finita');
}
