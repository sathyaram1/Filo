; Disinstallando Filo, l'avviso di Windows al 10% di batteria torna com'era (#4306). Il file e' quello di
; src/main/services/avvisoBatteriaWindows.js: c'e' solo se Filo non l'ha gia' rimesso da se' chiudendosi.
; Durante un aggiornamento no: Filo riparte subito e se ne occupa lui.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    StrCpy $R0 "$APPDATA\${APP_PACKAGE_NAME}\avviso-batteria-windows.ini"
    ${if} ${FileExists} "$R0"
      ReadINIStr $R1 "$R0" "avviso" "quanti"
      StrCpy $R2 1
      ${while} $R2 <= $R1
        ReadINIStr $R3 "$R0" "avviso" "piano$R2"
        ReadINIStr $R4 "$R0" "avviso" "ac$R2"
        ReadINIStr $R5 "$R0" "avviso" "dc$R2"
        nsExec::Exec '"$SYSDIR\powercfg.exe" /setacvalueindex $R3 SUB_BATTERY BATFLAGSLOW $R4'
        Pop $R6
        nsExec::Exec '"$SYSDIR\powercfg.exe" /setdcvalueindex $R3 SUB_BATTERY BATFLAGSLOW $R5'
        Pop $R6
        IntOp $R2 $R2 + 1
      ${endwhile}
      nsExec::Exec '"$SYSDIR\powercfg.exe" /setactive SCHEME_CURRENT'
      Pop $R6
      Delete "$R0"
    ${endif}
    ; Le voci di «Apri con» le scrive Filo (src/main/aperturaDalSistema.js), e l'installatore da se' non le conosce (#4487).
    ; Una per famiglia di src/shared/tipiDiFile.js; un'estensione che rimanda a una classe tolta Windows la ignora.
    DeleteRegKey HKCU "Software\Classes\Filo.Pagina"
    DeleteRegKey HKCU "Software\Classes\Filo.Foto"
    DeleteRegKey HKCU "Software\Classes\Filo.Pdf"
    DeleteRegKey HKCU "Software\Classes\Filo.Video"
    DeleteRegKey HKCU "Software\Classes\Filo.Audio"
    DeleteRegKey HKCU "Software\Classes\Filo.PaginaWeb"
    DeleteRegKey HKCU "Software\Classes\Filo.Documento"
    DeleteRegKey HKCU "Software\Classes\Filo.Firmato"
    DeleteRegKey HKCU "Software\Classes\Filo.Foglio"
    DeleteRegKey HKCU "Software\Classes\Filo.Archivio"
    DeleteRegKey HKCU "Software\Classes\Filo.Codice"
    DeleteRegKey HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Filo"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Filo"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${endif}
!macroend
