/* Offline simulated turn. Does not contact ChatGPT or any external service. */
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const code = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8');

const html = '<!DOCTYPE html><html><body><main id="thread" aria-label="Conversation">' +
  '<div><h2>ChatGPT said:</h2><p>Earlier reply.</p>' +
  '<button aria-label="Read aloud"></button></div>' +
  '</main><main aria-label="Composer"><form><div role="textbox" contenteditable="true" id="prompt-textarea"></div>' +
  '<button type="button" data-testid="send-button">Send</button></form></main></body></html>';

const dom = new JSDOM(html, {
  url: 'https://chatgpt.com/c/offline-test',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const win = dom.window;
const doc = win.document;

// jsdom has no layout, so simulate a visible Chrome page.
const originalShadow = win.Element.prototype.attachShadow;
win.Element.prototype.attachShadow = function () {
  return originalShadow.call(this, { mode: 'open' });
};
win.HTMLElement.prototype.getClientRects = function () { return [{ width: 60, height: 24 }]; };

let sent = 0;
let recordingStarts = 0;
let readStarts = 0;
let generating = false;
let playback = false;
let microphone = false;
let lastSilence;
let sendRoute;
let renderDelay = 0;
function addPlayback(read) {
  read.addEventListener('click', () => {
    assert.equal(microphone, false, 'Microphone must be closed when Read Aloud starts');
    assert.equal(generating, false, 'Read Aloud must wait for generation to finish');
    readStarts += 1;
    playback = true;
    const audio = doc.createElement('audio');
    let playing = true;
    Object.defineProperty(audio, 'paused', { get: () => !playing });
    Object.defineProperty(audio, 'ended', { get: () => false });
    doc.body.append(audio);
    setTimeout(() => { playing = false; playback = false; }, 1000);
  });
}
addPlayback(doc.querySelector('[aria-label="Read aloud"]'));

win.chrome = {
  runtime: {
    connect({ name }) {
      assert.equal(name, 'voxbridge-whisper');
      let onMessage;
      let disconnected = false;
      return {
        onMessage: { addListener(callback) { onMessage = callback; } },
        onDisconnect: { addListener() {} },
        postMessage({ action, silenceSeconds }) {
          const emit = (message, delay = 0) => setTimeout(() => {
            if (!disconnected) onMessage(message);
          }, delay);
          if (action === 'start') {
            assert.equal(generating, false, 'Microphone should never start during generation');
            assert.equal(playback, false, 'Microphone should never start during playback');
            assert.equal(microphone, false, 'Only one microphone stream can be active');
            microphone = true;
            lastSilence = silenceSeconds;
            recordingStarts += 1;
            emit({ state: 'recording' });
            if (silenceSeconds !== null) {
              emit({ state: 'calibrated' }, 20);
              emit({ state: 'speech' }, 40);
              emit({ state: 'silence' }, 125);
            }
          } else {
            microphone = false;
            emit({ state: 'processing' });
            emit({ state: 'transcribed', text: 'Hola' }, 10);
          }
        },
        disconnect() { disconnected = true; microphone = false; }
      };
    }
  }
};
doc.execCommand = (command, _showUI, text) => {
  assert.equal(command, 'insertText');
  doc.activeElement.textContent = text;
  return true;
};
doc.querySelector('[data-testid="send-button"]').addEventListener('click', () => {
  assert.equal(doc.querySelector('#prompt-textarea').textContent, 'Hola');
  assert.equal(microphone, false, 'Microphone must be closed before sending text');
  sent += 1;
  generating = true;
  const stopGenerating = doc.createElement('button');
  stopGenerating.dataset.testid = 'stop-button';
  doc.body.append(stopGenerating);
  doc.querySelector('#prompt-textarea').textContent = '';
  const user = doc.createElement('article');
  user.innerHTML = '<p>Hola</p><button aria-label="Copy message"></button>';
  if (sendRoute) {
    win.history.replaceState({}, '', sendRoute);
    win.dispatchEvent(new win.PopStateEvent('popstate'));
    sendRoute = null;
  }
  const thread = doc.querySelector('#thread');
  const delay = renderDelay;
  renderDelay = 0;
  setTimeout(() => thread.append(user), delay);
  setTimeout(() => {
    const assistant = doc.createElement('div');
    assistant.innerHTML = '<h2>ChatGPT said:</h2><p>Hola.</p><button aria-label="Read aloud"></button>';
    thread.append(assistant);
    addPlayback(assistant.querySelector('[aria-label="Read aloud"]'));
    generating = false;
    stopGenerating.remove();
  }, delay + 100);
});

win.eval(code);
const panel = doc.querySelector('#voxbridge-root')?.shadowRoot;
assert.ok(panel, 'VoxBridge should inject its controls');
const ui = (id) => panel.querySelector('#' + id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate, description) {
  const deadline = Date.now() + 10000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, description);
    await wait(25);
  }
}

async function test() {
  const pillLogo = ui('pill').querySelector('svg.logo');
  assert.ok(pillLogo);
  assert.ok(ui('panel').querySelector('h3 svg.logo'));
  assert.match(ui('status').textContent, /Idle/);
  assert.equal(sent, 0);
  assert.equal(recordingStarts, 0);
  ui('diagnose').click();
  assert.match(ui('logs').textContent, /"assistantMessages":1/);

  ui('once').click();
  await until(() => !ui('finish').disabled, 'Manual recording should start');
  assert.equal(lastSilence, null);
  win.history.replaceState({}, '', '/c/offline-test?source=voice-test');
  ui('finish').click();
  await until(() => /Finished/.test(ui('status').textContent), 'Manual turn should finish');
  assert.equal(sent, 1);
  assert.equal(readStarts, 1);

  ui('ending').value = 'auto';
  ui('ending').dispatchEvent(new win.Event('change'));
  assert.equal(ui('silence').disabled, false);
  assert.equal(ui('silence').valueAsNumber, 5);
  ui('silence').value = '3';
  ui('start').click();
  await until(() => sent === 2, 'Automatic silence should submit a message without a click');
  assert.equal(lastSilence, 3);
  assert.match(ui('logs').textContent, /Calibrating ambient noise/);
  assert.equal(ui('mic').dataset.state, 'off');
  assert.equal(recordingStarts, 2);
  await until(() => playback, 'Read Aloud should start');
  assert.equal(ui('mic').dataset.state, 'off');
  assert.equal(recordingStarts, 2);
  await until(() => recordingStarts === 3, 'Continuous mode should resume after playback');
  ui('stop').click();
  await wait(200);
  assert.equal(sent, 2, 'Stop must discard the third recording');
  assert.equal(ui('mic').dataset.state, 'off');
  ui('ending').value = 'manual';
  ui('ending').dispatchEvent(new win.Event('change'));

  // ChatGPT keeps the previous conversation region mounted during SPA navigation.
  const firstThread = doc.querySelector('#thread');
  firstThread.removeAttribute('id');
  firstThread.setAttribute('hidden', '');
  firstThread.insertAdjacentHTML('beforeend', '<button data-testid="stop-button">Stop generating</button>');
  const mounted = doc.createElement('main');
  mounted.id = 'thread';
  mounted.setAttribute('aria-label', 'Conversation');
  firstThread.after(mounted);
  win.history.pushState({}, '', '/');
  doc.querySelector('#prompt-textarea').textContent = 'Hola';
  doc.querySelector('[data-testid="send-button"]').click();
  win.history.replaceState({}, '', '/c/manually-started');
  await until(() => !generating, 'Manual conversation should finish generating');
  ui('diagnose').click();
  const diagnostic = ui('logs').textContent.split('\n').findLast((line) => line.includes('CONTROL CHECK:'));
  assert.match(diagnostic, /"assistantMessages":1/);
  assert.match(diagnostic, /"userMarker":true/);
  assert.match(diagnostic, /"readAloudDirect":"read aloud"/);
  ui('read').click();
  await until(() => /Read Aloud finished/.test(ui('status').textContent),
    'Read last reply should use the new region without a reload');

  // The browser commits a conversation URL before the first user turn is rendered.
  mounted.replaceChildren();
  win.history.pushState({}, '', '/');
  const suggestion = doc.createElement('button');
  suggestion.textContent = 'Explain the Stop generating button';
  const disabledStop = doc.createElement('button');
  disabledStop.dataset.testid = 'stop-button';
  disabledStop.disabled = true;
  doc.body.append(suggestion, disabledStop);
  doc.querySelector('#prompt-textarea').textContent = '\u200B';
  sendRoute = '/c/started-by-voxbridge';
  renderDelay = 1250;
  ui('once').click();
  await until(() => !ui('finish').disabled, 'An empty chat should start recording');
  ui('finish').click();
  await until(() => /New chat confirmed after the first message/.test(ui('logs').textContent),
    'The initial URL should be confirmed');
  win.history.replaceState({}, '', '/c/final-voice-chat');
  win.dispatchEvent(new win.PopStateEvent('popstate'));
  await until(() => /Finished/.test(ui('status').textContent), 'New voice chat should finish and read its reply');
  assert.equal(win.location.pathname, '/c/final-voice-chat');
  assert.match(ui('logs').textContent, /Chat URL updated for the same first message/);
  assert.match(ui('logs').textContent, /New chat confirmed after the first message/);
  assert.equal(sent, 4);
  assert.equal(readStarts, 4);

  // Switching away after Finish, while transcription is pending, must not submit.
  ui('once').click();
  await until(() => !ui('finish').disabled, 'Recording should start in an existing chat');
  ui('finish').click();
  win.history.pushState({}, '', '/c/another-chat');
  win.dispatchEvent(new win.PopStateEvent('popstate'));
  await until(() => /changed ChatGPT conversations/.test(ui('logs').textContent) && !ui('once').disabled,
    'A switch to a different chat must stop the turn');
  assert.equal(sent, 4, 'Never send the pending transcript in the destination chat');
  assert.equal(microphone, false);
  assert.equal(doc.querySelector('#prompt-textarea').textContent, '');

  // A new history entry for another chat cancels the session, even while waiting for the first reply.
  mounted.replaceChildren();
  win.history.pushState({}, '', '/');
  sendRoute = '/c/provisional';
  ui('once').click();
  await until(() => !ui('finish').disabled, 'Another new session should start');
  ui('finish').click();
  await until(() => win.location.pathname === '/c/provisional', 'First navigation should be provisional');
  await wait(350);
  win.history.pushState({}, '', '/c/unrelated');
  await until(() => !ui('once').disabled, 'Second navigation should cancel the session');
  assert.equal(sent, 5, 'Only the first message may be sent');
  assert.equal(readStarts, 4, 'Never start playback in the unrelated chat');
  assert.equal(microphone, false);
  doc.querySelector('#prompt-textarea').textContent = 'My unfinished draft';
  ui('once').click();
  await until(() => /Clear the message composer/.test(ui('status').textContent), 'Draft should block capture');
  assert.equal(doc.querySelector('#prompt-textarea').textContent, 'My unfinished draft');
  assert.equal(microphone, false);

  doc.querySelector('#prompt-textarea').textContent = '';
  ui('once').click();
  await until(() => !ui('finish').disabled, 'The original tab should start recording');
  Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
  doc.dispatchEvent(new win.Event('visibilitychange'));
  assert.equal(microphone, false, 'Changing tabs must close the original tab microphone');
  assert.equal(sent, 5, 'Changing tabs cannot send another message');
  assert.match(ui('logs').textContent, /tab is no longer visible/);
  assert.equal(ui('pill').querySelector('svg.logo'), pillLogo, 'Status changes must preserve the logo');
  assert.match(ui('pill-label').textContent, /Stopped/);
  console.log('PASS: voice turns, SPA navigation, draft protection, and cancellation on chat or tab switch');
}

test().catch((error) => {
  console.error('FAIL:', error.stack);
  process.exitCode = 1;
}).finally(() => win.close());
