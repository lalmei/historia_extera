# Builds the Windows app as one zip: a folder to unzip anywhere, with nothing to install.
#
#   powershell -ExecutionPolicy Bypass -File tools/build_windows_release.ps1
#
# Needs the .NET 10 SDK, and Node.js with the viewer's packages installed (`make install`).
# Written for Windows PowerShell 5.1, which every Windows has, and for PowerShell 7.
# This file stays plain ASCII: 5.1 reads a script without a byte order mark as ANSI.

param([string] $Output = 'build/release')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Invoke-Tool([string] $what, [scriptblock] $run) {
    Write-Host $what
    & $run
    if ($LASTEXITCODE -ne 0) { throw "$what failed with code $LASTEXITCODE" }
}

$version = [regex]::Match((Get-Content -Raw pyproject.toml), '(?m)^version = "(\d+\.\d+\.\d+)"').Groups[1].Value
if (-not $version) { throw 'could not read the project version from pyproject.toml' }

# Everything in viewer/public ends up in the archive, and a developer's own worlds live there.
# The build leaves worlds/ out. Anything else git does not know stops it.
$strangers = @(git status --porcelain --ignored --untracked-files=all -- viewer/public |
    Where-Object { $_ -match '^(\?\?|!!)' -and $_ -notmatch 'viewer/public/worlds/' })
if ($strangers.Count) { throw "files that are not part of the project are in viewer/public:`n$($strangers -join "`n")" }

$commit = (git rev-parse HEAD).Trim()
if (@(git status --porcelain).Count) {
    Write-Warning 'there are uncommitted changes: this archive must not be published, its source is nowhere'
    $commit += ' with uncommitted changes'
}
$source = (git remote get-url origin) -replace '\.git$', ''

$stage = Join-Path $root 'build/windows'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
$app = Join-Path $stage 'Historia Extera'
New-Item -ItemType Directory -Force $app | Out-Null

$env:HISTORIA_APP = '1'
try {
    Push-Location viewer
    Invoke-Tool 'Building the viewer' { npm run build -- --outDir "$app/viewer" }
}
finally {
    Pop-Location
    Remove-Item Env:HISTORIA_APP
}

# A continuous integration build writes no path of this computer into the program.
Invoke-Tool 'Building the app' {
    dotnet publish src/HistoryEngine.Windows -c Release -o "$stage/publish" -p:ContinuousIntegrationBuild=true --nologo -v quiet
}
Copy-Item "$stage/publish/Historia Extera.exe" $app

# What each part asks to travel with it.
$licences = Join-Path $app 'licences'
New-Item -ItemType Directory $licences | Out-Null
Copy-Item LICENSE "$licences/Historia Extera - LICENSE.txt"
Copy-Item NOTICE "$licences/Historia Extera - NOTICE.txt"
Copy-Item src/HistoryEngine/Naming/Corpora/LICENSES.md "$licences/Name lists - LICENSES.md"
$packages = (dotnet nuget locals global-packages --list) -replace '^[^:]+:\s*', ''
$assets = Get-Content -Raw src/HistoryEngine.Windows/obj/project.assets.json | ConvertFrom-Json
$webView = ($assets.libraries.PSObject.Properties.Name | Where-Object { $_ -like 'Microsoft.Web.WebView2/*' }).Split('/')[1]
Copy-Item "$packages/microsoft.web.webview2/$webView/LICENSE.txt" "$licences/WebView2 - LICENSE.txt"
Copy-Item "$packages/microsoft.web.webview2/$webView/NOTICE.txt" "$licences/WebView2 - NOTICE.txt"
foreach ($pack in 'Microsoft.NETCore.App', 'Microsoft.AspNetCore.App', 'Microsoft.WindowsDesktop.App') {
    $used = $assets.project.frameworks.PSObject.Properties.Value.downloadDependencies |
        Where-Object { $_.name -eq "$pack.Runtime.win-x64" }
    $used = [regex]::Match($used.version, '\d+\.\d+\.\d+').Value
    foreach ($file in Get-ChildItem "$packages/$($pack.ToLower()).runtime.win-x64/$used" -File | Where-Object { $_.Name -match '^(LICENSE|THIRD-PARTY-NOTICES)' }) {
        Copy-Item $file.FullName "$licences/$pack - $($file.Name)"
    }
}
foreach ($package in 'react', 'react-dom', 'scheduler', 'astro', '@astrojs/react', 'tailwindcss') {
    Copy-Item "viewer/node_modules/$package/LICENSE" "$licences/$($package -replace '[@]', '' -replace '/', '-') - LICENSE.txt"
}

$readme = (Get-Content -Raw -Encoding UTF8 src/HistoryEngine.Windows/README.txt) `
    -replace '\{version\}', $version -replace '\{source\}', $source -replace '\{commit\}', $commit
[IO.File]::WriteAllText("$app/README.txt", $readme, (New-Object Text.UTF8Encoding $true))

# The checks that matter most, on the files that would really be handed out.
$files = @(Get-ChildItem $app -Recurse -File)
$worlds = @($files | Where-Object { $_.Name -match '\.(hxw|json\.gz|state\.gz|orogen|log)$' -or $_.FullName -match '[\\/]worlds[\\/]' })
if ($worlds.Count) { throw "a world would be handed out: $($worlds.FullName -join ', ')" }
$latin = [Text.Encoding]::GetEncoding(28591)
foreach ($file in $files) {
    $text = $latin.GetString([IO.File]::ReadAllBytes($file.FullName))
    foreach ($private in $root, $root.Replace('\', '/'), $env:USERPROFILE, $env:USERPROFILE.Replace('\', '/')) {
        $wide = $latin.GetString([Text.Encoding]::Unicode.GetBytes($private))
        if ($text.IndexOf($private, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $text.IndexOf($wide, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            throw "$($file.FullName) names a folder of this computer"
        }
    }
}

New-Item -ItemType Directory -Force $Output | Out-Null
$zip = Join-Path (Resolve-Path $Output) "Historia-Extera-v$version-windows-x64.zip"
if (Test-Path $zip) { Remove-Item $zip }
Write-Host 'Packing'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
try {
    foreach ($file in $files | Sort-Object FullName) {
        $name = $file.FullName.Substring((Resolve-Path $stage).Path.Length + 1).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $name, 'Optimal') | Out-Null
    }
}
finally {
    $archive.Dispose()
}

$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$zip.sha256", "$hash  $(Split-Path -Leaf $zip)`n")
Write-Host ('{0} files, {1:N0} MB, archive {2:N0} MB' -f $files.Count, (($files | Measure-Object Length -Sum).Sum / 1MB), ((Get-Item $zip).Length / 1MB))
Write-Host $zip
