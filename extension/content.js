/* VoxBridge v0.1.0 Alpha
 * Local Faster Whisper with ChatGPT Read Aloud. */
(() => {
  "use strict";
  if (document.getElementById("voxbridge-root")) return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const root = document.createElement("div");
  root.id = "voxbridge-root";
  const shadow = root.attachShadow({ mode: "closed" });
  const logo =
    '<svg class="logo" viewBox="0 0 48 20" aria-hidden="true" focusable="false">' +
    '<path class="logo-accent" d="M14 10 Q24 24 34 10 M19 7q-3 3 0 6 M29 7q3 3 0 6"/>' +
    '<path class="logo-wave" d="M1 10h3l2-4 2 8 2-12 2 15 2-7 Q24-4 34 10h2l2-4 2 8 2-12 2 15 2-7h1"/>' +
    '<circle cx="21.5" cy="10" r=".9"/><circle cx="24" cy="10" r=".9"/><circle cx="26.5" cy="10" r=".9"/>' +
    '</svg>';
  shadow.innerHTML =
    '<style>' +
    ':host{all:initial}*{box-sizing:border-box}' +
    '.pill{position:fixed;left:16px;bottom:18px;z-index:2147483647;background:#202838;color:white;' +
    'font:600 13px system-ui,sans-serif;border-radius:22px;padding:10px 15px;border:1px solid #7987a2;' +
    'box-shadow:0 6px 24px #0005;cursor:pointer;display:flex;align-items:center;gap:8px}' +
    '.panel{position:fixed;left:16px;bottom:62px;width:330px;max-width:calc(100vw - 32px);max-height:80vh;' +
    'overflow:auto;z-index:2147483647;background:#182232;color:#f3f5f9;font:13px/1.45 system-ui,sans-serif;' +
    'border:1px solid #546078;border-radius:13px;padding:16px;box-shadow:0 12px 36px #0008}' +
    'h3{display:flex;align-items:center;gap:8px;font-size:17px;letter-spacing:.1px;margin:0 0 3px}' +
    'p{margin:4px 0 12px;color:#cbd4e4}' +
    '.logo{width:36px;height:16px;flex:none;fill:#f3f5f9}.panel .logo{width:42px;height:18px}' +
    '.logo path{fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}' +
    '.logo-wave{stroke:#f3f5f9}.logo-accent{stroke:#9ad5ac}' +
    '.status{font-weight:650;color:#bce5cc;margin:8px 0 12px;min-height:19px}' +
    '.mic{font-weight:650;margin:8px 0}.mic[data-state=on]{color:#f6cf80}' +
    '.settings{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}.settings input{width:54px}' +
    '.actions{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:8px}' +
    'button{font:600 12px system-ui,sans-serif;cursor:pointer;border-radius:7px;padding:8px 10px;' +
    'background:#334259;color:white;border:1px solid #77839a}button.primary{background:#47745b;border-color:#9ad5ac}' +
    'button.danger{background:#673d45;border-color:#ce8791}button:disabled{opacity:.4;cursor:default}' +
    '.logs{font:11px/1.5 ui-monospace,Consolas,monospace;color:#c4d6e7;max-height:140px;' +
    'overflow:auto;white-space:pre-wrap;border-top:1px solid #51617b;padding-top:8px;margin-top:10px}' +
    '.foot{font-size:11px;color:#acbcd0;margin:8px 0 0}' +
    '</style>' +
    '<button id="pill" class="pill" title="Toggle VoxBridge controls">' + logo +
    '<span id="pill-label">VoxBridge · Off</span></button>' +
    '<section id="panel" class="panel" hidden>' +
    '<h3>' + logo + '<span>VoxBridge <small>Alpha</small></span></h3>' +
    '<p>Your voice. Your pace. Your conversation.</p>' +
    '<div class="settings"><label>Turn ending <select id="ending">' +
    '<option value="manual">Manual</option><option value="auto">Automatic</option></select></label>' +
    '<label>Silence (seconds) <input id="silence" type="number" min="1" max="30" value="5" disabled></label></div>' +
    '<div id="mic" class="mic" role="status" data-state="off">Microphone off</div>' +
    '<div id="status" class="status">Idle. Nothing is recording.</div>' +
    '<div class="actions"><button id="start" class="primary">Start continuous</button>' +
    '<button id="once">One turn</button><button id="stop" class="danger">Stop</button></div>' +
    '<div class="actions"><button id="finish">Finish speaking</button>' +
    '<button id="read">Read last reply</button><button id="diagnose">Check controls</button></div>' +
    '<div id="logs" class="logs" role="log" aria-live="polite"></div>' +
    '<div class="foot">Runs only when you press Start. Does not store conversation content.</div>' +
    '</section>';
  document.body.appendChild(root);
  const ui = (id) => shadow.getElementById(id);
  const log = (message) => {
    const line = new Date().toLocaleTimeString() + "  " + message;
    ui("logs").textContent = (ui("logs").textContent + "\n" + line).trim().split("\n").slice(-35).join("\n");
    ui("logs").scrollTop = ui("logs").scrollHeight;
    console.info("[VoxBridge]", message);
  };
  const status = (message) => {
    ui("status").textContent = message;
    ui("pill-label").textContent = "VoxBridge · " + message.split(".")[0].slice(0, 28);
    log(message);
  };

  const setMic = (state, label) => {
    ui("mic").dataset.state = state;
    ui("mic").textContent = label;
  };

  let active = false;
  let loopMode = false;
  let runId = 0;
  let manualFinish = null;
  let cancelCapture = null;
  let currentRoute;
  let newChatSubmission;
  const pathAt = (url) => new URL(url, location.href).pathname.replace(/\/+$/, "") || "/";
  const chatId = (path) => path.match(/\/c\/([^/]+)$/)?.[1];
  function newChatContext(path) {
    if (path === "/") return "/";
    const match = path.match(/^\/g\/([^/]+)(?:\/project)?$/);
    if (!match) return null;
    const slug = match[1];
    return slug.match(/^(g-p-[a-f0-9]{32}|g-[a-z0-9]+)(?:-|$)/i)?.[1] || slug;
  }

  const historyEntry = () => window.navigation?.currentEntry?.key ?? history.length;

  function routeAllowed() {
    const path = pathAt(location.href);
    if (path === currentRoute) return !newChatSubmission?.candidate;
    const pending = newChatSubmission;
    if (!pending) return false;
    if (pending.candidate) return pending.candidate === path;

    const landing = path.replace(/\/c\/[^/]+$/, "") || "/";
    if (!chatId(path) || newChatContext(landing) !== pending.context || Date.now() >= pending.expires) {
      return false;
    }
    if (pending.user) {
      // Allow one replacement of the initial chat URL in the same history entry.
      if (pending.replaced || pending.entry !== historyEntry()) return false;
      pending.replaced = true;
    }
    pending.candidate = path;
    return true;
  }
  function stopOnNavigation(trigger) {
    const nextPath = pathAt(location.href);
    const pending = newChatSubmission;
    const navigation = {
      trigger,
      fromChat: Boolean(chatId(currentRoute)),
      toChat: Boolean(chatId(nextPath)),
      sameChatId: Boolean(chatId(currentRoute)) && chatId(currentRoute) === chatId(nextPath),
      firstReplyPending: Boolean(pending),
      sameHistoryEntry: pending?.user ? pending.entry === historyEntry() : null
    };
    stop();
    log("NAVIGATION CHECK: " + JSON.stringify(navigation));
    log("Stopped because you changed ChatGPT conversations.");
  }

  function keepGoing(token) {
    if (!active || token !== runId) return false;
    if (routeAllowed()) return true;
    stopOnNavigation("route");
    return false;
  }
  const visible = (el) => Boolean(el && el.isConnected && !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
    el.getClientRects().length &&
    getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden");
  const describe = (el) => [
    el?.getAttribute("aria-label"), el?.getAttribute("title"), el?.getAttribute("data-testid"),
    el?.getAttribute("data-state"), el?.textContent?.trim()?.slice(0, 90)
  ].filter(Boolean).join(" | ").toLowerCase();
  const buttons = (scope = document) =>
    Array.from(scope.querySelectorAll("button,[role=button],[role=menuitem]")).filter(visible);
  const findButton = (scope, regex) => buttons(scope).find((el) => regex.test(describe(el))) || null;

  function composer() {
    const editors = document.querySelectorAll('#prompt-textarea,[data-testid="prompt-textarea"]');
    return Array.from(editors).findLast(visible) ||
      Array.from(document.querySelectorAll('form [contenteditable="true"][role="textbox"],' +
        'form div[contenteditable="true"],form textarea')).findLast(visible) || null;
  }
  function composerText() {
    const el = composer();
    return (el?.value ?? el?.innerText ?? el?.textContent ?? "").replace(/[\u200B\uFEFF]/g, "").trim();
  }
  function sendButton() {
    const candidates = document.querySelectorAll('button[data-testid="send-button"],button[aria-label="Send prompt"]');
    return Array.from(candidates).findLast(visible) ||
      findButton(document, /send prompt|send dictated message|^send$/i);
  }
  const assistantSelector = '[data-turn="assistant"],[data-message-author-role="assistant"]';
  const turnSelector = '[data-turn],[data-testid^="conversation-turn-"],article';
  const readAloudLabel = /read aloud|read-aloud|listen to|play audio|leer en voz alta/i;
  const playbackLabel = /stop (reading|audio|read aloud|speaking)|pause (reading|audio|speech)|stop playback|detener lectura|pausar lectura/i;

  const userSelector = '[data-turn="user"],[data-message-author-role="user"]';
  const threadSelector = '[aria-label="Conversation"],[aria-label="Conversación"]';

  function conversation() {
    const id = chatId(pathAt(location.href));
    const regions = Array.from(document.querySelectorAll(threadSelector)).filter((region) => {
      const owner = region.closest('[data-conversation-id]')?.getAttribute('data-conversation-id');
      return visible(region) && (!owner || owner === id);
    });
    const owned = regions.findLast((region) =>
      id && region.closest('[data-conversation-id]')?.getAttribute('data-conversation-id') === id);
    if (owned) return owned;

    // The thread and composer may live in separate main landmarks after client-side navigation.
    const hasMessages = (region) => Array.from(region.querySelectorAll(assistantSelector + "," + userSelector))
      .some(visible) || Boolean(findButton(region, readAloudLabel));
    const thread = regions.findLast(hasMessages);
    if (thread) return thread;
    const mains = Array.from(document.querySelectorAll('main,[role="main"]')).filter(visible);
    return mains.findLast(hasMessages) || regions.at(-1) ||
      composer()?.closest('main,[role="main"]') || mains.at(-1) || document;
  }
  function allAssistantMessages() {
    const thread = conversation();
    const messages = Array.from(thread.querySelectorAll(assistantSelector)).filter(visible);
    const turns = new Set(messages.map((message) => message.closest(turnSelector) || message));
    // Some layouts expose the response toolbar but no assistant role attribute.
    for (const button of buttons(thread)) {
      if (!readAloudLabel.test(describe(button))) continue;
      const turn = button.closest(turnSelector);
      if (turn && !turn.matches('[data-turn="user"],[data-message-author-role="user"]')) turns.add(turn);
      else if (!turn) turns.add(button);
    }
    return [...turns].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1);
  }

  const lastAssistant = () => allAssistantMessages().at(-1) || null;
  const messageText = (message) => (message?.innerText || message?.textContent || "").trim() ||
    (message?.matches("button,[role=button]") ? describe(message) : "");
  function lastUserMarker() {
    const thread = conversation();
    const markers = thread.querySelectorAll(userSelector +
      ',h1,h2,h3,h4,h5,h6,[role="heading"],button,[role="button"]');
    return Array.from(markers).findLast((element) => {
      if (!visible(element)) return false;
      if (element.matches(userSelector)) return true;
      if (element.matches('button,[role="button"]')) {
        const label = element.getAttribute("aria-label") || element.getAttribute("title") || element.textContent;
        return /^(copy message|copiar mensaje|edit message|editar mensaje)$/i.test(label.trim());
      }
      return /^(you said|dijiste)\s*:?$/i.test(element.textContent.trim());
    }) || null;
  }
  const normalize = (text) => text.trim().replace(/\s+/g, " ");
  function matchesSubmittedUser(marker, transcript) {
    if (!marker) return false;
    const expected = normalize(transcript);
    const explicit = marker.closest(userSelector) || marker.closest(turnSelector)?.querySelector(userSelector);
    if (explicit) return normalize(messageText(explicit)) === expected ||
      Array.from(explicit.querySelectorAll("p,span,div")).some((part) => normalize(messageText(part)) === expected);

    // Some layouts identify the user turn only through its heading or toolbar.
    const thread = conversation();
    for (let block = marker.parentElement; block && block !== thread; block = block.parentElement) {
      if (block.contains(composer()) || block.querySelector(assistantSelector) ||
          findButton(block, readAloudLabel)) return false;
      if (Array.from(block.querySelectorAll("p,span,div")).some((part) =>
        !part.contains(marker) && visible(part) && normalize(messageText(part)) === expected)) return true;
    }
    return false;
  }

  function submittedMessageId(marker) {
    return (marker?.closest("[data-message-id]") ||
      marker?.closest(turnSelector)?.querySelector('[data-message-author-role="user"][data-message-id]'))
      ?.getAttribute("data-message-id");
  }

  function confirmNewChat() {
    const pending = newChatSubmission;
    if (!pending || (pending.user && !pending.candidate)) return true;
    if (pending.candidate && !composerText()) {
      const user = lastUserMarker();
      const id = submittedMessageId(user);
      const sameUser = !pending.user || pending.user === user || (id && id === pending.messageId);
      if (sameUser && matchesSubmittedUser(user, pending.transcript)) {
        currentRoute = pending.candidate;
        pending.candidate = null;
        pending.user = user;
        pending.messageId = id;
        pending.entry = historyEntry();
        log(pending.replaced ? "Chat URL updated for the same first message." : "New chat confirmed after the first message.");
        return true;
      }
    }
    if (Date.now() >= pending.expires) {
      throw new Error("Could not confirm the new chat after sending the first message.");
    }
    return false;
  }
  function snapshot() {
    return {
      messages: new Map(allAssistantMessages().map((message) => [message, messageText(message)])),
      user: lastUserMarker()
    };
  }
  function generating() {
    const candidates = document.querySelectorAll('button[data-testid="stop-button"],button[aria-label],button[title]');
    return Array.from(candidates).some((button) => {
      if (!visible(button) || button.disabled || button.getAttribute("aria-disabled") === "true") return false;
      const label = button.getAttribute("aria-label") || button.getAttribute("title") || "";
      return button.dataset.testid === "stop-button" ||
        /^(stop generating|stop response|stop streaming|detener generaci[oó]n|detener respuesta)$/i.test(label.trim());
    });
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

  function recordLocally(token, silenceSeconds) {
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect({ name: "voxbridge-whisper" });
      let phase = "starting";
      let timeout;
      const finish = (error, transcript) => {
        if (phase === "done") return;
        phase = "done";
        clearTimeout(timeout);
        cancelCapture = null;
        manualFinish = null;
        ui("finish").disabled = true;
        port.disconnect();
        setMic("off", "Microphone off");
        if (error) reject(new Error(error));
        else resolve(transcript);
      };
      const setDeadline = (milliseconds, message) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => finish(message), milliseconds);
      };
      const finishSpeaking = (message) => {
        if (phase !== "recording") return;
        phase = "closing";
        manualFinish = null;
        ui("finish").disabled = true;
        status(message);
        setDeadline(15000, "The local microphone did not confirm closure.");
        port.postMessage({ action: "finish" });
      };
      cancelCapture = () => finish(null, "");
      port.onDisconnect.addListener(() => {
        finish(chrome.runtime.lastError?.message || "Local Whisper disconnected.");
      });
      port.onMessage.addListener((message) => {
        if (!keepGoing(token)) return finish(null, "");
        if (message.state === "error") return finish(message.error);
        if (message.state === "processing" && phase === "closing") {
          phase = "transcribing";
          setMic("off", "Microphone off");
          status("Transcribing locally with Faster Whisper.");
          setDeadline(180000, "Local transcription timed out.");
          return;
        }
        if (message.state === "transcribed" && phase === "transcribing") {
          return finish(null, message.text);
        }
        if (phase === "recording" && silenceSeconds !== null) {
          if (message.state === "calibrated") {
            setMic("on", "Microphone on");
            status("Listening locally. Speak when ready.");
          } else if (message.state === "speech") {
            status("Speech detected. Waiting for " + silenceSeconds + " seconds of silence.");
          } else if (message.state === "silence") {
            finishSpeaking("Silence detected. Closing the local microphone.");
          }
          return;
        }
        if (message.state !== "recording" || phase !== "starting") return;
        phase = "recording";
        setMic("on", silenceSeconds === null ? "Microphone on" : "Microphone on · calibrating");
        status(silenceSeconds === null ? "Listening locally. Press Finish speaking when done." :
          "Calibrating ambient noise. Wait before speaking.");
        setDeadline(150000, "Recording timed out.");
        ui("finish").disabled = false;
        manualFinish = () => finishSpeaking("Closing the local microphone.");
      });
      status("Opening the local microphone.");
      setDeadline(15000, "Local microphone did not start. Check the Whisper registration.");
      port.postMessage({ action: "start", silenceSeconds });
    });
  }

  async function captureAndSend(token) {
    const editor = composer();
    if (!editor) throw new Error("No visible ChatGPT message composer found.");
    if (composerText()) throw new Error("Clear the message composer before starting VoxBridge.");
    if (generating()) throw new Error("Wait for ChatGPT to finish generating before starting VoxBridge.");
    const userCount = () => document.querySelectorAll('[data-message-author-role="user"]').length;
    const before = userCount();
    const previousUser = lastUserMarker();
    if (playbackDetected(lastAssistant())) throw new Error("Wait for playback to finish before recording.");
    const silenceSeconds = ui("ending").value === "auto" ? ui("silence").valueAsNumber : null;
    if (silenceSeconds !== null && (!Number.isInteger(silenceSeconds) || silenceSeconds < 1 || silenceSeconds > 30)) {
      throw new Error("Choose a whole number between 1 and 30 seconds of silence.");
    }
    const transcript = await recordLocally(token, silenceSeconds);
    if (!keepGoing(token)) return false;
    if (!transcript) throw new Error("No speech detected.");
    if (composer() !== editor || composerText() || generating() || (userCount() !== before || lastUserMarker() !== previousUser)) {
      throw new Error("The conversation or composer changed during recording.");
    }
    editor.focus();
    if (!keepGoing(token) || document.activeElement !== editor || composer() !== editor || composerText()) {
      throw new Error("Could not focus the empty composer.");
    }
    document.execCommand("insertText", false, transcript);
    if (composerText() !== transcript) throw new Error("Could not enter the full transcript in the composer.");
    const send = await until(() => {
      if (composer() !== editor || composerText() !== transcript || generating() || (userCount() !== before || lastUserMarker() !== previousUser)) {
        throw new Error("The composer changed before sending.");
      }
      const candidate = sendButton();
      return visible(candidate) && !candidate.disabled && candidate.getAttribute("aria-disabled") !== "true"
        ? candidate : null;
    }, token, 5000);
    if (!keepGoing(token)) return false;
    if (!send) throw new Error("Send button unavailable. Transcript left in composer.");
    const previous = snapshot();
    const context = newChatContext(currentRoute);
    if (context && !previous.user) {
      newChatSubmission = { context, transcript, expires: Date.now() + 20000 };
      log("Waiting to confirm the new conversation after Send.");
    }
    send.click();
    return previous;
  }

  async function waitForReply(previous, token) {
    status("Waiting for the text-model response.");
    let candidate = null;
    let lastText = "";
    let unchangedSince = 0;
    const deadline = Date.now() + 210000;
    while (keepGoing(token) && Date.now() < deadline) {
      if (!confirmNewChat()) {
        await sleep(300);
        continue;
      }
      const latest = lastAssistant();
      const user = lastUserMarker();
      const text = messageText(latest);
      const followsUser = user && user !== previous.user &&
        Boolean(user.compareDocumentPosition(latest || user) & Node.DOCUMENT_POSITION_FOLLOWING);
      const isNew = latest && previous.messages.get(latest) !== text &&
        (followsUser || (!user && (latest.matches(assistantSelector) || latest.querySelector(assistantSelector))));
      if (isNew && text.length > 0) {
        if (candidate !== latest || lastText !== text) {
          candidate = latest;
          lastText = text;
          unchangedSince = Date.now();
        }
        if (!generating() && Date.now() - unchangedSince > 3100) {
          newChatSubmission = null;
          status("Reply detected. Generation complete.");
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
    return Boolean((message && findButton(message, playbackLabel)) ||
      (message?.matches("button,[role=button]") && playbackLabel.test(describe(message))) ||
      findButton(conversation(), playbackLabel));
  };
  const readAloudControl = (message) =>
    message.matches("button,[role=button]") && readAloudLabel.test(describe(message))
      ? message : findButton(message, readAloudLabel);
  const moreActions = (message) =>
    findButton(message.closest("article, [data-testid^=conversation-turn-]") || message,
      /^more actions|more options|message actions|more$|m[aá]s acciones|m[aá]s opciones/i);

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
        readAloudLabel.test(describe(item)) &&
        item.getAttribute("aria-disabled") !== "true");
    }, token, 3500, 100);
    if (!keepGoing(token)) return false;
    if (!menuItem) {
      // Some Radix menus only react to pointerdown.
      try {
        more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
        more.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }));
      } catch (_) {}
      menuItem = await until(() => Array.from(document.querySelectorAll('[role="menuitem"]'))
        .filter(visible)
        .find((el) => /read aloud|leer en voz alta/i.test(describe(el))), token, 2500, 100);
    }
    if (!keepGoing(token)) return false;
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

  function stop() {
    active = false;
    loopMode = false;
    runId += 1;
    newChatSubmission = null;
    cancelCapture?.();
    ui("finish").disabled = true;
    ui("start").disabled = false;
    ui("once").disabled = false;
    status("Stopped.");
  }
  async function runConversation(continuous) {
    if (active) return;
    active = true;
    loopMode = continuous;
    currentRoute = pathAt(location.href);
    const token = ++runId;
    ui("start").disabled = true;
    ui("once").disabled = true;
    try {
      if (!composer()) throw new Error("ChatGPT composer not found. Open a conversation first.");
      do {
        if (!keepGoing(token)) break;
        const before = await captureAndSend(token);
        if (!before || !keepGoing(token)) break;
        const answer = await waitForReply(before, token);
        if (!keepGoing(token)) break;
        if (!await activateReadAloud(answer, token)) break;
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
        newChatSubmission = null;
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
      navigationFix: 4,
      composer: Boolean(composer()), composerHasText: Boolean(composerText()),
      generating: generating(),
      send: describe(sendButton()) || "NOT FOUND",
      assistantMessages: allAssistantMessages().length,
      userMarker: Boolean(lastUserMarker()),
      readAloudDirect: last ? describe(readAloudControl(last)) || "not visible" : "no response",
      moreActions: last ? describe(moreActions(last)) || "NOT FOUND" : "no response",
      audioElements: document.querySelectorAll("audio").length,
      playback: last ? playbackDetected(last) : false
    };
    log("CONTROL CHECK: " + JSON.stringify(data));
    status("Check complete. See the log below.");
  }

  ui("ending").addEventListener("change", () => {
    ui("silence").disabled = ui("ending").value !== "auto";
  });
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
    currentRoute = pathAt(location.href);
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
  document.addEventListener("visibilitychange", () => {
    if (!active || !document.hidden) return;
    stop();
    log("Stopped because the ChatGPT tab is no longer visible.");
  });
  window.addEventListener("beforeunload", () => {
    active = false;
    runId++;
    cancelCapture?.();
  });
  window.addEventListener("popstate", () => {
    if (active) keepGoing(runId);
  });
  document.addEventListener("click", (event) => {
    if (!active || !event.isTrusted) return;
    const link = event.target.closest?.("a[href]");
    if (!link || link.origin !== location.origin || event.ctrlKey || event.metaKey || event.shiftKey ||
        link.target === "_blank") return;
    const path = pathAt(link.href);
    if (path !== currentRoute && (chatId(path) || newChatContext(path))) stopOnNavigation("chat link");
  }, true);
  setInterval(() => {
    if (active) keepGoing(runId);
  }, 1000);
})();
