# بناء Kino APK

البناء اللي عملته محليًا:
```
export JAVA_HOME=<jdk17>
export ANDROID_HOME=<sdk with platforms;android-34 and build-tools;34.0.0>
cd android && gradle assembleDebug --no-daemon
الناتج: app/build/outputs/apk/debug/app-debug.apk
```

لو حبينا نبنيه على GitHub Actions، ده الملف اللي يتنشر في .github/workflows/android.yml (محتاج توكن فيه صلاحية workflow):

```yaml
name: Build Kino APK
on:
  workflow_dispatch:
  push:
    paths:
      - 'android/**'
      - '.github/workflows/android.yml'
permissions:
  contents: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - uses: gradle/actions/setup-gradle@v3
        with:
          gradle-version: '8.5'
      - name: Build debug APK
        run: gradle -p android assembleDebug --no-daemon --stacktrace
      - uses: actions/upload-artifact@v4
        with:
          name: kino-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
      - name: Publish APK to a release
        uses: softprops/action-gh-release@v1
        with:
          tag_name: kino-apk-${{ github.run_number }}
          name: Kino APK ${{ github.run_number }}
          body: "نسخة Kino للأندرويد. نزّل kino.apk من تحت وثبّتها."
          files: android/app/build/outputs/apk/debug/app-debug.apk
```
