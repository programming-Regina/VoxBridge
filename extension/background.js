// Relay only this extension's conversation controls to the local host.
chrome.runtime.onConnect.addListener((client) => {
  if (client.name !== "voxbridge-whisper") return;

  let native;
  let connected = true;
  let start;
  let received = false;
  let completed = false;

  function connect(host, allowLegacy) {
    const port = chrome.runtime.connectNative(host);
    native = port;
    port.onMessage.addListener((message) => {
      if (!connected) return;
      received = true;
      completed = message.state === "transcribed" || message.state === "error";
      client.postMessage(message);
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (!connected) return;
      if (allowLegacy && !received && /specified native messaging host not found/i.test(error || "")) {
        // Existing installations can keep their Windows registration.
        connect("com.arborloop.whisper", false);
        if (start) native.postMessage(start);
        return;
      }
      connected = false;
      if (!completed) client.postMessage({ state: "error", error: error || "Local Whisper exited." });
    });
  }

  connect("com.voxbridge.whisper", true);
  client.onMessage.addListener((message) => {
    if (!connected) return;
    if (message.action === "start") {
      start = { action: "start", silenceSeconds: message.silenceSeconds ?? null };
      native.postMessage(start);
    } else if (message.action === "finish") {
      native.postMessage({ action: "finish" });
    }
  });
  client.onDisconnect.addListener(() => {
    if (connected) native.disconnect();
    connected = false;
  });
});
