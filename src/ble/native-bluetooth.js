//
// Web Bluetooth emulation on top of a Capacitor BleClient
//
// Android WebView has no navigator.bluetooth. This module builds an object with
// the subset of the Web Bluetooth API that Auuki uses, backed by the native
// plugin @capacitor-community/bluetooth-le. It takes the BleClient as an
// argument so it can be tested without Capacitor.
//
// Supported surface:
// bluetooth.requestDevice(options), bluetooth.getDevices()
// device.id, device.name, device.gatt.{connected, connect, disconnect,
//   getPrimaryServices, getPrimaryService}, 'gattserverdisconnected' event
// service.uuid, service.getCharacteristics()
// characteristic.{uuid, properties, value, startNotifications, stopNotifications,
//   readValue, writeValueWithResponse, writeValue, writeValueWithoutResponse},
//   'characteristicvaluechanged' event
//
// Not supported (on purpose): device.watchAdvertisements. Auuki checks for its
// existence and falls back to a plain reconnect.
//

const uuidKey = (uuid) => String(uuid).toLowerCase();

function toDataView(value) {
    if(value instanceof DataView) return value;
    if(value instanceof ArrayBuffer) return new DataView(value);
    if(ArrayBuffer.isView(value)) {
        return new DataView(value.buffer, value.byteOffset, value.byteLength);
    }
    throw new TypeError('native-bluetooth: value must be a DataView, ArrayBuffer or typed array');
}

// Union of all service uuids named in a Web Bluetooth requestDevice options object.
function servicesFromOptions(options = {}) {
    const services = new Set();
    (options.services ?? []).forEach(s => services.add(uuidKey(s)));
    (options.filters ?? []).forEach(f => {
        (f.services ?? []).forEach(s => services.add(uuidKey(s)));
    });
    return Array.from(services);
}

function createNativeBluetooth(bleClient, config = {}) {
    const connectTimeout = config.connectTimeout ?? 15000;
    const devices = new Map(); // deviceId -> NativeDevice
    let initialized = null;

    function ensureInitialized() {
        if(!initialized) {
            initialized = bleClient.initialize({androidNeverForLocation: true}).catch((e) => {
                initialized = null; // allow retry, e.g. after the user grants permissions
                throw e;
            });
        }
        return initialized;
    }

    class NativeCharacteristic extends EventTarget {
        constructor(device, service, info) {
            super();
            this.device = device;
            this.service = service;
            this.uuid = uuidKey(info.uuid);
            this.properties = info.properties ?? {};
            this.value = null;
            this._notifying = false;
        }
        async startNotifications() {
            if(this._notifying) return this;
            await bleClient.startNotifications(
                this.device.id, this.service.uuid, this.uuid,
                (value) => {
                    this.value = value;
                    this.dispatchEvent(new Event('characteristicvaluechanged'));
                },
            );
            this._notifying = true;
            return this;
        }
        async stopNotifications() {
            if(!this._notifying) return this;
            this._notifying = false;
            await bleClient.stopNotifications(this.device.id, this.service.uuid, this.uuid);
            return this;
        }
        async readValue() {
            this.value = await bleClient.read(this.device.id, this.service.uuid, this.uuid);
            return this.value;
        }
        async writeValueWithResponse(value) {
            await bleClient.write(this.device.id, this.service.uuid, this.uuid, toDataView(value));
        }
        async writeValue(value) {
            return this.writeValueWithResponse(value);
        }
        async writeValueWithoutResponse(value) {
            await bleClient.writeWithoutResponse(
                this.device.id, this.service.uuid, this.uuid, toDataView(value)
            );
        }
    }

    class NativeService {
        constructor(device, info) {
            this.device = device;
            this.uuid = uuidKey(info.uuid);
            this.isPrimary = true;
            this._characteristics = (info.characteristics ?? []).map(
                c => new NativeCharacteristic(device, this, c)
            );
        }
        async getCharacteristics() {
            return this._characteristics;
        }
        async getCharacteristic(uuid) {
            const c = this._characteristics.find(c => c.uuid === uuidKey(uuid));
            if(!c) throw new DOMException('Characteristic not found', 'NotFoundError');
            return c;
        }
    }

    class NativeGATTServer {
        constructor(device) {
            this.device = device;
            this.connected = false;
            this._services = [];
        }
        async connect() {
            if(this.connected) return this;
            await ensureInitialized();
            await bleClient.connect(
                this.device.id,
                () => this._onDisconnected(),
                {timeout: connectTimeout},
            );
            const services = await bleClient.getServices(this.device.id);
            this._services = services.map(s => new NativeService(this.device, s));
            this.connected = true;
            return this;
        }
        _onDisconnected() {
            if(!this.connected) return;
            this.connected = false;
            this._services.forEach(s => s._characteristics.forEach(c => { c._notifying = false; }));
            this.device.dispatchEvent(new Event('gattserverdisconnected'));
        }
        disconnect() {
            if(!this.connected) return;
            // BleClient.disconnect triggers the onDisconnect callback registered in connect()
            bleClient.disconnect(this.device.id).catch((e) => {
                console.warn('native-bluetooth: disconnect failed', e);
            });
        }
        async getPrimaryServices(uuid) {
            if(uuid === undefined) return this._services;
            return this._services.filter(s => s.uuid === uuidKey(uuid));
        }
        async getPrimaryService(uuid) {
            const s = this._services.find(s => s.uuid === uuidKey(uuid));
            if(!s) throw new DOMException('Service not found', 'NotFoundError');
            return s;
        }
    }

    class NativeDevice extends EventTarget {
        constructor(info) {
            super();
            this.id = info.deviceId;
            this.name = info.name ?? info.localName ?? 'Unknown';
            this.gatt = new NativeGATTServer(this);
        }
    }

    function deviceFor(info) {
        let device = devices.get(info.deviceId);
        if(!device) {
            device = new NativeDevice(info);
            devices.set(info.deviceId, device);
        } else if(info.name) {
            device.name = info.name;
        }
        return device;
    }

    async function requestDevice(options = {}) {
        await ensureInitialized();

        const services = options.acceptAllDevices ? [] : servicesFromOptions(options);
        const optionalServices = (options.optionalServices ?? []).map(uuidKey);

        const info = await bleClient.requestDevice({services, optionalServices});
        return deviceFor(info);
    }

    async function getDevices() {
        return Array.from(devices.values());
    }

    return Object.freeze({
        requestDevice,
        getDevices,
    });
}

export {
    createNativeBluetooth,
    servicesFromOptions,
    toDataView,
};
