/* CoveLoop for Windows v0.1.0
 * Standalone Chrome extension; operates only within chatgpt.com on explicit Start.
 * No remote servers, API keys, or local audio files. Never installs or modifies Desktop Ethan.
 */
(() => {
  "use strict";
  if (document.getElementById("coveloop-root")) return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const root = document.createElement("div");
  root.id = "coveloop-root";
  const shadow = root.attachShadow({ mode: "closed" });
  shadow.innerHTML =
    '<style>' +
    ':host{all:initial}*{box-sizing:border-box}' +
    '.pill{position:fixed;left:16px;bottom:18px;z-index:2147483647;background:#202838;color:white;' +
    'font:600 13px system-ui,sans-serif;border-radius:22px;padding:10px 15px;border:1px solid #7987a2;' +
    'box-shadow:0 6px 24px #0005;cursor:pointer}' +
    '.panel{position:fixed;left:16px;bottom:62px;width:330px;max-width:calc(100vw - 32px);max-height:80vh;' +
    'overflow:auto;z-index:2147483647;background:#182232;color:#f3f5f9;font:13px/1.45 system-ui,sans-serif;' +
    'border:1px solid #546078;border-radius:13px;padding:16px;box-shadow:0 12px 36px #0008}' +
    'h3{font-size:17px;letter-spacing:.1px;margin:0 0 3px}p{margin:4px 0 12px;color:#cbd4e4}' +
    '.status{font-weight:650;color:#bce5cc;margin:8px 0 12px;min-height:19px}' +
    '.actions{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:8px}' +
    'button{font:600 12px system-ui,sans-serif;cursor:pointer;border-radius:7px;padding:8px 10px;' +
    'background:#334259;color:white;border:1px solid #77839a}button.primary{background:#47745b;border-color:#9ad5ac}' +
    'button.danger{background:#673d45;border-color:#ce8791}button:disabled{opacity:.4;cursor:default}' +
    'label{display:flex;align-items:center;gap:7px;margin:10px 0;color:#e0e7f1}' +
    'select{border:1px solid #70809b;background:#222f43;color:#fff;border-radius:5px;padding:3px}' +
    '.logs{font:11px/1.5 ui-monospace,Consolas,monospace;color:#c4d6e7;max-height:140px;' +
    'overflow:auto;white-space:pre-wrap;border-top:1px solid #51617b;padding-top:8px;margin-top:10px}' +
    '.foot{font-size:11px;color:#acbcd0;margin:8px 0 0}' +
    '</style>' +
    '<button id="pill" class="pill" title="Toggle CoveLoop controls">🎙 CoveLoop · Off</button>' +
    '<section id="panel" class="panel" hidden>' +
    '<h3>🎙 CoveLoop for Windows</h3>' +
    '<p>ChatGPT dictation → text reply → original Read Aloud (if available).</p>' +
    '<div id="status" class="status">Idle. Nothing is recording.</div>' +
    '<div class="actions"><button id="start" class="primary">Start continuous</button>' +
    '<button id="once">One turn</button><button id="stop" class="danger">Stop</button></div>' +
    '<div class="actions"><button id="finish">Finish speaking</button>' +
    '<button id="read">Read last reply</button><button id="diagnose">Check controls</button></div>' +
    '<label><input id="manual" type="checkbox">Manual speech ending (no silence detection)</label>' +
    '<label>Microphone sensitivity <select id="sensitivity">' +
    '<option value="0.009">Sensitive</option><option value="0.015" selected>Normal</option>' +
    '<option value="0.025">Less sensitive</option></select></label>' +
    '<div id="logs" class="logs" role="log" aria-live="polite"></div>' +
    '<div class="foot">Runs only when you press Start. Does not store conversation content.</div>' +
    '</section>';
  document.body.appendChild(root);
  const ui = (id) => shadow.getElementById(id);
  const log = (message) => {
    const line = new Date().toLocaleTimeString() + "  " + message;
    ui("logs").textContent = (ui("logs").textContent + "\n" + line).trim().split("\n").slice(-35).join("\n");
    ui("logs").scrollTop = ui("logs").scrollHeight;
    console.info("[CoveLoop]", message);
  };
  const status = (message) => {
    ui("status").textContent = message;
    ui("pill").textContent = "🎙 CoveLoop · " + message.split(".")[0].slice(0, 28);
    log(message);
  };

  let active = false;
  let loopMode = false;
  let runId = 0;
  let manualFinish = null;
  let recording = false;
  let currentRoute = location.href;
  let meter = null;
  const keepGoing = (token) => active && token === runId && location.href === currentRoute;
  const visible = (el) => Boolean(el && el.isConnected && el.getClientRects().length &&
    getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden");
  const describe = (el) => [
    el?.getAttribute("aria-label"), el?.getAttribute("title"), el?.getAttribute("data-testid"),
    el?.getAttribute("data-state"), el?.textContent?.trim()?.slice(0, 90)
  ].filter(Boolean).join(" | ").toLowerCase();
  const buttons = (scope = document) =>
    Array.from(scope.querySelectorAll("button,[role=button],[role=menuitem]")).filter(visible);
  const findButton = (scope, regex) => buttons(scope).find((el) => regex.test(describe(el))) || null;

  function composer() {
    return document.querySelector('#prompt-textarea,[data-testid="prompt-textarea"],' +
      'form [contenteditable="true"][role="textbox"],form div[contenteditable="true"],' +
      'form textarea');
  }
  function composerText() {
    const el = composer();
    return (el?.value ?? el?.innerText ?? el?.textContent ?? "").trim();
  }
  function dictationStart() {
    return document.querySelector('button[aria-label="Start dictation"],button[aria-label="Dictate button"]') ||
      findButton(document, /start dictation|dictat(e|ion) button|^dictation(\s|$)/i) ||
      findButton(document, /microphone/i);
  }
  function dictationStop() {
    return document.querySelector('button[aria-label="Submit dictation"],button[aria-label="Stop dictation"]') ||
      findButton(document, /submit dictation|stop dictation|done dictating|finish dictation|transcribe and send/i);
  }
  function sendButton() {
    return document.querySelector('button[data-testid="send-button"],button[aria-label="Send prompt"]') ||
      findButton(document, /send prompt|send dictated message|^send$/i);
  }
  function allAssistantMessages() {
    const nodes = Array.from(document.querySelectorAll('[data-message-author-role="assistant"]'));
    if (nodes.length) return nodes;
    return Array.from(document.querySelectorAll('main article[data-testid*="conversation"],main article'));
  }
  const lastAssistant = () => allAssistantMessages().at(-1) || null;
  function snapshot() {
    const messages = allAssistantMessages();
    return { count: messages.length, last: messages.at(-1) || null,
      text: (messages.at(-1)?.innerText || messages.at(-1)?.textContent || "").trim() };
  }
  function generating() {
    return !!(document.querySelector('button[data-testid="stop-button"],button[aria-label="Stop generating"]') ||
      findButton(document, /stop generating|stop response/i));
  }
  async function until(predicate, token, maxMs, gap = 200) {
    const expires = Date.now() + maxMs;
    while (keepGoing(token) && Date.now() < expires) {
      const result = predicate();
      if (result) return result;
      await sleep(gap);
    }
    return null;
  }

  async function openVoiceMeter() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true }, video: false
    });
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Web Audio API unavailable");
    }
    const context = new AudioContextClass();
    try {
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      return {
        level: () => {
          analyser.getFloatTimeDomainData(samples);
          let power = 0;
          for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i];
          return Math.sqrt(power / samples.length);
        },
        close: async () => {
          stream.getTracks().forEach((track) => track.stop());
          source.disconnect();
          await context.close().catch(() => {});
        }
      };
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      await context.close().catch(() => {});
      throw error;
    }
  }
  async function closeMeter() {
    if (!meter) return;
    const m = meter;
    meter = null;
    await m.close();
  }

  async function waitForEndOfSpeech(token, useAutomatic) {
    let settle = null;
    let complete = false;
    let started = Date.now();
    let heardMs = 0;
    let speechSeen = false;
    let lastVoice = 0;
    let noise = 0.003;
    let calibrated = 0;
    return new Promise((resolve) => {
      const finish = (reason) => {
        if (complete) return;
        complete = true;
        clearInterval(settle);
        manualFinish = null;
        resolve(reason);
      };
      manualFinish = () => finish("manual");
      settle = setInterval(() => {
        if (!keepGoing(token)) return finish("cancelled");
        if (Date.now() - started > 150000) return finish("timeout");
        if (!useAutomatic || !meter) return;
        const elapsed = Date.now() - started;
        const level = meter.level();
        if (elapsed < 850) {
          noise = Math.max(noise, level);
          calibrated++;
          return;
        }
        const threshold = Math.max(parseFloat(ui("sensitivity").value), noise * 2.5);
        const voice = level >= threshold;
        if (voice) {
          heardMs += 80;
          lastVoice = Date.now();
          if (heardMs >= 240 && !speechSeen) {
            speechSeen = true;
            status("Speech detected. Listening until you finish.");
          }
        } else {
          heardMs = Math.max(0, heardMs - 45);
          if (speechSeen && Date.now() - lastVoice > 1650) {
            finish("silence");
          }
        }
      }, 80);
    });
  }

  async function captureAndSend(token) {
    if (composerText()) {
      throw new Error("Composer already contains text. Clear or send it manually first.");
    }
    if (dictationStop()) {
      throw new Error("ChatGPT Dictation is already running; stop it manually first.");
    }
    const start = dictationStart();
    if (!start || !visible(start)) {
      throw new Error("ChatGPT Dictation button not found. Press Check controls.");
    }
    const userCountBefore = document.querySelectorAll('[data-message-author-role="user"]').length;
    let autoSilence = !ui("manual").checked;
    if (autoSilence) {
      try {
        meter = await openVoiceMeter();
      } catch (error) {
        autoSilence = false;
        log("Microphone monitor unavailable (" + error.message + "); manual Finish speaking will work.");
      }
    }
    if (!keepGoing(token)) {
      await closeMeter();
      return false;
    }
    status("Starting ChatGPT dictation.");
    start.click();
    const stopControl = await until(() => dictationStop(), token, 6000);
    if (!stopControl) {
      await closeMeter();
      throw new Error("Dictation did not expose a Submit/Stop control. Check its state manually.");
    }
    recording = true;
    ui("finish").disabled = false;
    status(autoSilence ? "Listening for your voice." : "Listening. Press Finish speaking when done.");
    const reason = await waitForEndOfSpeech(token, autoSilence);
    recording = false;
    ui("finish").disabled = true;
    await closeMeter();
    if (!keepGoing(token)) return false;
    if (reason === "timeout") {
      throw new Error("Dictation timed out without a safe stopping point.");
    }
    status("Finishing dictation (" + reason + ").");
    const end = dictationStop();
    if (!end) throw new Error("Dictation completion button disappeared.");
    end.click();
    const transcriptOrSend = await until(() => composerText().length > 0 ||
      document.querySelectorAll('[data-message-author-role="user"]').length > userCountBefore,
      token, 16000);
    if (!transcriptOrSend) {
      throw new Error("No transcription appeared within 16 seconds. Nothing was sent.");
    }
    if (document.querySelectorAll('[data-message-author-role="user"]').length > userCountBefore) {
      status("ChatGPT submitted the dictated message.");
      return true;
    }
    const composed = composerText();
    if (!composed) throw new Error("Transcript missing. Nothing was sent.");
    const send = await until(() => {
      const candidate = sendButton();
      return candidate && !candidate.disabled ? candidate : null;
    }, token, 5000);
    if (!send) throw new Error("Send button unavailable. Transcript left in composer.");
    status("Sending your dictated message.");
    send.click();
    return true;
  }

  async function waitForReply(previous, token) {
    status("Waiting for the text-model response.");
    let candidate = null;
    let lastText = "";
    let unchangedSince = 0;
    const deadline = Date.now() + 210000;
    while (keepGoing(token) && Date.now() < deadline) {
      const messages = allAssistantMessages();
      const latest = messages.at(-1);
      const text = (latest?.innerText || latest?.textContent || "").trim();
      const isNew = latest && (
        messages.length > previous.count ||
        latest !== previous.last ||
        (text.length > 0 && text !== previous.text)
      );
      if (isNew && text.length > 0) {
        if (candidate !== latest || lastText !== text) {
          candidate = latest;
          lastText = text;
          unchangedSince = Date.now();
        }
        if (!generating() && Date.now() - unchangedSince > 3100) {
          status("Reply completed (" + text.split(/\s+/).length + " words).");
          return latest;
        }
      }
      await sleep(300);
    }
    throw new Error("No completed assistant response detected. No Read Aloud was triggered.");
  }

  const playbackDetected = (message) => {
    for (const audio of document.querySelectorAll("audio")) {
      if (!audio.paused && !audio.ended && !audio.error) return true;
    }
    const match = /stop (reading|audio|read aloud|speaking)|pause (reading|audio|speech)|stop playback/i;
    return Boolean(findButton(message, match) || findButton(document, match));
  };
  const readAloudControl = (message) =>
    findButton(message, /read aloud|listen to|play audio/i);
  const moreActions = (message) =>
    findButton(message, /^more actions|more options|message actions|more$/i) ||
    Array.from(document.querySelectorAll('button[aria-label="More actions"]')).filter(visible).at(-1) ||
    null;

  async function activateReadAloud(message, token) {
    if (!message || !message.isConnected) throw new Error("The assistant message is no longer visible.");
    status("Locating ChatGPT Read Aloud.");
    const direct = readAloudControl(message);
    if (direct) {
      direct.click();
      log("Clicked the response's Read Aloud control.");
      return true;
    }
    const more = moreActions(message);
    if (!more) throw new Error("No Read Aloud or More actions control found in the response.");
    more.click();
    let menuItem = await until(() => {
      const menuItems = Array.from(document.querySelectorAll(
        '[role="menuitem"],[data-radix-menu-content] button,[role="menu"] button'
      )).filter(visible);
      return menuItems.find((item) =>
        /read aloud|listen to|play audio/i.test(describe(item)) &&
        item.getAttribute("aria-disabled") !== "true");
    }, token, 3500, 100);
    if (!menuItem) {
      // Some Radix menus only react to pointerdown.
      try {
        more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
        more.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }));
      } catch (_) {}
      menuItem = await until(() => Array.from(document.querySelectorAll('[role="menuitem"]'))
        .filter(visible)
        .find((el) => /read aloud/i.test(describe(el))), token, 2500, 100);
    }
    if (!menuItem) throw new Error("More actions opened, but Read Aloud was not found.");
    menuItem.click();
    log("Selected Read Aloud from ChatGPT's message menu.");
    return true;
  }

  async function awaitPlayback(token, message) {
    status("Waiting for Read Aloud playback.");
    const began = await until(() => playbackDetected(message), token, 12000, 150);
    if (!began) {
      throw new Error("Cannot confirm Read Aloud playback. Paused rather than starting a microphone over speech.");
    }
    status("Read Aloud is speaking. Listening is paused.");
    let silentSince = 0;
    const deadline = Date.now() + 300000;
    while (keepGoing(token) && Date.now() < deadline) {
      if (playbackDetected(message)) silentSince = 0;
      else {
        if (!silentSince) silentSince = Date.now();
        if (Date.now() - silentSince > 1350) {
          status("Read Aloud completed.");
          return true;
        }
      }
      await sleep(250);
    }
    throw new Error("Playback did not report completion within five minutes.");
  }

  async function stop() {
    const wasRecording = recording;
    active = false;
    loopMode = false;
    runId += 1;
    if (manualFinish) manualFinish();
    ui("finish").disabled = true;
    ui("start").disabled = false;
    ui("once").disabled = false;
    recording = false;
    await closeMeter();
    status(wasRecording ?
      "Stopped. If ChatGPT is still recording, stop its microphone manually." :
      "Stopped. ChatGPT was left unchanged.");
  }

  async function runConversation(continuous) {
    if (active) return;
    active = true;
    loopMode = continuous;
    currentRoute = location.href;
    const token = ++runId;
    ui("start").disabled = true;
    ui("once").disabled = true;
    try {
      if (!composer()) throw new Error("ChatGPT composer not found. Open a conversation first.");
      do {
        if (!keepGoing(token)) break;
        const before = snapshot();
        const sent = await captureAndSend(token);
        if (!sent || !keepGoing(token)) break;
        const answer = await waitForReply(before, token);
        if (!keepGoing(token)) break;
        await activateReadAloud(answer, token);
        await awaitPlayback(token, answer);
        if (!loopMode || !keepGoing(token)) break;
        status("Ready for your next turn.");
        await sleep(600);
      } while (keepGoing(token));
      if (keepGoing(token)) {
        active = false;
        status("Finished. Ready when you are.");
      }
    } catch (error) {
      if (keepGoing(token)) {
        active = false;
        status("Paused: " + error.message);
      }
    } finally {
      if (token === runId) {
        await closeMeter();
        recording = false;
        manualFinish = null;
        ui("finish").disabled = true;
        ui("start").disabled = false;
        ui("once").disabled = false;
      }
    }
  }

  function diagnose() {
    const last = lastAssistant();
    const data = {
      composer: Boolean(composer()), composerHasText: Boolean(composerText()),
      dictationStart: describe(dictationStart()) || "NOT FOUND",
      dictationStop: describe(dictationStop()) || "not active",
      send: describe(sendButton()) || "NOT FOUND",
      assistantMessages: allAssistantMessages().length,
      readAloudDirect: last ? describe(readAloudControl(last)) || "not visible" : "no response",
      moreActions: last ? describe(moreActions(last)) || "NOT FOUND" : "no response",
      audioElements: document.querySelectorAll("audio").length,
      playback: last ? playbackDetected(last) : false
    };
    log("CONTROL CHECK: " + JSON.stringify(data));
    status("Check complete. See the log below.");
  }

  ui("start").addEventListener("click", () => runConversation(true));
  ui("once").addEventListener("click", () => runConversation(false));
  ui("stop").addEventListener("click", () => stop());
  ui("finish").addEventListener("click", () => {
    if (manualFinish) manualFinish();
  });
  ui("diagnose").addEventListener("click", diagnose);
  ui("read").addEventListener("click", async () => {
    if (active) return;
    const last = lastAssistant();
    if (!last) return status("No assistant response visible.");
    active = true;
    currentRoute = location.href;
    const token = ++runId;
    try {
      await activateReadAloud(last, token);
      await awaitPlayback(token, last);
      if (keepGoing(token)) status("Read Aloud finished.");
    } catch (error) {
      if (keepGoing(token)) status("Read Aloud test: " + error.message);
    } finally {
      if (token === runId) active = false;
    }
  });
  ui("pill").addEventListener("click", () => {
    ui("panel").hidden = !ui("panel").hidden;
  });
  ui("finish").disabled = true;
  ui("panel").hidden = false;
  status("Idle. Nothing is recording.");
  window.addEventListener("beforeunload", () => {
    active = false;
    runId++;
    if (meter) closeMeter();
  });
  setInterval(() => {
    if (active && location.href !== currentRoute) {
      stop();
      log("Stopped because you changed ChatGPT conversations.");
    }
  }, 1000);
})();
