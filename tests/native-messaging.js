const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const code = fs.readFileSync(path.join(__dirname, "../extension/background.js"), "utf8");

function event() {
  let listener;
  return {
    addListener(callback) { listener = callback; },
    emit(value) { listener(value); }
  };
}

function port(name) {
  return {
    name,
    onMessage: event(),
    onDisconnect: event(),
    messages: [],
    closed: false,
    postMessage(message) { this.messages.push(JSON.parse(JSON.stringify(message))); },
    disconnect() { this.closed = true; }
  };
}

function setup() {
  const client = port("voxbridge-whisper");
  const opened = [];
  const runtime = {
    onConnect: event(),
    connectNative(name) {
      const native = port(name);
      opened.push(native);
      return native;
    }
  };
  vm.runInNewContext(code, { chrome: { runtime } });
  runtime.onConnect.emit(client);
  return { client, opened, runtime };
}

const current = setup();
assert.equal(current.opened[0].name, "com.voxbridge.whisper");
current.client.onMessage.emit({ action: "start" });
assert.deepEqual(current.opened[0].messages, [{ action: "start", silenceSeconds: null }]);
current.opened[0].onMessage.emit({ state: "recording" });
current.client.onMessage.emit({ action: "finish" });
assert.deepEqual(current.opened[0].messages.at(-1), { action: "finish" });
current.opened[0].onMessage.emit({ state: "processing" });
current.opened[0].onMessage.emit({ state: "transcribed", text: "Hola" });
current.opened[0].onDisconnect.emit();
assert.deepEqual(current.client.messages.map(({ state }) => state), ["recording", "processing", "transcribed"]);

const legacy = setup();
legacy.client.onMessage.emit({ action: "start", silenceSeconds: 5 });
legacy.runtime.lastError = { message: "Specified native messaging host not found." };
legacy.opened[0].onDisconnect.emit();
assert.equal(legacy.opened[1].name, "com.arborloop.whisper");
assert.deepEqual(legacy.opened[1].messages, [{ action: "start", silenceSeconds: 5 }]);
legacy.client.onDisconnect.emit();
assert.equal(legacy.opened[1].closed, true);

const denied = setup();
denied.runtime.lastError = { message: "Access to the specified native messaging host is forbidden." };
denied.opened[0].onDisconnect.emit();
assert.equal(denied.opened.length, 1);
assert.equal(denied.client.messages[0].state, "error");

console.log("PASS: VoxBridge registration, existing registration fallback, cancellation, and denied access");
