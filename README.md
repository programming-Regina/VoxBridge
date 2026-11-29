<h1 align="center">VoxBridge</h1>

<p align="center"><img src="docs/images/VoxBridge_logo.png" alt="VoxBridge logo" width="560"></p>
<p align="center"><strong>Your voice. Your pace. Your conversation.</strong></p>
<p align="center">
  <img src="docs/images/badge-version.svg" alt="Version 0.1.0 Alpha">
  <a href="LICENSE"><img src="docs/images/badge-license.svg" alt="MIT license"></a>
  <img src="docs/images/badge-python.svg" alt="Python 3.10">
  <img src="docs/images/badge-windows.svg" alt="Platform: Windows">
</p>
<p align="center">English · <a href="README.es.md" lang="es">Español</a></p>

An open-source, local-first voice interface for ChatGPT, designed to preserve the Standard Voice experience.

**Work in Progress — Alpha**

## Motivation

OpenAI announced the retirement of Standard Voice conversations in ChatGPT. VoxBridge grew out of a need for a voice conversation that lets people decide when they are done speaking and how long they can pause, with fewer interruptions and fewer auditory cues. It aims to preserve that way of taking turns using ChatGPT's text chat and native Read Aloud. [OpenAI's retirement announcement](https://help.openai.com/en/articles/20001638-retiring-advanced-and-standard-voice-in-chatgpt)

## Screenshots

<table>
  <tr>
    <th>Listening locally</th>
    <th>Read Aloud is speaking</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/listening.png" alt="VoxBridge with the microphone on and the Listening locally status" width="300"></td>
    <td align="center"><img src="docs/images/reproduction.png" alt="VoxBridge with the microphone off and the Read Aloud is speaking status" width="300"></td>
  </tr>
  <tr>
    <td>The microphone is on and ready for you to speak.</td>
    <td>ChatGPT reads the reply while the microphone is off.</td>
  </tr>
</table>

## Features and validation

| Feature | Alpha status |
| --- | --- |
| Local Spanish recognition with faster-whisper and automatic text submission | Manually verified in Windows and Chrome. VoxBridge uses the cached model and the ChatGPT web composer. |
| Native Read Aloud | Manually verified for an existing reply and following a new turn. ChatGPT chooses the voice it supplies. |
| Arbor voice | Manual listening tests confirmed that ChatGPT Read Aloud used the original Arbor voice from Standard Voice in the tested setup. The confirmation was by ear. Voice availability can vary by account or interface. |
| Manual ending and continuous conversation | Manually verified. Click **Finish speaking** each turn. In continuous mode, recording resumes after detected playback completion. |
| Automatic ending, ambient calibration and configurable silence | Covered by synthetic-audio tests and a browser simulation. A real Chrome session verified at least two consecutive automatic turns with the interval set to 3 seconds. In both turns the microphone reopened after playback. The interval starts at 5 seconds and accepts whole values from 1 to 30. |
| Existing chats and projects | Manually verified in an existing ChatGPT conversation inside a project. VoxBridge works in the open conversation and uses its existing context. |

## From CoveLoop to VoxBridge

CoveLoop already had a Chrome panel, one-turn and continuous modes, manual and experimental automatic endings, text submission, native Read Aloud and playback detection. It used ChatGPT Dictation for speech recognition and a browser microphone level monitor for automatic ending.

VoxBridge replaces ChatGPT Dictation with local Windows capture and faster-whisper connected through Chrome Native Messaging. It adds an ambient calibration step and adjustable silence duration in the native detector, explicit microphone indicators, and broader detection of replies and controls in the ChatGPT web interface. The original Git history records the starting point and subsequent changes.

## Architecture

```mermaid
flowchart LR
    Mic["Windows microphone"] --> Host["Python host: sounddevice + NumPy"]
    Host --> Detector["Ambient calibration + speech/silence detector"]
    Detector -->|"Silence detected (automatic)"| Worker["Chrome background worker"]
    Panel["VoxBridge panel"] <-->|"Start / finish, status, transcript"| Worker
    Worker <-->|"Native Messaging over stdin/stdout"| Host
    Host -->|"After microphone closes"| Whisper["faster-whisper small · CPU int8"]
    Whisper -->|"Text"| Host
    Panel -->|"Submit text in the composer"| Chat["ChatGPT web conversation"]
    Chat -->|"Generated answer"| Panel
    Panel -->|"Click native Read Aloud"| Read["ChatGPT Read Aloud"]
    Read -->|"Playback confirmed complete"| Panel
```

The extension runs in the ChatGPT tab. A Chrome service worker relays control messages and the resulting text through Native Messaging. Chrome starts the per-turn Python host on demand. A registration in the current Windows user's registry restricts the host to the extension ID entered at setup. The host records mono audio at 16 kHz into memory using the default Windows microphone. [Chrome Native Messaging documentation](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

Automatic mode uses RMS sound levels. It samples one second of ambient noise, requires sustained sound above the calibrated threshold, then waits for the configured silence interval. Manual mode waits for the **Finish speaking** button. After the audio stream closes, faster-whisper transcribes with the cached `small` model, CPU int8, Spanish inference and its VAD filter. The extension sends the transcript through the composer, waits for the new response and attempts Read Aloud. A continuous session reopens the microphone only after observing playback start and finish. The session pauses if playback cannot be confirmed.

## Requirements and installation

- 64-bit Windows and Google Chrome. This is the tested platform. Other systems and browsers remain to be validated.
- Python **3.10** (64-bit recommended), a default microphone enabled for desktop apps, speakers or headphones, and a ChatGPT account with access to the text chat and Read Aloud.
- A CPU capable of running faster-whisper, enough free RAM for inference alongside Chrome, and disk space for Python dependencies and the model cache. A GPU is optional for the upstream library. VoxBridge uses the CPU. No project-specific hardware minimum has been measured. [faster-whisper CPU benchmark](https://github.com/SYSTRAN/faster-whisper#small-model-on-cpu)
- Runtime dependencies are listed in `requirements.txt`. Node.js and jsdom are only for development tests.

1. Clone this repository or download and extract its source. Open PowerShell at the project root.
2. Create the virtual environment, install the pinned dependencies and download the model once. Run the download as the same Windows user who runs Chrome. The model is cached outside the repository.

   ```powershell
   py -3.10 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -c "from faster_whisper.utils import download_model; download_model('small')"
   ```

3. Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and select this repository's `extension` folder. Copy the extension ID shown by Chrome.

   <img src="docs/images/chrome_extension.png" alt="The VoxBridge 0.1.0 Alpha card enabled in Chrome Extensions" width="418">

   *VoxBridge enabled on the Chrome Extensions page.*

4. From the repository root, replace `YOUR_EXTENSION_ID` below with that ID and run the command. It registers the local host for the current Windows user. Chrome launches it as needed, with no server to start separately.

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\native\register.ps1 -ExtensionId YOUR_EXTENSION_ID
   ```

5. Open or refresh an existing conversation on [ChatGPT](https://chatgpt.com/). Find the **VoxBridge** panel near the bottom left. Try **Read last reply** first to check availability and hear the voice your account supplies.
6. With the composer empty, select **Manual**, click **One turn**, speak when the panel shows it is listening, then click **Finish speaking**. To test automatic ending, select **Automatic**, leave the interval at **5**, wait for calibration, speak, and pause. Try **Start continuous** after a successful single turn. **Stop** cancels the active session.

If the repository moves or Chrome assigns a different extension ID, reload the unpacked extension from its new path and run registration again. Existing installations with the previous native host registration can reload the extension in place. VoxBridge falls back to the previous registration when the new host is absent.

## Privacy and costs

VoxBridge stores microphone audio in process memory and uses local speech recognition. It sends no microphone audio to an external transcription service. The extension sends the resulting text through the ChatGPT web interface and keeps no separate audio or transcript archive. The conversation follows your ChatGPT settings.

VoxBridge needs no paid API, API key or additional subscription. Installation and the initial model download require internet access. In use, ChatGPT requires connectivity to generate replies and synthesize Read Aloud speech. ChatGPT's own terms, feature availability and usage limits apply.

## Accessibility

- Manual ending lets you take as long a pause as you need within the recording timeout.
- Automatic ending lets you set your own silence interval and finish early with the button.
- Visual indicators show calibration, microphone status, generation and playback. VoxBridge adds no presence tones or confirmation sounds.
- Listening and playback alternate to reduce interruptions and let people adapt the flow to different cognitive and sensory needs.

The project makes no medical claims or claims of compliance with accessibility standards.

## Known limitations

- Read Aloud and the voice it supplies depend on ChatGPT. Future UI changes can break reply detection, submission, or playback.
- The alpha is configured for Spanish. Accuracy and speed vary by microphone, background noise, and CPU. Automatic sensing uses sound level and can mistake sustained noise for speech.
- The host uses the default Windows recording device and caps recording at 150 seconds. A continuous session pauses if playback cannot be confirmed.
- Other languages, voices, browsers, and operating systems need testing. This experimental build can make transcription or turn-detection mistakes.

## Roadmap

- [ ] Repeat automatic ending with the default 5-second interval and with different microphones and ambient noise levels.
- [ ] Repeat the consecutive automatic-turn test on a second Windows setup and confirm the microphone stays off during generation and reading.
- [ ] Record compatibility results across ChatGPT layouts, Read Aloud voices, microphones and Windows systems.
- [ ] Add a recognition language setting and test it with community speakers.
- [ ] Test keyboard navigation and screen-reader announcements with users, and refine the indicators and controls.
- [ ] Test a fresh installation and streamline model setup and host registration.
- [ ] Evaluate other Chromium browsers, macOS and Linux without affecting the Windows workflow.

## Contributing

Bug reports, tests with different voices, languages or hardware, accessibility suggestions, documentation and code improvements, and pull requests are welcome. For a bug, include your operating system, browser, voice or language if relevant, and steps to reproduce it. Use synthetic examples and omit private chats, recordings, and account details.

Run the local checks from the project root. Use a current Node.js version supported by jsdom for the browser simulation. The tests do not contact ChatGPT.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_silence.py
npm ci
npm run check
npm test
```

## Authorship and maintenance

VoxBridge is developed and maintained by **Regina Molares**.

[![LinkedIn: Regina Molares](docs/images/badge-linkedin.svg)](https://www.linkedin.com/in/regina-molares)

## Acknowledgments and license

VoxBridge is derived from [CoveLoop-Windows](https://github.com/marisombra-dev/CoveLoop-Windows) by [Marisombra (marisombra-dev)](https://github.com/marisombra-dev), whose prototype was inspired by [ChatLoop](https://github.com/LittleLoopLab/ChatLoop). The original MIT [license](LICENSE) and its 2026 Marisombra copyright notice are preserved.

The project uses [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and [CTranslate2](https://github.com/OpenNMT/CTranslate2) for local inference with [OpenAI's Whisper](https://github.com/openai/whisper), [python-sounddevice](https://github.com/spatialaudio/python-sounddevice) and [PortAudio](https://www.portaudio.com/) for audio input, and [NumPy](https://numpy.org/) for signal processing. Chrome provides Native Messaging and ChatGPT provides text generation and Read Aloud.

VoxBridge is an independent project. It is not affiliated with, sponsored by, or officially endorsed by OpenAI.
