# Builds gms-calls.apk without Gradle. Needs a JDK (17 or newer) and the Android SDK
# ("platforms;android-34" and "build-tools;34.0.0").
#   .\build.ps1 -Jdk C:\jdk-17 -Sdk C:\android-sdk -Key C:\safe\gms-calls.jks -PasswordFile C:\safe\gms-calls.txt
# The key and its password must stay outside this repository. Every later version needs the same key.
param([Parameter(Mandatory)][string]$Jdk, [Parameter(Mandatory)][string]$Sdk, [Parameter(Mandatory)][string]$Key, [Parameter(Mandatory)][string]$PasswordFile, [string]$Out = "$PSScriptRoot\build")
$ErrorActionPreference = 'Stop'
function Test-Step([string]$What) { if ($LASTEXITCODE -ne 0) { throw "$What failed" } }
$env:JAVA_HOME = $Jdk
$tools = "$Sdk\build-tools\34.0.0"; $android = "$Sdk\platforms\android-34\android.jar"
New-Item -ItemType Directory -Force "$Out\classes", "$Out\gen", "$Out\dex" | Out-Null
& "$tools\aapt2.exe" compile --dir "$PSScriptRoot\res" -o "$Out\res.zip"; Test-Step 'Resources'
& "$tools\aapt2.exe" link -o "$Out\base.apk" -I $android --manifest "$PSScriptRoot\AndroidManifest.xml" --java "$Out\gen" "$Out\res.zip"; Test-Step 'Linking'
$java = (Get-ChildItem "$PSScriptRoot\src", "$Out\gen" -Recurse -Filter *.java).FullName
& "$Jdk\bin\javac.exe" -Xlint:all -encoding UTF-8 --release 11 -classpath $android -d "$Out\classes" $java; Test-Step 'Java'
$classes = (Get-ChildItem "$Out\classes" -Recurse -Filter *.class).FullName
& "$tools\d8.bat" --release --min-api 26 --lib $android --output "$Out\dex" $classes; Test-Step 'Dex'
& "$Jdk\bin\jar.exe" --update --file "$Out\base.apk" --no-manifest -C "$Out\dex" classes.dex; Test-Step 'Packing'
& "$tools\zipalign.exe" -f 4 "$Out\base.apk" "$Out\aligned.apk"; Test-Step 'Aligning'
& "$tools\apksigner.bat" sign --ks $Key --ks-pass "file:$PasswordFile" --out "$Out\gms-calls.apk" "$Out\aligned.apk"; Test-Step 'Signing'
& "$tools\apksigner.bat" verify --verbose "$Out\gms-calls.apk"; Test-Step 'Checking'
