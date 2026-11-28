/**
 * @jest-environment jsdom
 */
import 'fake-indexeddb/auto';
import { xf } from '../../src/functions.js';
import '../../src/db.js';
import { uuids, webBle } from '../../src/ble/web-ble.js';
import ReactiveConnectable from '../../src/ble/reactive-connectable.js';
import { Device } from '../../src/ble/enums.js';
import { createNativeBluetooth, servicesFromOptions } from '../../src/ble/native-bluetooth.js';

function FakeBleClient() {
    const calls = [];
    const notifiers = {};
    let onDisc;
    return {
        calls, notifiers,
        dropConnection: () => onDisc && onDisc('AA:BB'),
        initialize: async (o) => { calls.push(['initialize', o]); },
        requestDevice: async (o) => { calls.push(['requestDevice', o]); return {deviceId: 'AA:BB', name: 'FakeBike'}; },
        connect: async (id, cb) => { calls.push(['connect', id]); onDisc = cb; },
        disconnect: async (id) => { calls.push(['disconnect', id]); onDisc && onDisc(id); },
        getServices: async () => [{
            uuid: uuids.fitnessMachine,
            characteristics: [
                {uuid: uuids.indoorBikeData, properties: {notify: true}},
                {uuid: uuids.fitnessMachineControlPoint, properties: {write: true, indicate: true}},
            ],
        }],
        startNotifications: async (id, s, c, cb) => { notifiers[c] = cb; },
        stopNotifications: async () => {},
        write: async (id, s, c, v) => { calls.push(['write', c, Array.from(new Uint8Array(v.buffer))]); },
        writeWithoutResponse: async () => {},
        read: async () => new DataView(new Uint8Array([1]).buffer),
    };
}

test('servicesFromOptions merges filters and dedupes', () => {
    const r = servicesFromOptions({
        filters: [{services: ['0000AAAA-0000-1000-8000-00805F9B34FB']}, {services: ['0000bbbb-0000-1000-8000-00805f9b34fb']}],
        services: ['0000aaaa-0000-1000-8000-00805f9b34fb'],
    });
    expect(r).toEqual(['0000aaaa-0000-1000-8000-00805f9b34fb', '0000bbbb-0000-1000-8000-00805f9b34fb']);
});

test('Auuki connects through the native bridge and receives FTMS data', async () => {
    const ble = FakeBleClient();
    global.navigator.bluetooth = createNativeBluetooth(ble);

    const seen = {};
    ['db:power', 'db:cadence', 'db:speed'].forEach(k => xf.sub(k, v => seen[k] = v));

    const rc = ReactiveConnectable({deviceType: Device.controllable, filter: webBle.filters.controllable()});
    await rc.connect({requesting: true});

    expect(rc.getStatus()).toBe('connected');
    expect(Object.keys(rc.services)).toEqual(['trainer']);

    const req = ble.calls.find(c => c[0] === 'requestDevice')[1];
    expect(req.services).toEqual(expect.arrayContaining([uuids.fitnessMachine, uuids.cyclingPower, uuids.fec]));
    expect(req.optionalServices).toEqual([uuids.heartRate]);

    // FTMS "request control" was written to the control point
    expect(ble.calls.some(c => c[0] === 'write' && c[1] === uuids.fitnessMachineControlPoint)).toBe(true);

    // speed 32.74 kph, cadence 80 rpm, power 300 W
    ble.notifiers[uuids.indoorBikeData](new DataView(new Uint8Array([68, 0, 202, 12, 160, 0, 44, 1]).buffer));
    expect(seen['db:power']).toBe(300);
    expect(seen['db:cadence']).toBe(80);
    expect(seen['db:speed']).toBeCloseTo(32.74 / 3.6, 3);

    // a dropped connection triggers Auuki's reconnect path (gatt.connect again)
    const connectsBefore = ble.calls.filter(c => c[0] === 'connect').length;
    ble.dropConnection();
    await new Promise(r => setTimeout(r, 50));
    expect(ble.calls.filter(c => c[0] === 'connect').length).toBe(connectsBefore + 1);
});
