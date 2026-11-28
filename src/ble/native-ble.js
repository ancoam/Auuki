//
// Installs a navigator.bluetooth emulation when running inside the Capacitor
// Android app. In a normal browser this module does nothing.
//
import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';
import { createNativeBluetooth } from './native-bluetooth.js';

function installNativeBle() {
    if(!Capacitor.isNativePlatform()) return false;

    Object.defineProperty(navigator, 'bluetooth', {
        value: createNativeBluetooth(BleClient),
        configurable: true,
    });
    console.log('ble: native bridge installed (Capacitor).');
    return true;
}

installNativeBle();

export { installNativeBle };
