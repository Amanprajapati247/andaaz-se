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
  - Show the clean **Andaaz Se** header and **Dadi's Winter Gajar ka Halwa** loaded in **1. Watch & Learn**.
  - *"Every winter we record Dadi making gajar ka halwa, and all she says is 'thoda sa elaichi' and 'jab tak ghee na chhode'. A microphone can't capture a pinch gesture — and her hands move right after she speaks."*
- **0:25 – 1:05 | Interactive Video & Cue Spotlight (The "Hard Part")**
  - Click `"thoda sa"` in **Spoken Cues** (or the dot on the timeline) to jump directly to her pinch gesture and watch it play.
  - Toggle **Hand Focus** below the video, then click through the **Cue Spotlight** pills and flip between `Before` → `Hand Moment` → `Motion Focus`.
- **1:05 – 1:45 | Visual Doneness & Live "Check My Pan" Verifier**
  - Switch to **2. Check My Pan**.
  - Show *Start* vs *Ready Look* for *"Before the Milk Goes In (Ghee Separation)"*.
  - Click **Sample: Too Early** → show `Keep Cooking` guidance, then click **Sample: Ready Look** (or upload a photo!) → show `Ready · 99% Match`.
- **1:45 – 2:10 | Interactive Cook Mode, Upload & Kitchen Copilot**
  - Switch to **3. Cook Step-by-Step**, scale servings (`− / +`), check off ingredients, start the step countdown timer, click `Next`, and ask *"Can I substitute butter for ghee?"* or *"How much cardamom?"* in **Kitchen Copilot**.
  - Briefly open **+ Upload Video** to show auto-transcribed MP4 upload + live webcam speech recording (plus **Share** & **Delete** controls).
- **2:10 – 2:40 | Proof of AWS Integration (Critical for Judges!)**
  - Click the subtle **Built with AWS** link at the bottom-right of the page to open the 4-stage AWS modal (`Amazon S3` → `Amazon Transcribe` → `AWS Strands Agents` → `Amazon DynamoDB`), then click **Developer Logs** to show the real executed Strands `@tool` traces (and briefly mention `infra/template.yaml` + `backend/Dockerfile`)!
