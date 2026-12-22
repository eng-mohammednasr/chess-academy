# Chess Academy Setup Script (Inno Setup 6)
# Optional: compile with ISCC.exe if Inno Setup is installed.
[Setup]
AppName=Chess Academy
AppVersion=2.0
DefaultDirName={localappdata}\ChessAcademy
DefaultGroupName=Chess Academy
OutputDir=D:\chess-academy\setup
OutputBaseFilename=ChessAcademy-Setup-Inno
Compression=lzma
SolidCompression=yes
SetupIconFile=D:\chess-academy\src\app.ico
PrivilegesRequired=lowest

[Files]
Source: "D:\chess-academy\*"; DestDir: "{app}"; Excludes: ".git\*,.userdata\*,setup\*"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{group}\Chess Academy"; Filename: "{app}\ChessAcademy.exe"; IconFilename: "{app}\src\app.ico"
Name: "{autodesktop}\Chess Academy"; Filename: "{app}\ChessAcademy.exe"; IconFilename: "{app}\src\app.ico"

[Run]
Filename: "{app}\ChessAcademy.exe"; Description: "Launch Chess Academy"; Flags: nowait postinstall skipifsilent
