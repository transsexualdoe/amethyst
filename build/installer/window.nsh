# The window around the pages: its size, colours, picture and buttons.

!include LogicLib.nsh
!include nsDialogs.nsh

!define SWP_NOZORDER_NOACTIVATE 0x14
!define HEIGHT 412
!define OPEN_HEIGHT 540
!define /ifndef WS_BORDER 0x00800000

Var TitleFont
Var TextFont
Var FrameWidth
Var FrameHeight
Var MainPicture
Var LeavePicture
Var IsFinished

!macro Place HWND X Y WIDTH HEIGHT
  System::Call 'user32::SetWindowPos(p ${HWND}, p 0, i ${X}, i ${Y}, i ${WIDTH}, i ${HEIGHT}, i ${SWP_NOZORDER_NOACTIVATE})'
!macroend
!define Place "!insertmacro Place"

# Takes a border away. -16 is the style and -20 the extended one.
!macro WithoutStyle HWND KIND STYLE
  System::Call 'user32::GetWindowLong(p ${HWND}, i ${KIND}) i.r0'
  IntOp $1 ${STYLE} ~
  IntOp $0 $0 & $1
  System::Call 'user32::SetWindowLong(p ${HWND}, i ${KIND}, i r0)'
!macroend
!macro WithoutBorder HWND
  !insertmacro WithoutStyle ${HWND} -16 ${WS_BORDER}
  !insertmacro WithoutStyle ${HWND} -20 ${WS_EX_CLIENTEDGE}
  !insertmacro WithoutStyle ${HWND} -20 ${WS_EX_STATICEDGE}
  # 0x37 makes Windows measure the control again.
  System::Call 'user32::SetWindowPos(p ${HWND}, p 0, i 0, i 0, i 0, i 0, i 0x37)'
!macroend
!define WithoutBorder "!insertmacro WithoutBorder"

!macro Hide HWND
  ShowWindow ${HWND} ${SW_HIDE}
!macroend
!define Hide "!insertmacro Hide"

!macro HideItem ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  ShowWindow $0 ${SW_HIDE}
!macroend
!define HideItem "!insertmacro HideItem"

# Makes a control that shows a picture, still without one and hidden.
!macro CreatePicture PARENT RESULT
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i ${WS_CHILD}|${WS_CLIPSIBLINGS}|${SS_BITMAP}, i 0, i 0, i 0, i 0, p ${PARENT}, p 0, p 0, p 0) p.r0'
  StrCpy ${RESULT} $0
!macroend
!define CreatePicture "!insertmacro CreatePicture"

!macro SetPicture HWND PICTURE
  File "/oname=$PLUGINSDIR\${PICTURE}.bmp" "${BUILD_RESOURCES_DIR}\installer\${PICTURE}.bmp"
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\${PICTURE}.bmp", i ${IMAGE_BITMAP}, i 0, i 0, i ${LR_LOADFROMFILE}) p.r0'
  SendMessage ${HWND} ${STM_SETIMAGE} ${IMAGE_BITMAP} $0
!macroend
!define SetPicture "!insertmacro SetPicture"

# Lays a picture over a button of the same size. Windows passes clicks on a picture on to what is below, so the button
# still works, and it is a real one for the keyboard and for screen readers.
!macro PictureButton HWND IMAGE PICTURE TEXT X Y WIDTH HEIGHT
  SendMessage ${HWND} ${WM_SETTEXT} 0 "STR:${TEXT}"
  ${NSD_AddStyle} ${HWND} ${WS_CLIPSIBLINGS}
  ${Place} ${HWND} ${X} ${Y} ${WIDTH} ${HEIGHT}
  ShowWindow ${HWND} ${SW_SHOW}
  ${SetPicture} ${IMAGE} ${PICTURE}
  # To the front, and visible.
  System::Call 'user32::SetWindowPos(p ${IMAGE}, p 0, i ${X}, i ${Y}, i ${WIDTH}, i ${HEIGHT}, i 0x50)'
!macroend
!define PictureButton "!insertmacro PictureButton"

# The purple button in the middle.
!macro MainButton PICTURE TEXT
  ${PictureButton} $mui.Button.Next $MainPicture ${PICTURE} "${TEXT}" 140 276 200 44
!macroend
!define MainButton "!insertmacro MainButton"

# The small dark one below it, to leave.
!macro LeaveButton PICTURE TEXT
  ${PictureButton} $mui.Button.Cancel $LeavePicture ${PICTURE} "${TEXT}" 192 362 96 32
!macroend
!define LeaveButton "!insertmacro LeaveButton"

# The line between the logo and the button.
!macro Title TEXT
  SendMessage $mui.Header.Text ${WM_SETTEXT} 0 "STR:${TEXT}"
!macroend
!define Title "!insertmacro Title"

# Starts a page that has only a line of text below the button.
!macro TextPage TEXT
  nsDialogs::Create 1018
  Pop $0
  SetCtlColors $0 "${INK}" "${CANVAS}"
  ${Place} $0 0 328 480 28
  ${NSD_CreateLabel} 0 0 480 20 "${TEXT}"
  Pop $0
  ${NSD_AddStyle} $0 ${SS_CENTER}
  ${Paint} $0 "${DIM}"
!macroend
!define TextPage "!insertmacro TextPage"

# Every page starts without buttons and shows its own.
!macro HideButtons
  ${Hide} $mui.Button.Next
  ${Hide} $mui.Button.Back
  ${Hide} $mui.Button.Cancel
  ${Hide} $MainPicture
  ${Hide} $LeavePicture
!macroend
!define HideButtons "!insertmacro HideButtons"

!macro Paint HWND COLOR
  SetCtlColors ${HWND} "${COLOR}" "${CANVAS}"
  SendMessage ${HWND} ${WM_SETFONT} $TextFont 1
!macroend
!define Paint "!insertmacro Paint"

Function ${UN}dressWindow
  InitPluginsDir
  StrCpy $IsFinished 0
  CreateFont $TitleFont "Segoe UI Semibold" 13 600
  CreateFont $TextFont "Segoe UI" 9 400

  # Asks for the dark versions of the controls. The function has only a number, and is there since Windows 10 1809.
  ${If} ${AtLeastBuild} 17763
    System::Call 'uxtheme::#135(i 2)'
  ${EndIf}

  # A dark title bar in the colour of the window. Older versions of Windows ignore what they do not know.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i ${CANVAS_BGR}, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 36, *i ${INK_BGR}, i 4)'
  SetCtlColors $HWNDPARENT "${INK}" "${CANVAS}"

  # What the title bar and the borders add to the size.
  System::Call '*(i 0, i 0, i 0, i 0) p.r1'
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -16) i.r2'
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -20) i.r3'
  System::Call 'user32::AdjustWindowRectEx(p r1, i r2, i 0, i r3)'
  System::Call '*$1(i.r2, i.r3, i.r4, i.r5)'
  System::Free $1
  IntOp $FrameWidth $4 - $2
  IntOp $FrameHeight $5 - $3

  # In the middle of the screen.
  System::Call 'user32::GetSystemMetrics(i 0) i.r2'
  System::Call 'user32::GetSystemMetrics(i 1) i.r3'
  IntOp $4 480 + $FrameWidth
  IntOp $5 ${HEIGHT} + $FrameHeight
  IntOp $2 $2 - $4
  IntOp $2 $2 / 2
  IntOp $3 $3 - $5
  IntOp $3 $3 / 2
  ${Place} $HWNDPARENT $2 $3 $4 $5

  ${CreatePicture} $HWNDPARENT $1
  ${SetPicture} $1 top
  ${Place} $1 0 0 480 236
  ShowWindow $1 ${SW_SHOW}
  ${CreatePicture} $HWNDPARENT $MainPicture
  ${CreatePicture} $HWNDPARENT $LeavePicture

  # Lines, header background and branding of the ordinary wizard.
  ${HideItem} 1028
  ${HideItem} 1034
  ${HideItem} 1035
  ${HideItem} 1036
  ${HideItem} 1039
  ${HideItem} 1045
  ${HideItem} 1256

  ${HideItem} 1038
  # Every page has its own way to leave or go on.
  ${Place} $mui.Button.Back 0 -100 96 32

  ${NSD_AddStyle} $mui.Header.Text ${SS_CENTER}
  ${Place} $mui.Header.Text 0 238 480 28
  SendMessage $mui.Header.Text ${WM_SETFONT} $TitleFont 1

  # The pages are put where this invisible control is.
  GetDlgItem $0 $HWNDPARENT 1018
  ${Place} $0 0 328 480 220
FunctionEnd

# Makes the window longer or shorter. The new height is on the stack.
Function ${UN}setHeight
  Pop $0
  IntOp $0 $0 + $FrameHeight
  IntOp $1 480 + $FrameWidth
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i r1, i r0, i 0x16)'
FunctionEnd

# Leaving after the work is done is no failure.
Function ${UN}closeWindow
  ${If} $IsFinished == 1
    SetErrorLevel 0
  ${EndIf}
FunctionEnd

Function ${UN}showProgress
  SetAutoClose true
  !ifdef BUILD_UNINSTALLER
    ${Title} "Removing Amethyst…"
  !else
    ${Title} "Installing Amethyst…"
  !endif
  Push ${HEIGHT}
  Call ${UN}setHeight
  ${HideButtons}
  # Without a picture, because it is grey until something fails. Then the wizard makes it work, and says what happened.
  System::Call 'uxtheme::SetWindowTheme(p $mui.Button.Cancel, w "DarkMode_Explorer", p 0)'
  SetCtlColors $mui.Button.Cancel "${INK}" "${CANVAS}"
  ${Place} $mui.Button.Cancel 192 362 96 32
  ShowWindow $mui.Button.Cancel ${SW_SHOW}
  ${Hide} $mui.InstFilesPage.Log
  ${Hide} $mui.InstFilesPage.ShowLogButton
  ${Paint} $mui.InstFilesPage.Text "${DIM}"
  # Its own kind of text takes the same bits as the one in the middle.
  !insertmacro WithoutStyle $mui.InstFilesPage.Text -16 0x1F
  ${NSD_AddStyle} $mui.InstFilesPage.Text ${SS_CENTER}
  ${Place} $mui.InstFilesPage.Text 40 40 400 36
  SetCtlColors $mui.InstFilesPage "${INK}" "${CANVAS}"
  ${Place} $mui.InstFilesPage 0 276 480 80
  System::Call 'uxtheme::SetWindowTheme(p $mui.InstFilesPage.ProgressBar, w "", w "")'
  ${WithoutBorder} $mui.InstFilesPage.ProgressBar
  SendMessage $mui.InstFilesPage.ProgressBar ${PBM_SETBARCOLOR} 0 ${ACCENT_BGR}
  SendMessage $mui.InstFilesPage.ProgressBar ${PBM_SETBKCOLOR} 0 ${RAISED_BGR}
  ${Place} $mui.InstFilesPage.ProgressBar 100 20 280 6
FunctionEnd
