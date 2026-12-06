<div align="center">
  <img src="docs/assets/hero_banner.svg" alt="CLAIRE Connect — Build with Google Gemini Animated Architecture Hero" width="100%" />

  <br/><br/>

  ![Track](https://img.shields.io/badge/Build%20with%20Google%20Gemini-PS%2004%20Voice%20AI-1F8C73?style=for-the-badge&logo=google-gemini&logoColor=white)
  ![Live API](https://img.shields.io/badge/Gemini%203.8%20Live-Auto--VAD%20%26%20Barge--In-13203B?style=for-the-badge)
  ![Enterprise](https://img.shields.io/badge/ADK%20Multi--Agent-ParallelAgent%20%2B%20Critic-B9502F?style=for-the-badge)
  ![Tests](https://img.shields.io/badge/Unit%20Tests-47%2F47%20Passing-136B58?style=for-the-badge)
  ![Languages](https://img.shields.io/badge/Indian%20Languages-10%20Full%20UI%20%26%20Voice-E9A23B?style=for-the-badge)

  <h3><b>Voice-first operating system & multilingual B2B trade network for India's MSME garment supply chain.</b></h3>

  <p>
    <a href="../final.pdf"><b>Pitch Deck (final.pdf)</b></a> ·
    <a href="https://drive.google.com/drive/folders/183mTnq8YZtPkpcemyR4wzRzm0K60wf9b?usp=drive_link"><b>Demo Video (Google Drive)</b></a> ·
    <a href="#system-architecture"><b>System Architecture</b></a> ·
    <a href="#repository-guide"><b>Component Map</b></a>
  </p>
</div>

---

## Why CLAIRE?

India's garment MSMEs (producing ~90% of national cotton knitwear in clusters like Tiruppur across ~20,000 units) lose up to half of their annual margin to three preventable failures:

1. **Guessing demand** — knitting unsold styles that dump at stock-lot prices.
2. **Blind sub-contracting** — each lot crosses five outside units (knitting, dyeing, printing, stitching, packing) via notebook tallies and WhatsApp audio notes.
3. **Language barriers** — Tamil manufacturers struggle to negotiate directly with Hindi, Bengali, Gujarati, or Marathi wholesalers across India.

**CLAIRE** solves all three by voice, inside one unified system powered exclusively by **Google Gemini**.

---

## Live Application Showcase

| **Trends Engine + One-Tap BOM Planner** (`/trends`) | **Gemini 3.8 Live + Enterprise Inbox** (`/live`) |
|---|---|
| <img src="docs/assets/screens/trends_bom_desktop.png" alt="Trends Engine Dashboard and BOM" width="100%" /> | <img src="docs/assets/screens/live_agent_desktop.png" alt="Gemini 3.8 Live Voice and Human Inbox" width="100%" /> |
| Multi-horizon demand velocity, India SVG choropleth (`+64%` Maharashtra), 16-week forecast curve, colour/size mix, and instant `1,000` polo -> `300 kg` yarn BOM calculation. | Auto-VAD / Push-to-Talk turn console, instant barge-in correction (`"588"` -> `"No, 600"`), Domain Memory learning, ADK ParallelAgent trace (`Critic 94%`), and Human Inbox approvals. |

| **Flow Shop-Floor Ledger** | **Connect Multilingual Chat** | **Milestone GST Orders** |
|---|---|---|
| <img src="docs/assets/screens/flow.png" alt="Flow Supply Chain Ledger" width="260" /> | <img src="docs/assets/screens/deal-tamil.png" alt="Translated Tamil Deal Room" width="260" /> | <img src="docs/assets/screens/ml-lakshmi-order.png" alt="GST Orders and Ratings" width="260" /> |

---

## Real-Time Voice & ADK Agentic Pipeline

<div align="center">
  <img src="docs/assets/pipeline_live.svg" alt="Animated Gemini 3.8 Live and ADK Multi-Agent Dataflow" width="100%" />
</div>

### How Every Voice Turn Stays Fast, Safe & Mathematically Exact

```mermaid
flowchart LR
    V["Owner Speech (Tamil / Tanglish / Hindi / EN)"] -->|"Auto-VAD / Barge-In /ws"| LIVE["Gemini 3.8 Live API\nserver/src/geminiLive.ts"]
    LIVE -->|"Sanitize Prompt & SQL"| MA["Model Armor\nserver/src/agents/gateway.ts"]
    MA -->|"Role RBAC & Agent ID"| GW["Agent Gateway\n(Blocks staff from margins/rates)"]
    GW -->|"ParallelAgent Fan-Out"| ORC["ADK Orchestrator\nserver/src/agents/orchestrator.ts"]
    ORC --> T["Trends Agent\n(Gemini 4 Carbon + Search)"]
    ORC --> F["Flow Agent\n(Tested TS BOM & Conservation)"]
    ORC --> C["Connect Agent\n(3.5 Live Translate + Embedding 2)"]
    T & F & C --> CR["Critic Agent & Confidence Gate\nserver/src/agents/critic.ts"]
    CR -->|">= 75% Match"| RB["3.8 Flash TTS Read-Back & Confirm"]
    CR -->|"Mismatch / < 45%"| INB["Gemini Enterprise Human Inbox\nserver/src/agents/inbox.ts"]
    RB -->|"Spoken Correction ('No, 600')"| MEM["Domain Memory & Knowledge Graph\nserver/src/agents/memoryBank.ts"]
```

---

## 6-Step Trends Engine -> Manufacturing BOM

<div align="center">
  <img src="docs/assets/trends_pipeline.svg" alt="Animated 6-Step Trends Pipeline" width="100%" />
</div>

| Stage | Implementation | Mathematical / Gemini Mechanism |
|---|---|---|
| **1. Collect & Ground** | [`server/src/trends/trendsEngine.ts`](server/src/trends/trendsEngine.ts) | Search-grounded market demand + multi-source intent signals (`Google Trends`, `Marketplaces`, `Reddit`, `Fashion News`). |
| **2. Expand Queries** | [`expandSearchTerms`](server/src/trends/trendsEngine.ts) | Up to 3 bounded semantic synonym loops without circular expansion. |
| **3. Measure Velocity** | [`trendsMath.ts`](server/src/trends/trendsMath.ts) | Ordinary least squares `y = mx + b` slopes over `2d`, `1m`, `3m`, `6m` windows + 4-week projection (`100%` code-verified). |
| **4. Attribute Extraction** | [`gemini.ts`](server/src/gemini.ts) | Zod-validated structured extraction of fabric (`240 GSM pique`), top colours (`Navy 45%`), size ratios, and price band. |
| **5. Semantic Clustering** | [`geminiEmbed`](server/src/gemini.ts) | Cosine similarity clustering via **`gemini-embedding-2`** + cross-source agreement score. |
| **6. Plan Lot -> BOM** | [`bom.ts`](shared/sc/bom.ts) & [`lotState.ts`](shared/sc/lotState.ts) | Deterministic Bill of Materials (`1,000` polos -> `300 kg` 30s yarn, `1,000` poly bags, `2,000` labels, `3,000` buttons) & strict lot state transitions (`planned -> material_in -> cut -> at_unit -> returned -> packed -> dispatched`). |

---

## Architecture & Presentation Diagrams

<details>
<summary><b>Click to expand high-resolution architecture plates from our deck</b></summary>

<br/>

| System Architecture Overview | Full Google Gemini Tech Stack |
|---|---|
| <img src="docs/assets/diagrams/d08_system.png" alt="CLAIRE System Architecture" width="100%" /> | <img src="docs/assets/diagrams/d09_stack.png" alt="Google Gemini Tech Stack" width="100%" /> |

| ADK Enterprise Multi-Agent Platform | Gemini 3.8 Live Shop-Floor Voice Layer |
|---|---|
| <img src="docs/assets/diagrams/d10_agents.png" alt="ADK Agents and Memory Bank" width="100%" /> | <img src="docs/assets/diagrams/d12_voice.png" alt="Gemini Live Voice Capabilities" width="100%" /> |

</details>

---

## Google Gemini Model Matrix

| Capability | Model ID | Code Module | Key Responsibilities |
|---|---|---|---|
| **Bidirectional Shop-Floor Voice** | `gemini-3.8-live` | [`geminiLive.ts`](server/src/geminiLive.ts) | Auto-VAD + Push-to-Talk, barge-in interruption, proactive alerts, session resumption, `NON_BLOCKING` async tool calls |
| **Cross-Language Voice Deals** | `gemini-3.5-live-translate-preview` | [`geminiLive.ts`](server/src/geminiLive.ts) | Bidirectional speech interpretation preserving counts, GSM specs, and rates verbatim |
| **Complex Reasoning & Search** | `gemini-4-carbon` | [`gemini.ts`](server/src/gemini.ts), [`trendsEngine.ts`](server/src/trends/trendsEngine.ts) | Tier-2 tool fallback, Google Search grounding, cross-domain synthesis |
| **Fast Tool Routing & Critic** | `gemini-4-hydrogen` | [`geminiPick.ts`](server/src/sc/claire/geminiPick.ts), [`critic.ts`](server/src/agents/critic.ts) | Native `functionDeclarations` tool selection, audio transcription, Devil's Advocate gate |
| **Regional Speech Synthesis** | `gemini-3.8-flash-tts` | [`voice.ts`](server/src/voice.ts) | Prebuilt Indian voice read-back wrapped in 24 kHz mono RIFF WAVE (`pcmToWav`) |
| **Semantic Vectors & Graph** | `gemini-embedding-2` | [`memoryBank.ts`](server/src/agents/memoryBank.ts), [`match.ts`](server/src/match.ts) | Garment Knowledge Graph linking & semantic marketplace listing ranking |
| **Studio Photo Catalogue** | `gemini-nano-banana-2.1` | [`ai.ts`](server/src/ai.ts), [`catalog.ts`](server/src/routes/catalog.ts) | One-tap lighting cleanup & background normalization for phone garment photos |

---

## Repository Guide

```text
CLAIRE-Gemini/
├── README.md                              <- Architecture overview, diagrams & setup guide
├── presentation/
│   ├── CLAIRE_Just_Us_Gemini.pdf          <- 15-slide Hackathon Deck (includes 2 Demo Showcase slides)
│   └── CLAIRE_Just_Us_Gemini.pptx         <- Editable PowerPoint deck
├── demo/
│   ├── CLAIRE_App_Demo_24s.mp4            <- 24-second punchy app showcase (Trends -> Live -> Flow -> Connect)
│   └── CLAIRE_Just_Us_Full_Film.mp4       <- Full product story film integrated with live screens
├── assets/                                <- Animated SVGs, deck architecture PNGs, prototype screenshots
└── claire-connect/                        <- Complete full-stack web, backend, mobile & ledger codebase
    ├── server/
    │   ├── src/
    │   │   ├── config.ts                  <- Gemini model config & feature flags
    │   │   ├── gemini.ts                  <- Unified @google/genai client (JSON, functions, embed, image)
    │   │   ├── geminiLive.ts              <- WebSocket /api/voice/live + LiveSessionState + barge-in
    │   │   ├── voice.ts                   <- Audio STT & Gemini 3.8 Flash TTS WAV generator
    │   │   ├── ai.ts                      <- NLU, photo catalogue extraction, translation, Nano Banana cleanup
    │   │   ├── match.ts                   <- Multi-supplier combo matcher + Embedding 2 semantic ranking
    │   │   ├── trends/                    <- trendsMath.ts, trendsData.ts, trendsEngine.ts
    │   │   ├── agents/                    <- orchestrator.ts, critic.ts, gateway.ts, memoryBank.ts, inbox.ts
    │   │   ├── sc/                        <- Double-entry ledger, P90 lead times (p90.ts), Claire tool router
    │   │   └── routes/                    <- Express routers (trends, agents, voice, catalog, auth, sc, deals, desk)
    │   └── .env.example                   <- GEMINI_API_KEY & runtime environment template
    ├── web/
    │   ├── src/
    │   │   ├── screens/TrendsScreen.tsx   <- Demand analytics, India Choropleth map, 16-wk chart & BOM planner
    │   │   ├── screens/VoiceLiveAgentScreen.tsx <- Live voice console, barge-in test, ADK trace & Human Inbox
    │   │   ├── components/IndiaMap.tsx    <- DataMeet vector India state choropleth (CC BY 4.0)
    │   │   ├── screens/goods/             <- Flow shop-floor inventory, job splits & dispute settlement
    │   │   └── locales/                   <- 10 Indian languages (100% check coverage)
    ├── shared/
    │   └── sc/
    │       ├── bom.ts                     <- Tested Garment BOM & size-ratio calculator
    │       ├── lotState.ts                <- Strict production lot state machine
    │       ├── conservation.ts            <- Mass conservation invariants (Sigma = 0)
    │       └── postings.ts                <- Double-entry movement postings
    └── mobile/                            <- Flutter cross-platform trader application
```

---

## Quick Start & Verification

### 1. Prerequisites
- **Node.js 22+** (Node 24 recommended; `.nvmrc` included)
- A **Google Gemini API Key** (`GEMINI_API_KEY` from Google AI Studio)
- MongoDB URI (for persistent deal/ledger state)

### 2. Install & Run Locally

```bash
cd claire-connect
npm install
cp server/.env.example server/.env   # Set GEMINI_API_KEY
npm run dev                          # Starts Express API (:8787 + WebSocket /api/voice/live) & Vite Web (:5173)
```

- Web App Home: `http://localhost:5173/`
- Trends Engine Dashboard: `http://localhost:5173/trends`
- Gemini 3.8 Live & Enterprise Inbox Console: `http://localhost:5173/live`

### 3. Run the Full Verification Suite

All accounting math, state machines, Gemini wrappers (via deterministic `setGeminiClientForTest`), Voice Live turn logic, Trends regression pipelines, and Enterprise safety gates are covered by `47` automated `node:test` specs:

```bash
cd claire-connect
npm run lint              # tsc --noEmit (server + web) + sc-lint design enforcement (101 files, 0 issues)
npm test                  # 47/47 unit & property-based tests passing
npm run i18n:check -- all # 100% translation verification across te, kn, ml, bn, or, mr, gu (web + server)
npm run build             # Vite production bundle
```

---

<div align="center">
  <sub>Built with <b>Google Gemini</b> by <b>Team Just Us</b> · PS 04: Open Innovation — Real-World Voice AI</sub>
</div>
