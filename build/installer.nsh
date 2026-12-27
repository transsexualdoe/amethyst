# The look of the installer and the uninstaller. electron-builder includes this file by its name, before its own
# script, and that script inserts the macros below between its pages. What is installed, and how, stays with electron-builder.

!define CANVAS "0B0A0F"
!define INK "F4F2F8"
!define DIM "B0ABBF"
# Windows wants these backwards: blue, green, red.
!define ACCENT_BGR 0xF755A8
!define RAISED_BGR 0x23181B
!define CANVAS_BGR 0x0F0A0B
!define INK_BGR 0xF8F2F4

!define MUI_BGCOLOR "${CANVAS}"
!define MUI_TEXTCOLOR "${INK}"
!define MUI_INSTFILESPAGE_PROGRESSBAR "smooth"

!ifdef BUILD_UNINSTALLER
  !define UN "un."
  !define MUI_CUSTOMFUNCTION_UNGUIINIT "un.dressWindow"
  !define MUI_CUSTOMFUNCTION_UNABORT "un.closeWindow"
!else
  !define UN ""
  !define MUI_CUSTOMFUNCTION_GUIINIT "dressWindow"
  !define MUI_CUSTOMFUNCTION_ABORT "closeWindow"
!endif

!macro customWelcomePage
  !include "installer\hooks.nsh"
  Var IsMainShown
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW showMain
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE leaveMain
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW showProgress
!macroend

# The functions of all pages use what the wizard declares with each of its pages, so they come after the last one.
!macro customFinishPage
  Page custom showFinish openApp
  !include "installer\window.nsh"
  !include "installer\install-pages.nsh"
!macroend

!macro customUnWelcomePage
  !include "installer\hooks.nsh"
  UninstPage custom un.showQuestion
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.showWho
!macroend

!macro customUninstallPage
  UninstPage custom un.showFinish
  !include "installer\window.nsh"
  !include "installer\uninstall-pages.nsh"
!macroend
