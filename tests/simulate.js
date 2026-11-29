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
function addPlayback(read) {
  read.addEventListener('click', () => {
    readStarts += 1;
    const audio = doc.createElement('audio');
    let playing = true;
    Object.defineProperty(audio, 'paused', { get: () => !playing });
    Object.defineProperty(audio, 'ended', { get: () => false });
    doc.body.append(audio);
    setTimeout(() => { playing = false; }, 1000);
  });
}
addPlayback(doc.querySelector('[aria-label="Read aloud"]'));

win.chrome = {
  runtime: {
    connect({ name }) {
      assert.equal(name, 'arborloop-whisper');
      let onMessage;
      let disconnected = false;
      return {
        onMessage: { addListener(callback) { onMessage = callback; } },
        onDisconnect: { addListener() {} },
        postMessage({ action }) {
          if (action === 'start') recordingStarts += 1;
          setTimeout(() => {
            if (!disconnected) {
              onMessage(action === 'start' ? { state: 'recording' } : { state: 'transcribed', text: 'Hola' });
            }
          }, 0);
        },
        disconnect() { disconnected = true; }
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
  sent += 1;
  doc.querySelector('#prompt-textarea').textContent = '';
  const user = doc.createElement('article');
  user.innerHTML = '<p>Hola</p><button aria-label="Copy message"></button>';
  doc.querySelector('#thread').append(user);
  setTimeout(() => {
    const assistant = doc.createElement('div');
    assistant.innerHTML = '<h2>ChatGPT said:</h2><p>Hola.</p><button aria-label="Read aloud"></button>';
    doc.querySelector('#thread').append(assistant);
    addPlayback(assistant.querySelector('[aria-label="Read aloud"]'));
  }, 100);
});

win.eval(code);
const panel = doc.querySelector('#coveloop-root')?.shadowRoot;
assert.ok(panel, 'CoveLoop should inject its controls');
assert.match(panel.querySelector('#status').textContent, /Idle/);
assert.equal(sent, 0, 'Must never send until explicitly started');
assert.equal(recordingStarts, 0, 'Must never record until explicitly started');

panel.querySelector('#diagnose').click();
assert.match(panel.querySelector('#logs').textContent, /"assistantMessages":1/);
panel.querySelector('#once').click();
setTimeout(() => {
  assert.equal(recordingStarts, 1, 'Should start local recording once');
  panel.querySelector('#finish').click();
}, 800);

setTimeout(() => {
  try {
    assert.equal(sent, 1, 'Should submit exactly one user message');
    assert.equal(readStarts, 1, 'Should start Read Aloud');
    assert.match(panel.querySelector('#status').textContent, /Finished/, 'Must finish once');
    console.log('PASS: opt-in, one local transcription, one send, one reply, playback detection, and completion');
    win.close();
  } catch (error) {
    console.error('FAIL:', error.stack);
    win.close();
    process.exitCode = 1;
  }
}, 8100);
