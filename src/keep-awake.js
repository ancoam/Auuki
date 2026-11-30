//
// Keeps the screen on while an activity is in progress (running or paused),
// and lets it sleep again when the activity is stopped.
// The plugin is passed in so this can be tested without Capacitor.
//
import { xf } from './functions.js';

function keepAwakeDuringActivity(plugin, bus = xf) {
    let awake = false;

    async function set(on) {
        if(on === awake) return;
        awake = on;
        try {
            if(on) {
                await plugin.keepAwake();
            } else {
                await plugin.allowSleep();
            }
        } catch(e) {
            awake = !on; // let the next event retry
            console.warn('keep-awake: failed:', e);
        }
    }

    bus.sub('watch:started', () => set(true));
    bus.sub('watch:paused',  () => set(true));
    bus.sub('watch:stopped', () => set(false));

    return { isAwake: () => awake };
}

export { keepAwakeDuringActivity };
