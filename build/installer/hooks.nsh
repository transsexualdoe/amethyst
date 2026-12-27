# Three pages of the wizard have no place to add something, so these stand in for them.

!ifdef BUILD_UNINSTALLER
  # The same as the original, except for the function that shows it.
  !macroundef MUI_UNPAGE_INSTFILES
  !macro MUI_UNPAGE_INSTFILES
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.showProgress
    !insertmacro MUI_UNPAGE_INIT
    !insertmacro MUI_PAGEDECLARATION_INSTFILES
  !macroend

  # un.showFinish takes its place.
  !macroundef MUI_UNPAGE_FINISH
  !macro MUI_UNPAGE_FINISH
  !macroend
!else
  # The main page asks for the folder as well. This one appears only where that was skipped, such as after Windows
  # gave its permission to install for everyone.
  !macroundef MUI_PAGE_DIRECTORY
  !macro MUI_PAGE_DIRECTORY
    Page custom showSecond leaveMain

    Function skipSecond
      !insertmacro MUI_PAGE_FUNCTION_CUSTOM PRE
      ${If} $IsMainShown == 1
        Abort
      ${EndIf}
    FunctionEnd
  !macroend
!endif
