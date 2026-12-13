; Custom NSIS hooks for ALTHAF FOOD COURT Windows Installer
; Replaces electron-builder getProcessInfo.nsh (which calls GetModuleFileNameExW with *i $R8 and triggers 0xc0000005 in System.dll on Windows 11).

!macro preInit
  InitPluginsDir
!macroend

!macro customCheckAppRunning
  nsExec::Exec '"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" | "$SYSDIR\find.exe" /I "${APP_EXECUTABLE_FILENAME}"'
  Pop $R0
  ${If} $R0 == 0
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Sleep 800
  ${EndIf}
!macroend
