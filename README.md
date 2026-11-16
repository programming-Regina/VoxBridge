# CoveLoop for Windows

**Experimental, opt-in voice turn-taking for ChatGPT in Chrome.**

CoveLoop tries to automate this sequence inside an existing ChatGPT conversation:

**Speak → ChatGPT Dictation → text response → ChatGPT Read Aloud → speak again.**

It uses the ChatGPT features available to your account. It **does not** contain, copy, clone, or guarantee the availability of the original Cove voice. If Read Aloud changes or disappears, CoveLoop cannot restore it.

> [!IMPORTANT]
> **Prototype v0.1.0.** The core turn sequence passed a simulated browser test, but has **not yet been verified end-to-end on the real ChatGPT website**. The UI is liable to change. Start with the diagnostic and one-turn modes. Do not depend on it for time-critical communication.

## Install (Google Chrome on Windows)

1. Download/clone this repository to a local folder.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the **`extension`** subfolder (the folder containing `manifest.json`).
5. Open an existing conversation at [chatgpt.com](https://chatgpt.com/) and refresh.
6. Find the **🎙 CoveLoop** controls in the bottom-left of the page.

No third-party API keys or subscriptions are needed beyond ChatGPT access. This is a browser extension, **not** an installable Windows EXE or an Android APK.

## First-time test

1. Open the CoveLoop panel and click **Check controls**. Check whether it can locate the composer, Dictation, and Read Aloud controls.
2. Click **Read last reply** first. It tries to play the latest existing assistant message without sending anything. Confirm the actual voice used.
3. Select **Manual speech ending** for the first conversational test, then click **One turn**. Speak, click **Finish speaking**, and observe one ChatGPT response and its playback.
4. Try **Start continuous** only after one-turn mode works reliably. Uncheck manual ending to experiment with automatic silence detection.

Use **Stop** to disable CoveLoop. If the ChatGPT microphone is already recording, stop its recording manually if needed.

## How it works

The extension injects a control panel into chatgpt.com and uses visible buttons and menu items on the ChatGPT webpage. The browser's microphone supports an optional speech-end detector based on sound level, or you can finish speaking manually.

It does **not** send recorded audio to a new service. ChatGPT Dictation and Read Aloud are still provided by OpenAI, subject to OpenAI's own behavior and terms.

CoveLoop watches for the next assistant response, opens Read Aloud where the UI exposes it, and tries to detect playback by monitoring HTML audio state or visible playback controls. When it cannot confirm playback or message completion, it pauses instead of continuing blindly.

The controls run only when explicitly activated. The extension requests host access only for ChatGPT domains and no broad browser-history, clipboard, or external network permissions.

## Limitations

- **Not fully tested against the live service.** ChatGPT changes to selectors, labels, menus, or playback can break the loop.
- **Original Cove voice is not included.** Read Aloud must provide it independently.
- Automatic microphone monitoring is experimental and uses a simple RMS sound threshold, not the Silero model from ChatLoop. Try the manual mode first.
- HTML audio elements are not guaranteed to be visible to content scripts. When playback cannot be confirmed, CoveLoop intentionally pauses.
- No barge-in or simultaneous full-duplex conversation. Turns are sequential.
- Interface labels are currently expected in English.
- A changed ChatGPT conversation or page reload interrupts the loop. The existing conversation is not modified outside actions explicitly started by the user.

## Safety & privacy

- Source is readable under `extension/content.js`.
- No analytics, ads, telemetry, third-party service calls, or credential collection.
- No conversation transcript persistence, account impersonation, or background message sending.
- ChatGPT itself continues to process dictated audio and messages according to its own terms.
- CoveLoop only begins a turn after you click a Start button. The continuous option can send additional messages until you stop it.
- Install only after reviewing the source. This is a proof of concept and not security-audited software.

## Development / tests

```bash
npm install
npm test
```

The test uses `jsdom` to simulate the ChatGPT interface; it does **not** log into ChatGPT or submit live messages. To perform a JavaScript syntax check:

```bash
node --check extension/content.js
```

## Origin & acknowledgments

Inspired by the [ChatLoop Android helper](https://github.com/LittleLoopLab/ChatLoop) and its approach to automating ChatGPT Dictation and Read Aloud. **This is an independent Windows implementation, not a port of ChatLoop's unpublished Android source or APK.**

Not affiliated with, endorsed by, or supported by OpenAI or LittleLoopLab. ChatGPT and associated names and voices belong to their respective owners.

## License

MIT. See [LICENSE](LICENSE).
