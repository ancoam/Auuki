# Auuki en local

Requisitos: Node >= 22.18

    npm install
    npm start        # abre http://localhost:1234  (Web Bluetooth funciona en localhost)
    npm run build    # versión de producción en dist/

Usa Chrome o Edge (Firefox y Safari no soportan Web Bluetooth).

Cambios respecto al original:
- src/functions.js: max() devolvía NaN con arrays; first/second/third/last/empty ya no fallan con undefined.
- src/ble/service.js: el parser por defecto se pasaba como objeto en vez de función;
  si el dispositivo no tiene una característica del spec, se salta con aviso en lugar de abortar todo el setup.
- test/ble/sim-bike.test.js: simula una bici FTMS y comprueba que power/cadence/speed llegan a la app.

# App Android (Capacitor)

La app empaqueta la web y usa el plugin nativo @capacitor-community/bluetooth-le.
src/ble/native-bluetooth.js emula navigator.bluetooth sobre ese plugin, y
src/ble/native-ble.js lo instala solo dentro de la app Android (en el navegador no hace nada).

Requisitos: Android Studio (con SDK 36), Node >= 22.18, un móvil Android con depuración USB.
(En un emulador no hay Bluetooth real: hay que probar con el móvil.)

    npm install
    npm run android:sync     # compila la web y la copia al proyecto android/
    npm run android:open     # abre Android Studio -> botón Run con el móvil conectado

Al primer arranque Android pedirá permiso de "dispositivos cercanos"; hay que aceptarlo.
APK de prueba: Android Studio > Build > Build APK(s). Para instalarlo: adb install app-debug.apk

# APK con GitHub Actions

El workflow .github/workflows/android-apk.yml compila el APK (debug) en cada push a la rama
android-capacitor, en cada tag vX.Y.Z y a mano desde la pestaña Actions > "Android APK" > Run workflow.
El APK queda como artefacto "Auuki-debug-apk" (y adjunto a la release si es un tag).
