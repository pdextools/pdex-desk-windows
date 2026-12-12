; PDex + PDex Desk installer extras (v1.0.4)
; Remove an old "Open with" choice for PDex file types so the PDex logos show, then refresh Explorer icons.
!macro customInstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.psheet\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdexsheet\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdoc\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdexdoc\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pslides\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdexslide\UserChoice"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.ziv\UserChoice"
  ; v1.0.7: PDex Pack files (.pdpack)
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdpack\UserChoice"
  ; v1.0.3: shortcuts with their own logo for each PDex app (Desktop + Start Menu)
  ; old 1.0.0 shortcut name
  Delete "$DESKTOP\PDEX-Desk.lnk"
  Delete "$SMPROGRAMS\PDEX-Desk.lnk"
  CreateDirectory "$SMPROGRAMS\PDex"
  ; v1.0.4: the PDex app (pdex.me tools) is installed together with PDex Desk
  CreateShortCut "$SMPROGRAMS\PDex\PDex.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=pdex" "$INSTDIR\resources\apps\pdex.ico" 0
  CreateShortCut "$DESKTOP\PDex.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=pdex" "$INSTDIR\resources\apps\pdex.ico" 0
  CreateShortCut "$SMPROGRAMS\PDex\PDex Sheets.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=sheets" "$INSTDIR\resources\apps\sheets.ico" 0
  CreateShortCut "$SMPROGRAMS\PDex\PDex Writer.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=writer" "$INSTDIR\resources\apps\writer.ico" 0
  CreateShortCut "$SMPROGRAMS\PDex\PDex Slides.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=slides" "$INSTDIR\resources\apps\slides.ico" 0
  CreateShortCut "$SMPROGRAMS\PDex\PDex Drive.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=drive" "$INSTDIR\resources\apps\drive.ico" 0
  CreateShortCut "$SMPROGRAMS\PDex\PDex Pack.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=pack" "$INSTDIR\resources\apps\pack.ico" 0
  CreateShortCut "$DESKTOP\PDex Sheets.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=sheets" "$INSTDIR\resources\apps\sheets.ico" 0
  CreateShortCut "$DESKTOP\PDex Writer.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=writer" "$INSTDIR\resources\apps\writer.ico" 0
  CreateShortCut "$DESKTOP\PDex Slides.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=slides" "$INSTDIR\resources\apps\slides.ico" 0
  CreateShortCut "$DESKTOP\PDex Drive.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--open=drive" "$INSTDIR\resources\apps\drive.ico" 0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ExecWait '"$SYSDIR\ie4uinit.exe" -show'
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\PDex\PDex.lnk"
  Delete "$DESKTOP\PDex.lnk"
  Delete "$SMPROGRAMS\PDex\PDex Sheets.lnk"
  Delete "$SMPROGRAMS\PDex\PDex Writer.lnk"
  Delete "$SMPROGRAMS\PDex\PDex Slides.lnk"
  Delete "$SMPROGRAMS\PDex\PDex Drive.lnk"
  Delete "$SMPROGRAMS\PDex\PDex Pack.lnk"
  RMDir "$SMPROGRAMS\PDex"
  Delete "$DESKTOP\PDex Sheets.lnk"
  Delete "$DESKTOP\PDex Writer.lnk"
  Delete "$DESKTOP\PDex Slides.lnk"
  Delete "$DESKTOP\PDex Drive.lnk"
!macroend
