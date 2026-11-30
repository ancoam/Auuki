/**
 * @jest-environment jsdom
 */
import { xf } from '../src/functions.js';
import { keepAwakeDuringActivity } from '../src/keep-awake.js';

test('screen stays on while the activity runs or is paused, sleeps when stopped', async () => {
    const calls = [];
    const plugin = {
        keepAwake: async () => { calls.push('keepAwake'); },
        allowSleep: async () => { calls.push('allowSleep'); },
    };
    const ka = keepAwakeDuringActivity(plugin);
    const tick = () => new Promise(r => setTimeout(r, 0));

    xf.dispatch('watch:started'); await tick();
    expect(ka.isAwake()).toBe(true);
    xf.dispatch('watch:paused'); await tick();    // still awake, no extra native call
    xf.dispatch('watch:started'); await tick();
    expect(ka.isAwake()).toBe(true);
    xf.dispatch('watch:stopped'); await tick();
    expect(ka.isAwake()).toBe(false);
    xf.dispatch('watch:stopped'); await tick();   // idempotent

    expect(calls).toEqual(['keepAwake', 'allowSleep']);
});

test('a failing plugin call is retried on the next event', async () => {
    let fail = true; const calls = [];
    const plugin = {
        keepAwake: async () => { if(fail) throw new Error('x'); calls.push('keepAwake'); },
        allowSleep: async () => {},
    };
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const ka = keepAwakeDuringActivity(plugin);
    const tick = () => new Promise(r => setTimeout(r, 0));
    xf.dispatch('watch:started'); await tick();
    expect(ka.isAwake()).toBe(false);
    fail = false;
    xf.dispatch('watch:started'); await tick();
    expect(ka.isAwake()).toBe(true);
    expect(calls).toEqual(['keepAwake']);
});
