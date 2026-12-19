# Andaaz Se — Dadi's Winter Kitchen, Decoded on AWS

> **WeMakeDevs × AWS Builder Center Winter Hacks (Dec 17–20, 2026)**
>
> *Record your dadi making gajar ka halwa and turn her running commentary into a recipe a first-timer can follow — aligning what she says with what her hands actually do.*

---

## The Hard Problem Solved

Indian family recipes are passed down in **"Andaaz"** (*"thoda sa elaichi"*, *"ek katori doodh"*, *"jab tak ghee na chhode"*) — and in kitchen videos, **what the cook says and what her hands do are rarely simultaneous**. A cook says *"thoda sa"* at `17.6s` while the 2-finger pinch gesture actually occurs at `19.1s`, and a microphone can never hear how glossy the carrots should look before the milk goes in.

**Andaaz Se** solves both halves with a multimodal **AWS Strands Agents + Computer Vision + AWS Cloud** pipeline:

1. **Audio-Visual Temporal Cue Alignment (`OpenCV` + `Amazon Transcribe`):**
   - Extracts Hinglish (`hi-IN` / `en-IN`) word-level timestamps and flags vague *Andaaz* phrases.
   - Runs adaptive dense frame sampling around each spoken cue window `[t - 1.5s, t + 3.5s]` to pinpoint the **exact visual gesture peak** (`alignment_offset_sec`), pour duration, active pan ROI area, HSV/Lab caramelization shift, and specular ghee-sheen gloss index.
2. **AWS Strands Multi-Agent Orchestration (`strands-agents`):**
   - `CueAlignmentAgent` (`@tool calibrate_all_cues`): Translates hand gestures & pour durations into exact metric + spoon measurements with confidence & reasoning.
   - `VisualDonenessAgent` (`@tool build_doneness_checkpoints` & `@tool compare_live_pan_frame`): Builds visual *Before vs. Target Look* checkpoints and powers live **"Check My Pan"** photo verification (`TOO_EARLY` / `ALMOST_READY` / `READY_FOR_NEXT_STEP`).
   - `FirstTimerCoachAgent` (`@tool synthesize_beginner_recipe` & `@tool answer_cooking_question`): Generates beginner-proof steps, countdown timers, and a hands-free **Voice Kitchen Copilot** (Web Speech API + TTS).
3. **Full AWS Architecture (Runs Locally with Zero AWS Credits Required, Deploys 1-Click to AWS Cloud):**
   - **AWS Strands Agents SDK (`strands-agents`)** with automatic provider routing: Amazon Bedrock (`BedrockModel`), OpenAI, Ollama, or built-in `LocalCulinarVisionModel` subclassing `strands.models.model.Model`.
   - **Amazon S3 (`boto3`)**: Stores uploaded/sample cooking videos, extracted before/peak/annotated CV ROI keyframes, and Transcribe JSON outputs.
   - **Amazon Transcribe (`boto3`)**: Word-level timestamped Hinglish transcript artifacts.
   - **Amazon DynamoDB (`boto3`)**: Stores decoded structured recipes and Strands agent execution telemetry.
   - **AWS SAM (`infra/template.yaml`) + AWS Lambda (`backend/app/lambda_handlers.py`) + AWS Amplify (`amplify.yml`)**: Production Infrastructure-as-Code ready for 1-command AWS deployment.

---

## Architecture

```text
Cooking Video (.mp4/.webm)
   │
   ▼
Amazon S3 (videos/, keyframes/, transcripts/)
   │
   ├──► Amazon Transcribe (word timestamps + Hinglish Andaaz cues)
   └──► OpenCV + FFmpeg CV Engine (motion flux, pour span, HSV caramelization, specular gloss)
           │
           ▼
   AWS Strands Agents SDK (3-Agent Pipeline)
     ├─ CueAlignmentAgent     ──► exact grams/ml/tsp + gesture offset proof
     ├─ VisualDonenessAgent   ──► Target Look Checkpoints + Check-My-Pan verifier
     └─ FirstTimerCoachAgent  ──► Beginner steps, live timers & voice Q&A
           │
           ▼
   Amazon DynamoDB (AndaazSeRecipes) ◄──► React + TypeScript Studio (Amplify)
```

---

## Local Quickstart (Windows / macOS / Linux)

No AWS account or paid API keys are required to run the complete stack locally (`AWS_MODE=moto` starts an embedded Moto AWS server so genuine `boto3` S3, DynamoDB, and Transcribe SDK calls execute end-to-end).

### Prerequisites
- Python `3.11+` (`3.13` tested)
- Node.js `18+` & `npm`

### 1. Start the Backend API (Port `8000`)

```bash
cd backend
python -m venv ../.venv
# Windows PowerShell:
../.venv/Scripts/Activate.ps1
# macOS/Linux:
# source ../.venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

On first startup, the backend automatically initializes S3 (`andaaz-se-media`), DynamoDB (`AndaazSeRecipes`), synthesizes the **Dadi's Winter Gajar ka Halwa** sample video with Hinglish narration, runs OpenCV + AWS Strands Agents, and saves the decoded recipe to DynamoDB.

### 2. Start the Frontend Studio (Port `5173`)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

### 3. Run the Automated Test Suite

```bash
cd backend
../.venv/Scripts/python.exe -m pytest -v
```

---

## Deploying to Live AWS Cloud (Optional)

1. Deploy backend Lambdas, S3 bucket, DynamoDB table, and HTTP API via AWS SAM:
   ```bash
   sam build -t infra/template.yaml
   sam deploy --guided
   ```
2. Set `AWS_MODE=aws` and `STRANDS_MODEL_PROVIDER=bedrock` in Lambda environment variables (already configured in `infra/template.yaml`).
3. Deploy `frontend/` to **AWS Amplify Hosting** using `amplify.yml`, setting `VITE_API_BASE_URL` to the `ApiEndpoint` output from SAM.

---

## Project Structure

- `backend/app/aws_layer.py` — `boto3` adapter for S3, DynamoDB, and Transcribe (Moto local AWS server / LocalStack / AWS Cloud)
- `backend/app/cv_engine.py` — OpenCV motion flux, pour duration, HSV shift, specular ghee-sheen gloss detector, annotated ROI keyframes, and Check-My-Pan comparison
- `backend/app/andaaz_parser.py` — Hinglish & English vague *Andaaz* phrase detector and word-timestamp aligner
- `backend/app/strands_agents.py` — AWS Strands Agents (`CueAlignmentAgent`, `VisualDonenessAgent`, `FirstTimerCoachAgent`) + custom `LocalCulinarVisionModel`
- `backend/app/sample_generator.py` — H.264 + Edge-TTS Hinglish demo video generator (*Dadi's Gajar ka Halwa*, *Chacha's Dal Tadka*)
- `backend/app/lambda_handlers.py` — AWS Lambda handlers referenced by `infra/template.yaml`
- `frontend/src/` — React + TypeScript + Tailwind interactive studio
- `infra/template.yaml` & `amplify.yml` — AWS SAM & Amplify deployment manifests
