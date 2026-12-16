# FactoryMind local setup and integrations

An interactive web preview of a three-station factory: **motor and conveyor → quality inspection → sorting and packaging**. Explore 15 redesigned industrial components, inspect simulated telemetry, and run the overload-and-recovery demonstration.

This repository runs a simulated production line and a local incident reporting API. The machine readings, line-control events, and device acknowledgments are simulated. The reporting API can use OpenAI Responses or generate a local demo report.

## Run locally

Use Node.js 24 LTS and npm. The local demo runs without credentials.

```bash
npm ci
npm run dev
```

Open **http://localhost:3000** in a browser. Vite binds to `0.0.0.0`; its configured development port is 3000.

To generate reports through OpenAI, copy `.env.example` to `.env.local`, set `OPENAI_API_KEY`, and start the server. The key stays on the local server. Report badges show **OpenAI report** or **Local simulation report**.

```bash
npm run build
npm run preview -- --port 3000
```

The production build is written to `dist/`. Stop the development server before using the same port for the production preview.

### Select Node.js 24 in Windows PowerShell

If `node --version` shows Node.js 20, run these commands from the FactoryMind folder in each PowerShell window you use for the demo. They select a Node.js 24 executable already listed on your PATH.

```powershell
where.exe node
$factoryNode = where.exe node | Where-Object { (& $_ --version) -match '^v24\.' } | Select-Object -First 1
if (-not $factoryNode) { throw 'Install Node.js 24 and reopen PowerShell.' }
& $factoryNode --version
```

Start the development server with the selected executable.

```powershell
& $factoryNode .\node_modules\vite\bin\vite.js --configLoader runner --host 127.0.0.1
```

To preview an existing production build in `dist/`, start Vite with `preview` instead.

```powershell
& $factoryNode .\node_modules\vite\bin\vite.js preview --configLoader runner --host 127.0.0.1 --port 3000
```

Use the local URL printed by Vite. In a second terminal, repeat the Node.js selection and start the WhatsApp listener with that executable.

```powershell
& $factoryNode .\scripts\whatsapp-group.mjs --listen
```

## Explore the preview

| Page | Available actions |
| --- | --- |
| Overview | See production status, units, yield, the assembled factory, current/vibration history, and recent activity. |
| Digital twin | Inspect the assembled line with the same controls and telemetry. |
| Machines | Select one of the three virtual stations and inspect it in the scene. |
| Incident reports | Review saved overload reports and telemetry, confirm a cause, and export reports with session activity. |
| FactoryMind chat | Ask about saved simulated overloads, follow up on readings and diagnoses, and download an incident PDF. |

The production line and component library use the same procedural 3D models, following the selected clean industrial reference. Ivory housings, steel frames, charcoal belts, muted blue machinery, and tan cartons share a consistent material palette. Open **15 components** from the line panel to inspect any part. Drag to orbit, scroll to zoom, click a station or use the station buttons, switch between perspective and top view, reset the camera, toggle labels, or expand the scene. Escape closes an expanded view or dialog.

Preferences sets production playback to 0.5×, 1×, 1.5×, or 2×, toggles station labels, and resets the demo. On narrower screens, Preferences is available from the settings icon in the top bar. Below 760px, selected-station telemetry moves beneath the scene; station selection remains available. Expanded 3D mode hides that mobile detail panel to give the scene more room.

### Use FactoryMind chat in the dashboard

Open **FactoryMind chat** in the sidebar or choose **Ask FactoryMind** from Overview or Incident reports. Ask “What happened in the latest overload?” Then follow up about the readings or the engineer-confirmed cause. Your conversation stays available while you move between pages in the same browser tab.

Ask “Send me the latest incident report as a PDF” and use **Download report PDF** in the reply. FactoryMind answers from saved simulation reports. No WhatsApp setup is required for dashboard chat.

### Demonstrate a fault and recovery

1. Choose **Simulate overload** while the line is running.
2. Watch motor readings rise and the scripted investigation appear in the activity log.
3. The simulation begins coordinating a pause after about three seconds and stops the line after about five seconds.
4. Choose **Clear fault** or **Clear simulated fault**. The line stays stopped.
5. Choose **Approve restart** to resume production.

Open **Incident reports** to see the report once five seconds of post-stop telemetry have been captured. The simulator includes up to 30 seconds of available pre-trigger samples, the overload from trigger to stop, and readings after the stop. Keep the tab visible while capturing.

Enter a short diagnosis in **Engineer-confirmed cause** and save it. Clear the fault, approve restart, and simulate another overload to see the prior diagnosis in **Engineer-confirmed history**. The percentage is the share of earlier confirmed cases for this machine and alarm. For example, a single matching case displays 100% (1/1). Reports and confirmed causes persist in `.factorymind/incidents.sqlite` across reloads and server restarts. Use the localhost development or preview server for reporting.

For the hackathon demo, run `npm run seed:engineer-history` with Node.js 24. It adds ten mock engineer confirmations for M-01 motor overload. With only the mock history, the next report shows carton jam at 60% (6/10), belt misalignment at 30% (3/10), and worn motor bearing at 10% (1/10). The report labels the mock history and includes any separately saved engineer confirmations in the same case counts. Re-running the command keeps the same ten mock cases.

You can also pause and resume a healthy line with the page-header control. Production counters and conveyor motion stop while paused. A shared animation-frame clock advances the simulation and assembly motion. Navigation preserves line progress, while Reset restarts it. Both clocks pause when the browser tab is hidden. Playback speed changes production and scene movement while the scripted fault-response timeline keeps its normal pace.

### Set up WhatsApp group alerts and replies

FactoryMind uses one all-day mock shift. When a new simulated overload report is saved, it attempts one WhatsApp group message with the report PDF attached and the alert summary as its caption. If voice is configured, it also attempts one call. **Incident reports → On-call dispatch** shows the result of each attempt. Reopening or resubmitting the same incident does not send another alert or call.

The demo uses Baileys, an unofficial WhatsApp linked-device SDK. Use a dedicated test sender and a test group whose participants agree to receive the simulation alerts. From the FactoryMind directory, install the optional dependencies and pair the sender if you have yet to link it.

```powershell
npm install --prefix .factorymind/whatsapp-sdk --no-save --no-audit --no-fund "git+https://github.com/SheIITear/baileys-caller.git#36c6e0a03d7d80723b4f203a45d4cb9e1a4b86f6" "@whiskeysockets/baileys@7.0.0-rc14" "ws@8.18.3"
npm run whatsapp:pair
```

1. On the sender's phone, open **WhatsApp → Linked devices → Link a device** and scan the terminal QR. If the sender is already linked, use the saved session. Keep the QR and the Git-ignored `.factorymind/whatsapp-auth` directory private.
2. Add the sender account to your WhatsApp test group. With the bot stopped and no test call in progress, run `npm run whatsapp:groups` and find the group by name. Group discovery can run on Node.js 20.
3. In `.env.local`, set `FACTORYMIND_WHATSAPP_GROUP_JID` to that group's ID ending in `@g.us`. Set `FACTORYMIND_ON_CALL_NAME` to the display name for the mock shift.
4. Run `npm run whatsapp:bot` in one terminal and `npm run dev` in another using Node.js 24. If PowerShell defaults to Node.js 20, use the [Node.js 24 commands above](#select-nodejs-24-in-windows-powershell). Restart both after changing the group ID.
5. Choose **Simulate overload**, wait for the report, and check the test group for the PDF and its alert caption.

### Chat with FactoryMind in WhatsApp

From another account in the configured group, use WhatsApp's **@** mention picker to select the linked bot account. Include the mention on each message, including follow-ups. Try “Hi”, “What happened to the motor?” or “How hot was it before the stop?”

The bot keeps short conversation context for each participant. It answers using recent saved reports from the simulator, including readings before, during, and after the fault and engineer-confirmed causes. It uses the latest report unless you ask about another recent case. Save confirmed causes in the FactoryMind app.

To retrieve a report later, tag the bot and ask “Send me the PDF for the latest incident” or include the recent case reference, such as “Send me the PDF for #a1b2c3d4”. The bot attaches the report in the group in response to the request.

Edit [souls.md](souls.md) to change the bot's conversational style. An `OPENAI_API_KEY` enables conversational answers using simulated report context. Basic report answers and PDF attachments work locally when the key or OpenAI service is unavailable.

### Optional GPT-Live call

To ring a consenting test recipient on a different WhatsApp account, set `FACTORYMIND_VOICE_PROVIDER=whatsapp` and enter their international E.164 number in `FACTORYMIND_WHATSAPP_TEST_PHONE`. With the bot running, trigger a fresh overload and answer the call to hear the recorded overload notice. GPT-Live handles spoken follow-up questions using the incident readings. The existing OpenAI key authenticates the live voice session. The WhatsApp test call has a one-minute limit after the recipient answers. An empty test number skips the call.

For a SIP call, use `FACTORYMIND_VOICE_PROVIDER=sip` and set `FACTORYMIND_TEST_PHONE` instead. Set `FACTORYMIND_SIP_PROVIDER_URL` to your outbound trunk's `sips:` endpoint, `FACTORYMIND_SIP_USERNAME` and `FACTORYMIND_SIP_PASSWORD` to the digest credentials, and `FACTORYMIND_SIP_CALLER_NUMBER` to an authorized E.164 caller ID. [GPT-Live outbound SIP setup](https://developers.openai.com/api/docs/guides/voice-sip#place-an-outbound-call)

## Redesigned 3D components

`src/FactoryModels.tsx` defines the shared catalog and model geometry. The assembled line and individual inspector both render these components; they do not load Gaussian splats. The 15 component roles are:

| Source identity | Redesigned component |
| --- | --- |
| `object_0` | Conveyor belt |
| `object_1` | Guided conveyor |
| `object_2` | Motor and gearbox |
| `object_3` | Status tower light |
| `object_4` | Sorting gate |
| `object_5` | Inspection camera |
| `object_6` | Controller enclosure |
| `object_7` | Emergency stop |
| `object_8` | Conveyor roller |
| `object_9` | Support frame |
| `object_10` | Safety barrier |
| `object_11` | Good product box |
| `object_12` | Defective product box |
| `object_13` | Accepted-product bin |
| `object_14` | Rejected-product bin |

The library starts with a stationary model and camera. **Play motion** previews supported mechanisms independently of production playback; **Auto rotate** controls the inspection camera. **View assembled line** returns to the full factory.

These are authored visualization models with illustrative dimensions and mechanics, not calibrated replicas or CAD replacements. Product paths and station animations explain the demonstration; they do not simulate collisions or establish physical machine behavior.

### Original asset archive

The supplied files are Gaussian splat PLYs. Their converted `.splat` files and `models.json` remain in `public/models/` unchanged: **912,064 splats / 29,186,048 bytes** in the full assets, plus **90,000 splats / 2,880,000 bytes** in reduced previews. The original PLY uploads remain outside the repository in `/workspace/attachments`.

`src/ImportedScene.tsx` retains the previous renderer for reference, but the current interface does not mount it. The converter and integrity tests remain available:

```bash
python3 scripts/convert-splats.py /workspace/attachments
# Or: python3 scripts/convert-splats.py /path/to/your/source-models
```

The converter reads source files without modifying them. Python's standard library is sufficient; `--output` changes the destination. The manifest retains source filenames, SHA-256 hashes, counts, bounds, and orientation metadata. The redesigned mesh components are authored separately rather than generated by this converter.

## Verification

```bash
npm test
npm run build
```

The tests cover the simulator, the telemetry capture windows, report generation with a mocked OpenAI response, and reuse of confirmed causes after reopening SQLite.

With the application running on port 3000 and Chromium installed:

```bash
npm run test:browser
```

The Playwright smoke script uses system Chromium when available, otherwise Playwright’s installed Chromium (`npx playwright install chromium`). Set `CHROMIUM_PATH` to another Chromium executable or `PREVIEW_URL` to another running preview URL. It launches Chromium headlessly with software-rendering flags for this environment. Its 17 browser checks exercise the scene, all 15 component inspectors, pause/recovery, station selection, camera tools, preferences, report export, desktop/mobile layout, resource cleanup, and uncaught browser errors. Screenshots are written to the ignored `test-results/` directory.

## Implementation map

| File | Responsibility |
| --- | --- |
| `src/App.tsx` | Navigation, dashboard, scene controls, dialogs, charts, and report export. |
| `src/ComponentLibrary.tsx` | Shared catalog browser, component selection, and inspection controls. |
| `src/useSimulation.ts` | Deterministic reducer, synthetic telemetry, event history, and shared simulation/motion clock. |
| `server/incidentReports.ts` | Local incident API, SQLite feedback, and OpenAI Responses integration. |
| `src/FactoryModels.tsx` | Catalog, materials, and reusable geometry for all 15 redesigned components. |
| `src/FactoryScene.tsx` | Assembled production line, component inspector, camera, and animations. |
| `src/ImportedScene.tsx` | Archived Gaussian renderer, unused by the current interface. |
| `src/styles.css` | Responsive dark interface and locally bundled font imports. |
| `scripts/convert-splats.py` | Gaussian PLY conversion and manifest generation. |
| `PRODUCT.md` | Product purpose, implemented scope, and future integration boundaries. |
| `DESIGN.md` | Observed design tokens and component guidance. |
| `.impeccable/design.json` | Design-system extensions and component previews. |

The app uses React 19, TypeScript, Vite, Three.js, React Three Fiber, Drei, and Lucide. DM Sans Variable and Manrope Variable are installed locally through Fontsource. Styles use plain CSS.

## Known limits

- All readings, connectivity indicators, inspection accuracy, and line-control events come from the simulation. Enabling OpenAI generates incident text from that telemetry.
- The session starts with sample shift totals. Reload or Reset clears the current simulation and unfinished captures. The activity log retains the latest 80 events and the chart retains up to 61 one-second samples. Completed reports persist on the local server.
- The fault workflow demonstrates a control sequence and cannot establish physical safety. Any future hardware integration must use validated commands and real device acknowledgments before claiming that equipment stopped or restarted.
- The 3D view builds its models locally without splat downloads. When WebGL 2 is unavailable, a CPU renderer draws those same models to a canvas. Camera controls, station selection, component inspection and simulation continue to work. Software rendering uses simpler lighting and limits the frame rate.
- Production totals are synthetic counter logic, not counts derived from product arrival in a bin. The shared clock keeps elapsed time aligned; it does not turn the demo into a product-tracking or throughput-validation system.
- CSS transitions respect reduced-motion preferences. Inspector motion and automatic camera rotation start off and require explicit activation; requested rotation remains available even with reduced motion enabled. Production movement remains under the line pause and speed controls. This is not a comprehensive reduced-motion implementation or an accessibility certification.
