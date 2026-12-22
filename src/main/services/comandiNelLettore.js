// I comandi del riquadro (radio, collegamenti, volume) eseguiti dal PowerShell già acceso del lettore di Windows (#2394.2):
// la parte che sta nel lettore, la riga che gli si manda e l'attesa della risposta. Non sceglie cosa eseguire (comandiSistema.js).
// Regole: patterns/il-computer-si-comanda-con-script-fissi.md; prove: tests/unit/comandiNelLettore.test.mjs.
'use strict';

// Lo stesso script che partirebbe in un PowerShell a parte gira in un runspace del lettore, così il giro delle letture
// non lo aspetta. Arriva su stdin e non sta nel lettore: la riga di comando di Windows ha un tetto. STA come nel
// PowerShell a parte. Si scrive prima «parte»: da lì in poi il comando non si può ripetere altrove.
const PS_COMANDI = String.raw`$global:banco = $null
$global:lavoro = $null
function EsitoComando([string]$id, [string]$fase) {
  $null = Scrivi ([ordered]@{ elenco = [ordered]@{ cosa = 'comando'; id = $id; fase = $fase } })
}
function Comando([string]$riga) {
  $c = ConvertFrom-Json $riga
  $id = [string]$c.id
  try {
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -gt [int64]$c.scade) { EsitoComando $id 'no'; return }
    if ($null -ne $global:lavoro) {
      if (-not $global:lavoro.fine.AsyncWaitHandle.WaitOne(2000)) { EsitoComando $id 'no'; return }
      $global:lavoro.ps.Dispose()
      $global:lavoro = $null
    }
    if ($null -eq $global:banco) {
      $b = [System.Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace()
      try { $b.ApartmentState = 'STA' } catch {}
      $b.ThreadOptions = 'ReuseThread'
      $b.Open()
      $global:banco = $b
    }
    $ps = [System.Management.Automation.PowerShell]::Create()
    $ps.Runspace = $global:banco
    $null = $ps.AddScript([string]$c.script).AddArgument($id).AddArgument($c.ambiente)
    EsitoComando $id 'parte'
    $global:lavoro = @{ ps = $ps; fine = $ps.BeginInvoke() }
  } catch { EsitoComando $id 'no' }
}
`;

// Dentro il runspace: i parametri nell'ambiente solo finché lo script gira, e le righe di Dice raccolte in $FiloUscita.
// La risposta la scrive lui, senza aspettare il giro; il finally vale anche quando lo script finisce con `exit`.
const avvolgi = (script) => String.raw`param([string]$id, $ambiente)
$FiloUscita = New-Object System.Collections.ArrayList
$nomiAmbiente = @($ambiente.PSObject.Properties | ForEach-Object { $_.Name })
try {
  foreach ($n in $nomiAmbiente) { [Environment]::SetEnvironmentVariable($n, [string]$ambiente.$n) }
  $null = & {
` + script + String.raw`
  }
} catch { $null = $FiloUscita.Add('FILO:errore=eccezione') } finally {
  foreach ($n in $nomiAmbiente) { [Environment]::SetEnvironmentVariable($n, [NullString]::Value) }
  $riga = ConvertTo-Json -Compress -Depth 4 -InputObject ([ordered]@{ elenco = [ordered]@{ cosa = 'comando'; id = $id; fase = 'fine'; uscita = [string]::Join([string][char]10, $FiloUscita.ToArray()) } })
  [Console]::Out.WriteLine($riga)
}
`;

// Una riga sola e tutta ASCII: niente a capo dal testo, e la codifica di stdin non conta.
function rigaComando({ id, scade, script, ambiente }) {
  const json = JSON.stringify({ id, scade, script: avvolgi(script), ambiente: ambiente || {} });
  return `comando ${json.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}`;
}

// Quanto si aspetta che il comando PARTA; il tempo suo comincia da lì. Un lettore acceso può essere dentro la lettura
// di un elenco; uno che nasce adesso ha preso da solo fino a 45 secondi.
const PARTENZA_ACCESO_MS = 40 * 1000;
const PARTENZA_A_FREDDO_MS = 90 * 1000;
// Oltre `scade` il lettore non lo esegue più: chi aspetta molla un attimo dopo, così non parte mai due volte.
const MARGINE_MS = 1000;

// Il comando in volo di un lettore (uno alla volta: la fila è di comandiSistema.js). Esiti: { uscita } con le righe
// «FILO:…»; { tempo: true } se è partito e non si sa com'è finito, o se un lettore a freddo non l'ha preso in tempo;
// null se di sicuro non è partito, e allora chi chiede lo dà a un PowerShell a parte.
function filaComandi({ scrivi, muto, blocca, libero = () => {} }) {
  let volo = null;
  let contatore = 0;
  const finisci = (esito) => {
    const v = volo;
    if (!v) return;
    volo = null;
    clearTimeout(v.timer);
    v.risolvi(esito);
    libero();
  };
  return {
    occupato: () => !!volo,
    manda(script, ambiente, ms, { acceso, partenzaMs = acceso ? PARTENZA_ACCESO_MS : PARTENZA_A_FREDDO_MS }) {
      if (volo) return Promise.resolve(null);
      const id = String(++contatore);
      return new Promise((risolvi) => {
        volo = { id, ms, partito: false, risolvi };
        volo.timer = setTimeout(() => {
          if (acceso) muto();
          finisci(acceso ? null : { tempo: true });
        }, partenzaMs + MARGINE_MS);
        try { scrivi(rigaComando({ id, scade: Date.now() + partenzaMs, script, ambiente })); } catch (_) { finisci(null); }
      });
    },
    risposta(e) {
      if (!volo || e.id !== volo.id) return;
      if (e.fase === 'parte') {
        volo.partito = true;
        clearTimeout(volo.timer);
        // Uno script che non finisce si ferma col suo processo, come faceva il PowerShell a parte.
        volo.timer = setTimeout(() => { finisci({ tempo: true }); blocca(); }, volo.ms);
      } else if (e.fase === 'fine') finisci({ uscita: String(e.uscita || '') });
      else finisci(null);
    },
    // Il processo non c'è più: se il comando era partito può aver già cambiato qualcosa, e non si ripete.
    caduto() { if (volo) finisci(volo.partito ? { tempo: true } : null); },
  };
}

module.exports = { PS_COMANDI, avvolgi, rigaComando, filaComandi, PARTENZA_ACCESO_MS, PARTENZA_A_FREDDO_MS };
