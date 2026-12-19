# Winter Hacks Submission Pack — Andaaz Se

Use this guide when filling out the WeMakeDevs Winter Hacks submission form and recording your under-3-minute YouTube demo video.

---

## 1. Pre-Submission Checklist (Do Before Midnight Dec 20, 2026)

- [ ] Checked in on `https://www.wemakedevs.org/aws/winter`
- [ ] University enrollment verified on **AWS Builder Center** via SheerID (plus profile photo + bio added)
- [ ] Created a **public GitHub repository** and pushed commits from `Dec 20, 2026` (within the Dec 17–20 event window!)
- [ ] Recorded a **YouTube demo video under 3 minutes** (Public or Unlisted) and tested opening the YouTube link in an **Incognito / signed-out browser**

---

## 2. Project Writeup (Copy-Paste Ready for WeMakeDevs Form)

### Project Name
`Andaaz Se — Multimodal Winter Recipe & Kitchen Copilot`

### Tagline
`Lining up what Dadi says with what her hands actually do — turning "thoda sa" and "jab tak ghee na chhode" into exact beginner-proof metrics and visual pan checkpoints using AWS Strands Agents.`

### The Problem
Every winter, students living away from home ask their parents or grandparents for recipes like *Gajar ka Halwa* or *Dal Tadka*. Instead of grams and timers, we get Hinglish audio cues like *"thoda sa elaichi"*, *"ek katori doodh"*, or *"jab tak ghee na chhode tab tak bhuno"*. Worse, in real cooking videos, the spoken phrase and the actual hand gesture rarely happen at the exact same second — and a microphone alone can't tell a beginner what *"carrots before the milk goes in"* is supposed to look like.

### What We Built
**Andaaz Se** decodes home-cooking videos into beginner-proof, interactive recipes:
1. **Audio-Visual Temporal Cue Alignment:** Aligns Hinglish word-level transcript timestamps from **Amazon Transcribe** with adaptive dense **OpenCV** frame sampling around vague *Andaaz* phrases, pinpointing the exact gesture peak frame (e.g., `+1.3s` after speech), measuring pour/pinch duration and pan ROI area, and tracking HSV caramelization & specular ghee-sheen gloss.
2. **3-Agent AWS Strands Pipeline (`strands-agents`):**
   - `CueAlignmentAgent` translates hand-pinch/ladle gestures into exact metrics (`1/4 tsp · 1.2 g`, `3 tbsp · 45 ml`) with confidence and visual proof.
   - `VisualDonenessAgent` extracts *Before vs. Target Look* visual checkpoints and powers **"Check My Pan"** — upload a photo of your pan mid-cook to get an instant `TOO_EARLY / ALMOST_READY / READY_FOR_NEXT_STEP` verdict with a side-by-side color & gloss comparison.
   - `FirstTimerCoachAgent` builds step timers and a hands-free **Voice Kitchen Copilot** (Web Speech API + TTS).
3. **End-to-End AWS Stack:** Videos, annotated keyframes, and Transcribe JSON artifacts are stored in **Amazon S3**, decoded recipes persist in **Amazon DynamoDB**, and `infra/template.yaml` + `amplify.yml` provide 1-command deployment to **AWS Lambda + HTTP API + Amazon Bedrock + AWS Amplify** (while running locally out of the box via **AWS Strands Agents SDK** + **Moto** local AWS server).

### Where AWS Fits
- **AWS Strands Agents SDK (`strands-agents`)**: Core multi-agent orchestration (`CueAlignmentAgent`, `VisualDonenessAgent`, `FirstTimerCoachAgent`) with `@tool` execution traces and `BedrockModel` / `LocalCulinarVisionModel`.
- **Amazon S3 (`boto3`)**: Stores source cooking videos, CV-annotated ROI keyframes, pan-check comparisons, and Transcribe JSON outputs.
- **Amazon Transcribe (`boto3`)**: Word-level timestamped Hinglish transcript schema (`en-IN` / `hi-IN`).
- **Amazon DynamoDB (`boto3`)**: Persists decoded recipes (`AndaazSeRecipes` table).
- **AWS SAM, Lambda & Amplify**: Production IaC (`infra/template.yaml`) and hosting config (`amplify.yml`).

### AI Coding Tools Used (Required by Section 03 of Winter Hacks Rules)
- Antigravity AI coding assistant (used for architecture planning, Python/TypeScript scaffolding, test generation, and verification).

---

## 3. Under-3-Minute YouTube Demo Video Script (Target: 2:35)

Record your screen at `1080p` (`http://localhost:5173`) with clear voiceover:

- **0:00 – 0:25 | The Hook & Problem**
  - Show the **Andaaz Se** header and **Dadi's Winter Gajar ka Halwa** loaded in the studio.
  - *"Every winter we record Dadi making gajar ka halwa, and all she says is 'thoda sa elaichi' and 'jab tak ghee na chhode'. A microphone can't capture a pinch gesture — and her hands move a second after she speaks."*
- **0:25 – 1:05 | Synchronized Video & Andaaz Gesture Decoder (The "Hard Part")**
  - Play the video briefly, then click the `"thoda sa"` highlight in the **Amazon Transcribe Hinglish Feed** (or the Saffron diamond pin on the timeline).
  - Point out how the video jumps to Dadi's exact pinch peak (`+1.2s` offset from speech!), toggle **Inspect CV ROI**, and scroll down to the **3-Frame Visual Evidence Strip** (`Before` → `Peak` → `CV ROI Mask` with motion flux, pour span, and `1/4 tsp / 1.2 g` calibration).
- **1:05 – 1:45 | Visual Doneness & Live "Check My Pan" Verifier**
  - Switch to the **Visual Doneness & Check My Pan** tab.
  - Show Checkpoint 1 (*"Before the Milk Goes In"* — target crimson-amber swatch & gloss index).
  - Click **Test: Too Early** → show `TOO_EARLY / ALMOST_READY` coaching tip and side-by-side comparison.
  - Then click **Test: Dadi Target** (or upload your own pan photo!) → show `READY_FOR_NEXT_STEP` (`99%` readiness!).
- **1:45 – 2:10 | Cook-Along, Voice Copilot & Custom Upload**
  - Click **Cook-Along & Voice Copilot**, start the step timer, and click *"How much cardamom is thoda sa?"* to watch `FirstTimerCoachAgent` answer and jump to the gesture.
  - Open **Decode Video / Record** briefly to show real `.mp4`/webcam upload support (or switch to **Chacha's Dal Tadka**!).
- **2:10 – 2:40 | Proof of AWS Integration (Critical for Judges!)**
  - Switch to the **AWS Strands & Cloud Trace** tab.
  - Show live **AWS Strands Multi-Agent Tool Execution Trace** (`CueAlignmentAgent`, `VisualDonenessAgent`, `FirstTimerCoachAgent`), real **Amazon S3 objects** (`s3://andaaz-se-media/...`), **Amazon Transcribe word-level JSON**, **DynamoDB item preview**, and `infra/template.yaml` AWS SAM manifest!
