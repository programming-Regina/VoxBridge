/* Offline simulated turn. Does not contact ChatGPT or any external service. */
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const code = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8');

const html = '<!DOCTYPE html><html><body><main id="thread" aria-label="Conversation">' +
  '<div><h2>ChatGPT said:</h2><p>Earlier reply.</p>' +
  '<button aria-label="Read aloud"></button></div>' +
  '</main><form><div role="textbox" contenteditable="true" id="prompt-textarea"></div>' +
  '<button type="button" data-testid="send-button">Send</button></form></body></html>';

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
  doc.querySelector('#thread').append(user);
  setTimeout(() => {
    const assistant = doc.createElement('div');
    assistant.innerHTML = '<h2>ChatGPT said:</h2><p>Hola.</p><button aria-label="Read aloud"></button>';
    doc.querySelector('#thread').append(assistant);
    addPlayback(assistant.querySelector('[aria-label="Read aloud"]'));
    generating = false;
    stopGenerating.remove();
  }, 100);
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
  assert.match(ui('status').textContent, /Idle/);
  assert.equal(sent, 0);
  assert.equal(recordingStarts, 0);
  ui('diagnose').click();
  assert.match(ui('logs').textContent, /"assistantMessages":1/);

  ui('once').click();
  await until(() => !ui('finish').disabled, 'Manual recording should start');
  assert.equal(lastSilence, null);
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
  console.log('PASS: manual and automatic turns, recognition, cancellation, and microphone sequencing');
}

test().catch((error) => {
  console.error('FAIL:', error.stack);
  process.exitCode = 1;
}).finally(() => win.close());
