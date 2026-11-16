/* Offline simulated turn. Does not contact ChatGPT or any external service. */
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const code = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8');

const html = '<!DOCTYPE html><html><body><main id="thread">' +
  '<article data-message-author-role="assistant"><p>Earlier reply.</p>' +
  '<button aria-label="More actions">More</button></article>' +
  '</main><form><div role="textbox" contenteditable="true" id="prompt-textarea"></div>' +
  '<button type="button" aria-label="Start dictation">Mic</button>' +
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
let dictationStarts = 0;
let readStarts = 0;
function addMoreMenu(article) {
  article.querySelector('[aria-label="More actions"]').addEventListener('click', () => {
    if (doc.querySelector('[role="menu"]')) return;
    const menu = doc.createElement('div');
    menu.setAttribute('role', 'menu');
    const read = doc.createElement('button');
    read.setAttribute('role', 'menuitem');
    read.setAttribute('aria-label', 'Read aloud');
    read.textContent = 'Read aloud';
    read.addEventListener('click', () => {
      readStarts += 1;
      menu.remove();
      const audio = doc.createElement('audio');
      let playing = true;
      Object.defineProperty(audio, 'paused', { get: () => !playing });
      Object.defineProperty(audio, 'ended', { get: () => false });
      doc.body.append(audio);
      setTimeout(() => { playing = false; }, 1000);
    });
    menu.appendChild(read);
    doc.body.appendChild(menu);
  });
}
addMoreMenu(doc.querySelector('article'));

doc.querySelector('[aria-label="Start dictation"]').addEventListener('click', () => {
  dictationStarts += 1;
  const finish = doc.createElement('button');
  finish.type = 'button';
  finish.setAttribute('aria-label', 'Submit dictation');
  finish.textContent = 'Submit dictation';
  finish.addEventListener('click', () => {
    finish.remove();
    doc.querySelector('#prompt-textarea').textContent = 'Hello';
  });
  doc.querySelector('form').append(finish);
});

doc.querySelector('[data-testid="send-button"]').addEventListener('click', () => {
  sent += 1;
  doc.querySelector('#prompt-textarea').textContent = '';
  const user = doc.createElement('article');
  user.setAttribute('data-message-author-role', 'user');
  user.textContent = 'Hello';
  doc.querySelector('#thread').append(user);
  setTimeout(() => {
    const assistant = doc.createElement('article');
    assistant.setAttribute('data-message-author-role', 'assistant');
    assistant.innerHTML = '<p>Hello back. Nice to hear you.</p><button aria-label="More actions">More</button>';
    doc.querySelector('#thread').append(assistant);
    addMoreMenu(assistant);
  }, 100);
});

win.eval(code);
const panel = doc.querySelector('#coveloop-root')?.shadowRoot;
assert.ok(panel, 'CoveLoop should inject its controls');
assert.match(panel.querySelector('#status').textContent, /Idle/);
assert.equal(sent, 0, 'Must never send until explicitly started');
assert.equal(dictationStarts, 0, 'Must never record until explicitly started');

panel.querySelector('#manual').checked = true;
panel.querySelector('#once').click();
setTimeout(() => {
  assert.equal(dictationStarts, 1, 'Should request dictation once');
  panel.querySelector('#finish').click();
}, 800);

setTimeout(() => {
  try {
    assert.equal(sent, 1, 'Should submit exactly one user message');
    assert.equal(readStarts, 1, 'Should start Read Aloud');
    assert.match(panel.querySelector('#status').textContent, /Finished/, 'Must finish once');
    console.log('PASS: opt-in, one dictation, one send, one reply, playback detection, and completion');
    win.close();
  } catch (error) {
    console.error('FAIL:', error.stack);
    win.close();
    process.exitCode = 1;
  }
}, 8100);
