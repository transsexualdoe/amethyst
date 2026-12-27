# The pages of the installer. The main one is electron-builder's page that asks for whom to install, which also gets
# Windows' permission to install for everyone. Here it gets another look, and the choice of the folder.

Var ChosenFolder
Var IsOpen
Var PathLabel
Var SpaceLabel
Var FreeMegabytes
Var NeededMegabytes
Var Toggle
Var TogglePicture
Var ChangeButton
Var ChangePicture
Var MeLabel
Var MePicture
Var EveryoneLabel
Var EveryonePicture

# The round part of an option is a picture as well, on top of the real one.
!macro Option HWND IMAGE LABEL X CAPTION WIDTH CLICK
  !insertmacro WithoutStyle ${HWND} -16 ${BS_MULTILINE}
  ${NSD_AddStyle} ${HWND} ${WS_CLIPSIBLINGS}
  SetCtlColors ${HWND} "${INK}" "${CANVAS}"
  ${Place} ${HWND} ${X} 74 16 16
  ${NSD_OnClick} ${HWND} changeWho
  ${CreatePicture} $MultiUser.InstallModePage ${IMAGE}
  System::Call 'user32::SetWindowPos(p ${IMAGE}, p 0, i ${X}, i 74, i 16, i 16, i 0x10)'
  IntOp $0 ${X} + 24
  ${NSD_CreateLabel} $0 74 ${WIDTH} 18 "${CAPTION}"
  Pop ${LABEL}
  ${Paint} ${LABEL} "${INK}"
  ${NSD_OnClick} ${LABEL} ${CLICK}
!macroend

Function showMain
  StrCpy $IsMainShown 1
  StrCpy $ChosenFolder ""
  SetCtlColors $MultiUser.InstallModePage "${INK}" "${CANVAS}"
  ${Hide} $MultiUser.InstallModePage.Text
  Call addFolder

  !insertmacro Option $MultiUser.InstallModePage.CurrentUser $MePicture $MeLabel 84 "Just me" 90 clickMe
  !insertmacro Option $MultiUser.InstallModePage.AllUsers $EveryonePicture $EveryoneLabel 210 "Everyone on this PC" 150 clickEveryone
  ${Paint} $RadioButtonLabel1 "${DIM}"
  ${NSD_AddStyle} $RadioButtonLabel1 ${SS_CENTER}
  ${Place} $RadioButtonLabel1 40 154 400 50

  Call showChoice
  Call showAdvanced
FunctionEnd

Function showSecond
  Call skipSecond
  StrCpy $ChosenFolder ""
  nsDialogs::Create 1018
  Pop $0
  SetCtlColors $0 "${INK}" "${CANVAS}"
  Call addFolder
  ${If} $installMode == "all"
    ${NSD_CreateLabel} 40 74 400 18 "For everyone on this PC"
  ${Else}
    ${NSD_CreateLabel} 40 74 400 18 "Just for you"
  ${EndIf}
  Pop $MeLabel
  ${NSD_AddStyle} $MeLabel ${SS_CENTER}
  ${Paint} $MeLabel "${INK}"
  Call showFolder
  Call showAdvanced
  nsDialogs::Show
FunctionEnd

Function clickMe
  Pop $0
  SendMessage $MultiUser.InstallModePage.CurrentUser ${BM_CLICK} 0 0
FunctionEnd

Function clickEveryone
  Pop $0
  SendMessage $MultiUser.InstallModePage.AllUsers ${BM_CLICK} 0 0
FunctionEnd

# The button, the folder below it, and what both pages have under "Advanced".
Function addFolder
  ${Title} ""
  ${HideButtons}
  ${MainButton} install "Install"
  StrCpy $IsOpen 0

  # A long path is shortened in the middle.
  ${NSD_CreateLabel} 40 0 400 18 ""
  Pop $PathLabel
  ${NSD_AddStyle} $PathLabel ${SS_CENTER}|${SS_PATHELLIPSIS}|${SS_NOPREFIX}
  ${Paint} $PathLabel "${DIM}"

  ${NSD_CreateButton} 0 0 0 0 ""
  Pop $Toggle
  ${NSD_OnClick} $Toggle toggleAdvanced
  System::Call 'user32::GetParent(p $Toggle) p.r2'
  ${CreatePicture} $2 $TogglePicture

  ${NSD_CreateButton} 0 0 0 0 ""
  Pop $ChangeButton
  ${NSD_OnClick} $ChangeButton changeFolder
  ${CreatePicture} $2 $ChangePicture
  ${PictureButton} $ChangeButton $ChangePicture folder "Change folder…" 84 108 132 32

  ${NSD_CreateLabel} 228 116 220 18 ""
  Pop $SpaceLabel
  ${Paint} $SpaceLabel "${DIM}"
FunctionEnd

Function toggleAdvanced
  Pop $0
  IntOp $IsOpen 1 - $IsOpen
  Call showAdvanced
FunctionEnd

# Opens or closes the part under "Advanced". What is closed is hidden too, so that the Tab key skips it.
Function showAdvanced
  ${If} $IsOpen == 1
    ${PictureButton} $Toggle $TogglePicture advanced-open "Advanced, open" 174 28 132 28
    StrCpy $3 ${SW_SHOW}
    Push ${OPEN_HEIGHT}
  ${Else}
    ${PictureButton} $Toggle $TogglePicture advanced-closed "Advanced, closed" 174 28 132 28
    StrCpy $3 ${SW_HIDE}
    Push ${HEIGHT}
  ${EndIf}
  Call setHeight
  ShowWindow $MultiUser.InstallModePage.CurrentUser $3
  ShowWindow $MultiUser.InstallModePage.AllUsers $3
  ShowWindow $MePicture $3
  ShowWindow $EveryonePicture $3
  ShowWindow $MeLabel $3
  ShowWindow $EveryoneLabel $3
  ShowWindow $RadioButtonLabel1 $3

  # To install for everyone, the folder is asked for after Windows gave its permission.
  ${If} $installMode == "all"
  ${AndIfNot} ${UAC_IsAdmin}
    ${Place} $SpaceLabel 176 116 220 18
    ShowWindow $SpaceLabel $3
    StrCpy $3 ${SW_HIDE}
  ${Else}
    ${Place} $SpaceLabel 228 116 220 18
    ShowWindow $SpaceLabel $3
  ${EndIf}
  ShowWindow $ChangeButton $3
  ShowWindow $ChangePicture $3
FunctionEnd

Function changeWho
  # electron-builder's own function takes the option from the stack, and explains it below.
  Call InstModeChange
  StrCpy $ChosenFolder ""
  Call showChoice
  Call showAdvanced
FunctionEnd

Function showChoice
  SendMessage $MultiUser.InstallModePage.AllUsers ${BM_GETCHECK} 0 0 $4
  ${If} $4 == ${BST_CHECKED}
    !insertmacro setInstallModePerAllUsers
    ${SetPicture} $EveryonePicture radio-on
    ${SetPicture} $MePicture radio-off
  ${Else}
    !insertmacro setInstallModePerUser
    ${SetPicture} $EveryonePicture radio-off
    ${SetPicture} $MePicture radio-on
  ${EndIf}
  Call showFolder
FunctionEnd

# Shows the folder, and how much space there is.
Function showFolder
  ${If} $ChosenFolder != ""
    StrCpy $INSTDIR $ChosenFolder
  ${EndIf}
  SendMessage $PathLabel ${WM_SETTEXT} 0 "STR:$INSTDIR"

  SectionGetSize 0 $NeededMegabytes
  IntOp $NeededMegabytes $NeededMegabytes / 1024
  ${GetRoot} "$INSTDIR" $0
  StrCpy $FreeMegabytes ""
  System::Call 'kernel32::GetDiskFreeSpaceEx(t "$0\", *l .r1, p 0, p 0) i.r2'
  ${If} $2 <> 0
    System::Int64Op $1 / 1048576
    Pop $FreeMegabytes
    IntOp $1 $FreeMegabytes / 1024
    SendMessage $SpaceLabel ${WM_SETTEXT} 0 "STR:Needs $NeededMegabytes MB, $1 GB free"
  ${Else}
    SendMessage $SpaceLabel ${WM_SETTEXT} 0 "STR:Needs $NeededMegabytes MB"
  ${EndIf}
FunctionEnd

Function changeFolder
  Pop $0
  ${GetParent} "$INSTDIR" $0
  nsDialogs::SelectFolderDialog "Where should Amethyst go?" "$0"
  Pop $0
  ${If} $0 != error
    # Always a folder of its own, because uninstalling removes the whole folder.
    ${GetFileName} "$0" $1
    ${If} $1 != "${APP_FILENAME}"
      StrCpy $1 $0 1 -1
      ${If} $1 == "\"
        StrCpy $0 $0 -1
      ${EndIf}
      StrCpy $0 "$0\${APP_FILENAME}"
    ${EndIf}
    StrCpy $ChosenFolder $0
    Call showFolder
  ${EndIf}
FunctionEnd

Function leaveMain
  # electron-builder has just put the usual folder back.
  ${If} $ChosenFolder != ""
    StrCpy $INSTDIR $ChosenFolder
  ${EndIf}
  ${If} $FreeMegabytes != ""
  ${AndIf} $FreeMegabytes < $NeededMegabytes
    MessageBox MB_OK|MB_ICONEXCLAMATION "There is not enough space for Amethyst in this folder. Choose another one under Advanced."
    Abort
  ${EndIf}
FunctionEnd

Function showFinish
  StrCpy $IsFinished 1
  ${Title} "Amethyst is ready"
  ${TextPage} "You will find it in the Start menu."
  ${HideButtons}
  ${MainButton} open "Open Amethyst"
  EnableWindow $mui.Button.Cancel 1
  ${LeaveButton} close "Close"
  nsDialogs::Show
FunctionEnd

Function openApp
  ${If} ${isUpdated}
    StrCpy $1 "--updated"
  ${Else}
    StrCpy $1 ""
  ${EndIf}
  # Not as an administrator, even if the installer is one.
  ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
FunctionEnd
