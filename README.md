# FactoryMind

An interactive factory operator workspace: explore a three-station production line in 3D, investigate a simulated motor overload, and follow its recovery from captured telemetry to an engineer-approved restart.

**React 19 · TypeScript · Vite · Three.js · React Three Fiber · Node.js 24**

[**Try the live demo →**](https://factorymind-mu.vercel.app/)

![FactoryMind dashboard showing a three-station production line, telemetry and simulation controls](public/factorymind-preview.webp)

> This is a simulation. Machine readings, inspection figures, device status and control acknowledgments are synthetic. FactoryMind does not connect to or control physical machinery.

## Project credit

Built by **Aiman Rosman** for an **OpenAI hackathon**. I developed the implementation myself; my team contributed the idea and problem statement.

## What you can explore

- **Three linked stations:** motor/conveyor → quality inspection → sorting/packaging.
- **15 reusable 3D components:** inspect the same geometry used in the assembled line, with orbit, zoom, top view and optional mechanical playback.
- **Live simulated telemetry:** motor current, vibration, temperature and RPM, with production history and session activity.
- **An explicit recovery workflow:** overload → investigation → coordinated pause → clear fault → approve restart. Clearing a fault keeps the line stopped.
- **Evidence-based incident review:** capture up to 30 seconds before the trigger, the overload itself, and five seconds after the pause; record an engineer-confirmed cause for later cases.
- **Report chat and export:** ask about saved incidents and readings, download incident PDFs, or export the session as JSON.

## Hosted demo and full local mode

The Vercel deployment uses an explicit browser demo mode. The full local version adds optional server integrations.

| Capability | Vercel / browser demo | Full local mode |
| --- | --- | --- |
| 3D line, component inspector, telemetry and recovery | Simulated, interactive | Simulated, interactive |
| Incident report generation | Deterministic simulation report | OpenAI Responses when configured; otherwise deterministic |
| Saved reports and confirmed causes | Latest 20 reports in this browser | Local SQLite database |
| Incident chat | Deterministic replies from saved reports | Optional OpenAI replies with local fallback |
| PDF download / session JSON | Browser-generated / available | Server-generated / available |
| WhatsApp group alerts and replies | Disabled | Optional paired test sender and local bot |
| Voice calls | Disabled | Optional configured test recipient |
| Physical machines, PLC or MQTT integration | Not implemented | Not implemented |

Browser reports belong to one browser and origin; visitors do not share a database. Clearing site data removes them. When storage is unavailable, reports remain in memory for that page session. **Reset simulation session** resets playback and activity, while keeping saved reports. Historical percentages describe earlier confirmed demo cases, not diagnostic confidence.

## Run locally

Use **Node.js 24 LTS** and npm. Node 24 is required by the local API's built-in SQLite module. No API keys are needed for the default demo.

~~~bash
git clone https://github.com/AimanRosman/FactoryMind.git
cd FactoryMind
npm ci
npm run dev
~~~

Open the local URL printed by Vite (port 3000 by default). WebGL 2 is optional. The viewer also runs in software. If that port is occupied:

~~~bash
npm run dev -- --host 127.0.0.1 --port 4318 --strictPort
~~~

To try the same credential-free mode used on Vercel:

~~~bash
npm run dev:demo -- --port 4319
~~~

For the production build and local preview:

~~~bash
# Full local mode, including the local incident API
npm run build
npm run preview -- --host 127.0.0.1 --port 4318

# Hosted browser mode
npm run build:demo
npm run preview -- --mode hosted --host 127.0.0.1 --port 4319
~~~

Both builds write to `dist/`. Preview whichever build you created last. Stop a server before reusing its port.

## Try the incident workflow

1. Open **Overview**, inspect the motor and choose **Simulate overload**.
2. Keep the tab visible. The scripted response investigates, begins coordinating a pause at about three seconds, and pauses the line at about five seconds.
3. Open **Incident reports** after the additional five-second post-stop capture. Review the observations and before/during/after telemetry.
4. Enter an **Engineer-confirmed cause**, such as a simulated carton jam, and save it.
5. **Clear fault**, then **Approve restart**. These are separate actions.
6. Simulate another overload to see the earlier confirmed cause in its history. Open **FactoryMind chat**, ask what happened, and request the latest report as a PDF.

The simulation pauses when its tab is hidden. Playback speed changes production and scene movement; the scripted incident response keeps its normal pace.

## How it works

~~~mermaid
flowchart LR
  Controls[Operator controls] --> Simulation[Deterministic simulation reducer]
  Simulation --> Scene[3D line and telemetry dashboard]
  Simulation --> Capture[Before / during / after capture]
  Capture --> Mode{Run mode}
  Mode --> Browser[Browser reports and local storage]
  Mode --> API[Local Vite incident API]
  API --> SQLite[(Local SQLite)]
  API --> AI[Optional OpenAI Responses]
  API --> Dispatch[Optional local test messaging / voice]
  Browser --> Review[Engineer diagnosis and report chat]
  SQLite --> Review
  Review --> PDF[Incident PDF / session export]
~~~

| Area | Files |
| --- | --- |
| Workspace navigation, panels and controls | `src/App.tsx`, `src/styles.css` |
| Simulation reducer, telemetry and shared clock | `src/useSimulation.ts` |
| Shared component geometry and assembled scene | `src/FactoryModels.tsx`, `src/FactoryScene.tsx`, `src/ComponentLibrary.tsx` |
| Capture/report types and data access | `src/incidents.ts`, `src/useIncidentReports.ts` |
| Hosted report storage, chat and PDF adapter | `src/hostedIncidents.ts` |
| Shared deterministic report text | `src/demoReport.ts` |
| Local API, persistence and optional AI reporting | `server/incidentReports.ts` |
| Incident chat, reports and PDF formatting | `src/IncidentChat.tsx`, `src/IncidentReports.tsx`, `server/incidentPdf.mjs` |
| Optional WhatsApp and voice workflows | `server/incidentDispatch.ts`, `scripts/whatsapp-group.mjs`, `scripts/whatsapp-caller.mjs` |

Navigation is React state within a single-page workspace. The browser reducer supplies all machine values; neither an LLM nor a physical controller drives the production line.

## Optional local integrations

Copy `.env.example` to `.env.local` only when using local integrations. Keep credentials out of source control and never prefix a secret with `VITE_`.

| Setting | Purpose |
| --- | --- |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional local report generation and conversational answers |
| `FACTORYMIND_DB_PATH` | Optional database path; defaults to `.factorymind/incidents.sqlite` |
| `FACTORYMIND_ON_CALL_NAME`, `FACTORYMIND_WHATSAPP_GROUP_JID` | Local mock shift and test alert group |
| `FACTORYMIND_VOICE_PROVIDER`, `OPENAI_LIVE_MODEL` | Optional local voice provider and live model |
| `FACTORYMIND_WHATSAPP_TEST_PHONE` | Consenting WhatsApp test-call recipient |
| `FACTORYMIND_TEST_PHONE`, `FACTORYMIND_SIP_*` | Optional SIP test-call destination and trunk credentials |

The Vercel demo needs **no environment variables, API keys, database or linked WhatsApp account**. Its dispatch is explicitly skipped. The local WhatsApp bot requires a persistent process and its own paired test account; it is not deployed to Vercel.

See [the full local setup and integration guide](docs/LOCAL_INTEGRATIONS.md) for pairing, group discovery, engineer-history seeding, voice setup, and Windows runtime selection. These steps can contact configured recipients; they are optional and separate from running the dashboard.

## Deploy to Vercel

Import this repository into your Vercel team. The committed `vercel.json` configures:

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Node.js | 24.x (from `package.json`) |
| Build command | `npm run build:demo` |
| Output directory | `dist` |
| Environment variables | None |

The hosted build compiles the browser adapter explicitly; it does not depend on Vite's local API middleware. Do not deploy the local SQLite database or WhatsApp authentication files. Adding a shared production backend would require authentication, durable storage, request controls and a separately hosted messaging worker.

## Verification

~~~bash
npm test
npm run build
npm run build:demo
~~~

With a server running, `npm run test:browser` exercises the simulator and scene. Set `PREVIEW_URL` for a non-default URL and `CHROMIUM_PATH` to your installed Chromium executable; the script uses system Chromium when available, otherwise Playwright’s installed Chromium (`npx playwright install chromium`). Browser screenshots go to ignored `test-results/`.

With a server running, `npm run test:graphics` checks graphics recovery, interactive software 3D with WebGL disabled, and the component inspector. It uses the same `PREVIEW_URL` and `CHROMIUM_PATH` options.

## Scope and limits

- This is an operator-workflow prototype, not a safety system, calibrated digital twin, CAD tool, or production controller.
- Counters, inspection yield, throughput and acknowledgments are simulated and do not establish measured performance.
- Cause suggestions are hypotheses until an engineer records a diagnosis. AI reporting does not approve restart.
- FactoryMind uses WebGL 2 when available. If the browser refuses a graphics context, the same Three.js models render on the CPU with simplified lighting and no cast shadows. You can still orbit, zoom, select stations and inspect all 15 components. Software rendering limits pixel count and frame rate to reduce CPU load.
- If WebGL loses its context during a session, the viewer waits up to six seconds for it to return. Choose **Use software 3D** to switch immediately. The simulation keeps its state.
- Real telemetry/MQTT, validated hardware commands, acknowledgments, offline handling and a shared multi-user backend are future work.

For product and visual context, see [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md). The 15 active components are procedural meshes. Original Gaussian-splat conversions remain archived in `public/models/`; the current interface does not load them. See [the archive and conversion notes](docs/LOCAL_INTEGRATIONS.md#original-asset-archive) for source-asset tooling.
