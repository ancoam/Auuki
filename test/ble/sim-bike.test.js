/**
 * @jest-environment jsdom
 */
import 'fake-indexeddb/auto';
import { xf } from '../../src/functions.js';
import '../../src/db.js';
import { uuids, webBle } from '../../src/ble/web-ble.js';
import ReactiveConnectable from '../../src/ble/reactive-connectable.js';
import { Device } from '../../src/ble/enums.js';

function FakeChar(uuid) {
    const listeners = [];
    return {
        uuid,
        properties: {},
        startNotifications: async () => {},
        stopNotifications: async () => {},
        addEventListener: (type, fn) => listeners.push(fn),
        writeValueWithResponse: async () => {},
        readValue: async () => new DataView(new Uint8Array([90]).buffer),
        emit(bytes) {
            const value = new DataView(new Uint8Array(bytes).buffer);
            listeners.forEach(fn => fn({target: {value}}));
        },
    };
}

test('simulated FTMS bike -> db', async () => {
    const ibd = FakeChar(uuids.indoorBikeData);
    const cp  = FakeChar(uuids.fitnessMachineControlPoint);
    const service = {
        uuid: uuids.fitnessMachine,
        getCharacteristics: async () => [ibd, cp],
    };
    const device = {
        id: 'x', name: 'FakeBike',
        addEventListener: () => {},
        gatt: {
            connected: true,
            connect: async () => ({ getPrimaryServices: async () => [service] }),
            disconnect: async () => {},
        },
    };
    global.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };


    const seen = {};
    ['db:power','db:cadence','db:speed','db:distance','db:power1s'].forEach(k => xf.sub(k, v => seen[k] = v));

    const rc = ReactiveConnectable({deviceType: Device.controllable, filter: webBle.filters.controllable()});
    await rc.connect({requesting: true});
    console.log('status', rc.getStatus(), 'type', rc.getDeviceType(), Object.keys(rc.services));

    // flags 0b1001010100 : cadence, distance, power  (speed present since bit0 = 0)
    ibd.emit([0x54, 0x00, 202, 12, 160, 0, 100, 0, 0, 44, 1]);
    await new Promise(r => setTimeout(r, 1200));
    console.log(JSON.stringify(seen));
});
