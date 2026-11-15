# FactoryMind

An interactive web preview of a three-station factory: **motor and conveyor → quality inspection → sorting and packaging**. Explore the uploaded Gaussian splat models, inspect simulated telemetry, and run the overload-and-recovery demonstration.

This repository implements a browser simulation. It does not connect to ESP32 devices, MQTT, a backend, or OpenAI. Agent activity and device acknowledgments are scripted demonstration events.

## Run locally

Use Node.js 24 LTS and npm. No credentials or environment file are needed.

```bash
npm ci
npm run dev
```

Open **http://localhost:3000** in a browser with WebGL and hardware acceleration enabled. Vite binds to `0.0.0.0`; its configured development port is 3000.

```bash
npm run build
npm run preview -- --port 3000
```

The production build is written to `dist/`. Stop the development server before using the same port for the production preview.

## Explore the preview

| Page | Available actions |
| --- | --- |
| Overview | See production status, units, yield, the assembled factory, current/vibration history, and recent activity. |
| Digital twin | Inspect the assembled line with the same controls and telemetry. |
| Machines | Select one of the three virtual stations and inspect it in the scene. |
| 3D assets | Browse all 15 uploaded components individually, orbit, zoom, toggle automatic rotation, or return to the assembled line. |
| Incident reports | Review this session's activity and download `factorymind-simulation-report.json`. |

The production-line view switches between **Uploaded models** and a procedural **Schematic**. Drag to orbit, scroll to zoom, click a station or use the station buttons, switch between perspective and top view, reset the camera, toggle labels, or expand the scene. Escape closes an expanded view or dialog.

Preferences sets production playback to 0.5×, 1×, 1.5×, or 2×, toggles station labels, and resets the demo. On narrower screens, Preferences is available from the settings icon in the top bar. Below 760px, selected-station telemetry moves beneath the scene; station selection remains available. Expanded 3D mode hides that mobile detail panel to give the scene more room.

### Demonstrate a fault and recovery

1. Choose **Simulate overload** while the line is running.
2. Watch motor readings rise and the scripted investigation appear in the activity log.
3. The simulation begins coordinating a pause after about three seconds and stops the line after about five seconds.
4. Choose **Clear fault** or **Clear simulated fault**. The line stays stopped.
5. Choose **Approve restart** to resume production.

You can also pause and resume a healthy line with the page-header control. Production counters stop while paused. Playback speed changes production and scene movement; it does not accelerate the scripted fault-response timeline.

## Uploaded 3D assets

The 15 source files are Gaussian splat PLYs, not triangle meshes. The included conversion script produces the standard 32-byte `.splat` records used by Drei's renderer. It retains positions and scales as float32, converts spherical-harmonic DC values to RGB, converts opacity with a sigmoid, and normalizes/quantizes rotations. Color, opacity, and quaternion values use 8-bit storage in the output format.

The full converted assets live in `public/models/`: **912,064 splats**, **29,186,048 bytes** of binary model data, plus `models.json`. The individual asset inspector loads these full versions on demand. The manifest records source filenames, SHA-256 hashes, counts, bounds, and the source-to-renderer orientation. The original PLY uploads remain outside this repository in `/workspace/attachments`; the converter reads them without modifying them.

The assembled view uses separate `*.preview.splat` files capped at **6,000 splats per component**, totaling **90,000 splats / 2,880,000 bytes** across the 15 assets. The converter samples the full records and enlarges their splat scales to maintain visual coverage at this lower density. This is a display approximation for the assembled view; the full `.splat` files retain the original converted scales.

To regenerate from the original attachments or another directory containing the supplied `object_*.ply` files:

```bash
python3 scripts/convert-splats.py /workspace/attachments
# Or: python3 scripts/convert-splats.py /path/to/your/source-models
```

Python's standard library is sufficient. An optional `--output` argument changes the output directory. The converter accepts binary little-endian PLYs with the required Gaussian properties and rejects duplicate filenames or malformed records.

Each supplied asset uses its own component-local coordinates. The assembled line uses authored placements and scale adjustments. These static reconstructions do not provide physical dimensions, mechanical joints, collision geometry, or measured machine behavior. Scene motion is an illustrative animation driven by simulation state.

## Verification

```bash
npm test
npm run build
```

The eight tests include seven reducer checks covering overload sequencing, mandatory fault clearance and restart approval, manual pause/resume, pause during investigation, reset, bounded playback speed, and telemetry history, plus a model-integrity check for all 15 components and their preview assets.

With the application running on port 3000 and Chromium installed:

```bash
npm run test:browser
```

The Playwright smoke script defaults to `/usr/bin/chromium`. Set `CHROMIUM_PATH` to another Chromium executable or `PREVIEW_URL` to another running preview URL. It launches Chromium headlessly with software-rendering flags for this environment. The checks exercise the scene, pause/recovery, station selection, camera tools, preferences, report export, desktop/mobile layout, and uncaught browser errors. Screenshots are written to the ignored `test-results/` directory.

## Implementation map

| File | Responsibility |
| --- | --- |
| `src/App.tsx` | Navigation, dashboard, scene controls, asset library, dialogs, charts, and report export. |
| `src/useSimulation.ts` | Pure deterministic reducer, synthetic telemetry, event history, and React timer. |
| `src/ImportedScene.tsx` | Rendering and placement of the converted uploaded assets. |
| `src/FactoryScene.tsx` | Procedural factory schematic and animations. |
| `src/styles.css` | Responsive dark interface and locally bundled font imports. |
| `scripts/convert-splats.py` | Gaussian PLY conversion and manifest generation. |
| `PRODUCT.md` | Product purpose, implemented scope, and future integration boundaries. |
| `DESIGN.md` | Observed design tokens and component guidance. |
| `.impeccable/design.json` | Design-system extensions and component previews. |

The app uses React 19, TypeScript, Vite, Three.js, React Three Fiber, Drei, and Lucide. DM Sans Variable and Manrope Variable are installed locally through Fontsource. Styles use plain CSS.

## Known limits

- All readings, connectivity indicators, inspection accuracy, and agent events are demo values. There is no real inference, AI tool execution, command validation service, device acknowledgment, or emergency-stop integration.
- The session starts with sample shift totals. State lives in memory in the current tab; reload or Reset discards it. Export a report to retain a copy. The activity log retains the latest 80 events; the chart retains up to 61 one-second samples.
- The fault workflow demonstrates a control sequence and cannot establish physical safety. Any future hardware integration must use validated commands and real device acknowledgments before claiming that equipment stopped or restarted.
- Gaussian splat rendering needs WebGL. The assembled preview uses about 2.88 MB of binary model data; opening individual components loads their full versions on demand. Rendering quality and performance depend on the browser and GPU. A rendering failure shows a fallback while the browser simulation remains available.
- CSS transitions respect reduced-motion preferences; Three.js playback remains under the explicit pause and speed controls. This preview has not been certified for accessibility or industrial operation.
