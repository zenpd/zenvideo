# Zen Studio: Complete Local Setup Checklist


## 1. Computer and operating system

| Requirement | Why it is needed |
|---|---|
| Windows 10 or 11 | The recording pipeline uses Windows APIs and `winsound`. |
| Python 3.11 or newer | Runs the Studio API and video pipeline.|
| 64-bit Python | Recommended for compatibility with the audio, image, and ONNX packages. |
| Node.js 18 or newer, with npm | Installs and builds the React web interface. |
| PowerShell | Runs the documented Windows setup commands. It is included with Windows. |
| Internet access during setup | Downloads Python/JavaScript packages, Chromium, and voice-model/FFmpeg files. |
| Disk space: about 1.5 GB | README estimate for packages, Chromium, and voice-model files. |
| Additional 1–2 GB per video | The pipeline creates large intermediate audio and video files. |



## 2. Applications to install

### Required

- **Python 3.11+:** 
  Ensure `pip` and `venv` are available.
- **Node.js 18+:** install it and make sure includes npm.
- **A modern browser:** Edge or Chrome can open the Studio page.
- **Playwright Chromium:** a separate browser used by automated recording.
  use this command to install : python -m playwright install chromium
- **Git**
- **Visual Studio Code**


## 3. Python packages installed by this project

Install the names below through the project's root `requirements.txt`
 `pip` also installs each package's dependencies.
Do not install these packages one at a time.

| Package | What it provides |
|---|---|
| `kokoro-onnx` | Local Kokoro voice generation. |
| `pydub` | Audio segment editing and joining. |
| `soundfile` | Reading and writing generated audio. |
| `audioop-lts` | Audio compatibility for Python 3.13 and newer; installed conditionally. |
| `num2words` | Number-to-word conversion for transcripts. |
| `static-ffmpeg` | Locates/downloads the FFmpeg and FFprobe executables used for media work. |
| `python-dotenv` | Loads settings from `.env`. |
| `openai` | Azure OpenAI client used for script drafting. |
| `playwright` | Automates the target app in Chromium. |
| `fastapi` | Web API framework. |
| `uvicorn` | Runs the API server. |
| `sse-starlette` | Streams live job progress to the web interface. |
| `python-multipart` | Handles uploaded files in API requests. |
| `pyyaml` | Reads and validates demo scripts. |
| `numpy` | Processes audio and video data. |
| `pillow` | Creates and edits image frames and visual effects. |
| `onnx` | Enables exact word timing from the Kokoro model. |
| `faster-whisper` | Optional fallback for word timing; the separate Whisper model is not required. |
| `onnxruntime` | Runs ONNX inference; installed as a dependency of `kokoro-onnx`. |

`pip` installs ONNX Runtime and other transitive dependencies automatically.

## 4. Web interface packages

The web interface uses these direct npm packages. `npm` installs them and
their dependencies from `studio/package.json` and `studio/package-lock.json`.

| Package | What it provides |
|---|---|
| `react` 18 | User interface framework. |
| `react-dom` 18 | Displays the React interface in the browser. |
| `vite` 5 | Builds and serves the web interface during development. |
| `@vitejs/plugin-react` 4 | React support for Vite. |



## 5. FFmpeg and media support

- The project needs **FFmpeg** for video encoding, audio
  conversion, media probing, and rendering.
- The Python package `static-ffmpeg` normally fetches these executables
  automatically the first time they are used.


## 6. Required accounts, settings, and files

### Azure OpenAI 


- Azure OpenAI endpoint URL
- API key
- Chat model deployment name


Store these in the local `.env` file.

#### Other AI provider options

The current project is configured for Azure OpenAI only. The alternatives
below are options to consider if the AI integration is adapted; they are
not plug-and-play settings in the current application.

- **Google Gemini:** Google AI API key and a Gemini model name.
- **Anthropic Claude:** Anthropic API key and a Claude model name.
- **OpenAI:** OpenAI API key and a model name.
- **Ollama:** Install Ollama, download a compatible local model, and keep
  Ollama running on the computer. It can run without a cloud API key, but
  requires enough local memory and processing capacity for the chosen model.



### Kokoro voice model files

Place both files in the project root:

- `kokoro-v0_19.onnx`
- `voices.bin`

Together they are about 350 MB. They may not be included in a Git clone.
The installed voice model supports English voices (`en`, `en-us`, `en-gb`).


The project README provides this download command; run it from the project
root when GitHub downloads are allowed:

```powershell
$base = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files"
python -c "import urllib.request as u; u.urlretrieve('$base/kokoro-v0_19.onnx','kokoro-v0_19.onnx')"
python -c "import urllib.request as u; u.urlretrieve('$base/voices.bin','voices.bin')"
```

### Target application and demo materials


- Optional background music must be an `.mp3` file in the project's `music/`
  folder.


## 7. Network and access checklist

Allow the following during installation and use:

- Python package index access for `pip`
- npm registry access for `npm`
- GitHub downloads for Playwright Chromium, Kokoro files, and FFmpeg
- Company VPN or proxy access if required for Azure or the target app



## 8. Install and configure

Run commands in PowerShell from the project root.

### A. Create a virtual environment and install Python packages

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### B. Install Playwright Chromium

```powershell
.\.venv\Scripts\python.exe -m playwright install chromium
```

### C. Add the Kokoro files

Confirm these files exist in the root before generating narration:

```text
kokoro-v0_19.onnx
voices.bin
```

### D. Create and fill in `.env`

```powershell
Copy-Item .env.example .env
```

Set the client's Azure details in `.env`:

```text
AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
AZURE_OPENAI_API_KEY=<client-key>
AZURE_OPENAI_DEPLOYMENT=<chat-deployment>

```


### E. Install frontend packages and build the UI

```powershell
Set-Location studio
npm.cmd install
npm.cmd run build
Set-Location ..
```

### F. Start Zen Studio

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8010 --reload
```

Open `http://127.0.0.1:8010` in Edge, Chrome, or another modern browser.


## 9. Recording and generated files

- Background mode records in a hidden browser; normal computer use can
  continue.
- Full-screen mode captures the display. Do not use the mouse or keyboard
  until recording finishes.
- The pipeline produces 1920×1080 video at 30 fps by default.
- Working files and results are written under `build/`.
- Allow 1–2 GB of free space for each job's working files.
- A microphone is not required for narration; Kokoro creates the voice-over.
- Speakers are not required for the generated video. Recording is silent by
  default.

## 10. Optional items


- **Background music:** add `.mp3` tracks to `music/`.

