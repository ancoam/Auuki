//
// Android app only: keep the screen on during the activity using the native
// window flag (the Web Wake Lock API is not reliable inside the Android WebView).
// In a normal browser this module does nothing; lock.js handles the web case.
//
import { Capacitor } from '@capacitor/core';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { keepAwakeDuringActivity } from './keep-awake.js';

if(Capacitor.isNativePlatform()) {
    keepAwakeDuringActivity(KeepAwake);
    console.log('keep-awake: native, screen stays on during the activity.');
}
