; Script generated for Inno Setup Compiler
#define MyAppName "School Fee Manager"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "QuantumAi"
#define MyAppExeName "School Fee Manager.exe"

[Setup]
AppId={{D8147BC3-6A15-4D54-B1F7-3B21FE9A1D8E}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL=https://quantumai-snowy.vercel.app/
AppSupportURL=https://quantumai-snowy.vercel.app/
AppUpdatesURL=https://quantumai-snowy.vercel.app/
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
SetupIconFile=assets\School-Fee-Manager.ico
OutputDir=..\Distributed Software
OutputBaseFilename=School-Fee-Manager-Setup-v1.0.0

Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
CloseApplications=force
RestartApplications=no



[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "dist\School Fee Manager.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\engine.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "assets\School-Fee-Manager.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\School-Fee-Manager.ico"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\School-Fee-Manager.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{userappdata}\SchoolFeeManager"
Type: filesandordirs; Name: "{app}"

[Code]
procedure KillAppProcesses();
var
  AppPath: string;
  PsCmd: string;
  ResultCode: Integer;
begin
  AppPath := ExpandConstant('{app}');
  
  // Terminate any engine.exe or School Fee Manager.exe running from this installation directory
  PsCmd := '$target = ''' + AppPath + '''; ' +
    'Get-CimInstance Win32_Process | Where-Object { ' +
    '  ($_.Name -ieq ''engine.exe'' -or $_.Name -ieq ''School Fee Manager.exe'') -and ' +
    '  ($_.ExecutablePath -like ($target + ''*'') -or $_.CommandLine -like (''*'' + $target + ''*'')) ' +
    '} | ForEach-Object { ' +
    '  try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} ' +
    '}; ' +
    'Start-Sleep -Milliseconds 300';

  Exec('powershell.exe', '-NoProfile -NonInteractive -WindowStyle Hidden -Command "' + PsCmd + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(400);
end;


function InitializeUninstall(): Boolean;
begin
  KillAppProcesses();
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  AppDataDir: string;
  AppDir: string;
begin
  if CurUninstallStep = usUninstall then
  begin
    KillAppProcesses();
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    KillAppProcesses();

    // 1. Delete Application Data (%APPDATA%\SchoolFeeManager\) on Uninstall
    AppDataDir := ExpandConstant('{userappdata}\SchoolFeeManager');
    if DirExists(AppDataDir) then
    begin
      DelTree(AppDataDir, True, True, True);
    end;

    // 2. Remove the Installed Application Directory ({app} -> %LOCALAPPDATA%\Programs\School Fee Manager\)
    AppDir := ExpandConstant('{app}');
    if DirExists(AppDir) then
    begin
      DelTree(AppDir, True, True, True);
    end;
  end;
end;




