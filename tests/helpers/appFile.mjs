// L'app File (#4486) per gli spec: quali file mostra scelti, in qualunque home aperta. È dove arriva ogni «Mostra nella
// cartella» di Filo.
export async function sceltiInFile(app) {
  const tutti = [];
  for (const p of app.windows().filter((w) => w.url().startsWith('filo://newtab'))) {
    tutti.push(...await p.evaluate(() => (window.SN_DASH_FILE && SN_DASH_FILE.aperta()
      ? [...document.querySelectorAll('.file-riga.scelta, .file-mini.scelta')].map((r) => r.dataset.p) : [])).catch(() => []));
  }
  return tutti;
}
