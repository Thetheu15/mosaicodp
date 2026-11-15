@echo off
set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
set ANDROID_HOME=C:\Users\alexa\AppData\Local\Android\Sdk
set PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%PATH%
cd /d C:\dev\tcc-app
call npm ci --no-audit --no-fund || exit /b 1
call npx expo prebuild --platform android --no-install || exit /b 1
cd android
call gradlew.bat assembleDebug -PreactNativeArchitectures=arm64-v8a --no-daemon || exit /b 1
echo BUILD_OK
