# The pages of the uninstaller.

!macro Option HWND Y CAPTION CLICK
  System::Call 'uxtheme::SetWindowTheme(p ${HWND}, w "DarkMode_Explorer", p 0)'
  !insertmacro WithoutStyle ${HWND} -16 ${BS_MULTILINE}
  SetCtlColors ${HWND} "${INK}" "${CANVAS}"
  ${Place} ${HWND} 120 ${Y} 16 16
  ${NSD_CreateLabel} 144 ${Y} 300 18 "${CAPTION}"
  Pop $0
  ${Paint} $0 "${INK}"
  ${NSD_OnClick} $0 ${CLICK}
!macroend

Function un.showQuestion
  ${Title} "Uninstall Amethyst?"
  ${TextPage} "Your music, playlists and settings stay on this PC."
  ${HideButtons}
  ${MainButton} uninstall "Uninstall"
  ${LeaveButton} cancel "Cancel"
  nsDialogs::Show
FunctionEnd

# electron-builder's page that asks which one to remove. It appears only if Amethyst is installed twice.
Function un.showWho
  ${Title} "Amethyst is here twice. Which one should go?"
  Push ${OPEN_HEIGHT}
  Call un.setHeight
  SetCtlColors $MultiUser.InstallModePage "${INK}" "${CANVAS}"
  ${Hide} $MultiUser.InstallModePage.Text
  !insertmacro Option $MultiUser.InstallModePage.CurrentUser 6 "The one for just me" un.clickMe
  !insertmacro Option $MultiUser.InstallModePage.AllUsers 34 "The one for everyone on this PC" un.clickEveryone
  ${Paint} $RadioButtonLabel1 "${DIM}"
  ${Place} $RadioButtonLabel1 120 70 320 80
  ${HideButtons}
  ${MainButton} uninstall "Uninstall"
FunctionEnd

Function un.clickMe
  Pop $0
  SendMessage $MultiUser.InstallModePage.CurrentUser ${BM_CLICK} 0 0
FunctionEnd

Function un.clickEveryone
  Pop $0
  SendMessage $MultiUser.InstallModePage.AllUsers ${BM_CLICK} 0 0
FunctionEnd

Function un.showFinish
  StrCpy $IsFinished 1
  ${Title} "Amethyst was removed"
  ${TextPage} "Your music, playlists and settings are still here."
  ${HideButtons}
  ${MainButton} done "Close"
  nsDialogs::Show
FunctionEnd
