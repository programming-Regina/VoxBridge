// Relay only this extension's conversation controls to the local host.
chrome.runtime.onConnect.addListener((client) => {
  if (client.name !== "arborloop-whisper") return;
  const native = chrome.runtime.connectNative("com.arborloop.whisper");
  let connected = true;
  client.onMessage.addListener((message) => {
    if (!connected) return;
    if (message.action === "start") {
      native.postMessage({ action: "start", silenceSeconds: message.silenceSeconds ?? null });
    } else if (message.action === "finish") {
      native.postMessage({ action: "finish" });
    }
  });
  let completed = false;
  native.onMessage.addListener((message) => {
    completed = message.state === "transcribed" || message.state === "error";
    if (connected) client.postMessage(message);
  });
  native.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message;
    if (connected) {
      connected = false;
      if (!completed) {
        client.postMessage({ state: "error", error: error || "Local Whisper exited." });
      }
    }
  });
  client.onDisconnect.addListener(() => {
    if (connected) native.disconnect();
    connected = false;
  });
});
