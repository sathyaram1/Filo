// PROVA TEMPORANEA (#4466): chi arriva davanti mentre Filo, casa del telefono, si aggiorna. Esce prima della consegna.

const NEXUS = 'com.google.android.apps.nexuslauncher/.NexusLauncherActivity';
const CASA = 'cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN | tail -1';
const GIRO = `rm -f /data/local/tmp/g; for i in $(seq 150); do echo "$(date +%T.%N | cut -c1-12) ruolo=$(cmd role get-role-holders android.app.role.HOME) casa=$(${CASA}) davanti=$(dumpsys activity activities | grep -m1 -i topresumedactivity | cut -c1-150)"; done > /data/local/tmp/g`;

/** Dopo il sì alla conferma: lo racconta e dice se Filo è tornata da sé, e se torna col tasto casa. */
export async function racconta({ adb, pacchetto, attendi, modo, tocca, installata, versione }) {
  const shell = (c) => adb(['shell', c]).uscita.trim();
  shell(`settings put global filo_diag ${modo === 'da-aggiornata' ? 1 : modo === 'da-esito' ? 2 : 0}`);
  shell('logcat -c; logcat -b events -c');
  shell(`nohup sh -c '${GIRO.replaceAll("'", "'\\''")}' >/dev/null 2>&1 &`);
  await tocca();
  if (modo !== 'com-e') shell(`am start -a android.intent.action.MAIN -c android.intent.category.HOME -n ${NEXUS}`);
  for (let i = 0; i < 60 && installata().versione !== versione; i += 1) await attendi(500);
  await attendi(20000);
  const davanti = () => shell('dumpsys activity activities | grep -m1 -i topresumedactivity');
  const daSe = davanti().includes(`${pacchetto}/`);
  shell('input keyevent KEYCODE_HOME');
  await attendi(5000);
  const colTasto = davanti().includes(`${pacchetto}/`);
  const righe = shell('cat /data/local/tmp/g').split('\n');
  const senzaOra = (r) => r.replace(/^\S+ /, '').replace(/ActivityRecord\{\S+/, '');
  const cambi = righe.filter((r, i) => i === 0 || senzaOra(r) !== senzaOra(righe[i - 1]));
  const registro = shell(`logcat -d -v time -b main,system,events | grep -E "wm_(create|resume|on_resume|restart|finish|proc)|am_(kill|proc_start|proc_died)|ActivityTaskManager|Background activity|BackgroundActivity|RoleController|Installazione|DIAG|Killing|Force stopping" | cut -c1-260 | tail -90`);
  return { daSe, colTasto, cambi, registro };
}
