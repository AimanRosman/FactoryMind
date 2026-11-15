# FactoryMind

An interactive web preview of a three-station factory: **motor and conveyor → quality inspection → sorting and packaging**. Explore 15 redesigned industrial components, inspect simulated telemetry, and run the overload-and-recovery demonstration.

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
| 3D assets | Inspect all 15 redesigned components individually, orbit, zoom, play supported mechanical motion, toggle automatic rotation, or return to the assembled line. |
| Incident reports | Review this session's activity and download `factorymind-simulation-report.json`. |

The production line and component library use the same procedural 3D models, following the selected clean industrial reference. Ivory housings, steel frames, charcoal belts, muted blue machinery, and tan cartons share a consistent material palette. Open **15 components** from the line panel to inspect any part. Drag to orbit, scroll to zoom, click a station or use the station buttons, switch between perspective and top view, reset the camera, toggle labels, or expand the scene. Escape closes an expanded view or dialog.

Preferences sets production playback to 0.5×, 1×, 1.5×, or 2×, toggles station labels, and resets the demo. On narrower screens, Preferences is available from the settings icon in the top bar. Below 760px, selected-station telemetry moves beneath the scene; station selection remains available. Expanded 3D mode hides that mobile detail panel to give the scene more room.

### Demonstrate a fault and recovery

1. Choose **Simulate overload** while the line is running.
2. Watch motor readings rise and the scripted investigation appear in the activity log.
3. The simulation begins coordinating a pause after about three seconds and stops the line after about five seconds.
4. Choose **Clear fault** or **Clear simulated fault**. The line stays stopped.
5. Choose **Approve restart** to resume production.

You can also pause and resume a healthy line with the page-header control. Production counters and conveyor motion stop while paused. A shared animation-frame clock advances the simulation and assembly motion; navigation preserves line progress, while Reset restarts it. Both clocks pause when the browser tab is hidden. Playback speed changes production and scene movement; it does not accelerate the scripted fault-response timeline.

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

The 11 unit tests cover overload sequencing, mandatory fault clearance and restart approval, pause/resume, reset, bounded playback speed, telemetry history, shared-clock advancement across slow frames and faults, and integrity of the archived source assets.

With the application running on port 3000 and Chromium installed:

```bash
npm run test:browser
```

The Playwright smoke script defaults to `/usr/bin/chromium`. Set `CHROMIUM_PATH` to another Chromium executable or `PREVIEW_URL` to another running preview URL. It launches Chromium headlessly with software-rendering flags for this environment. Its 17 browser checks exercise the scene, all 15 component inspectors, pause/recovery, station selection, camera tools, preferences, report export, desktop/mobile layout, resource cleanup, and uncaught browser errors. Screenshots are written to the ignored `test-results/` directory.

## Implementation map

| File | Responsibility |
| --- | --- |
| `src/App.tsx` | Navigation, dashboard, scene controls, dialogs, charts, and report export. |
| `src/ComponentLibrary.tsx` | Shared catalog browser, component selection, and inspection controls. |
| `src/useSimulation.ts` | Deterministic reducer, synthetic telemetry, event history, and shared simulation/motion clock. |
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

- All readings, connectivity indicators, inspection accuracy, and agent events are demo values. There is no real inference, AI tool execution, command validation service, device acknowledgment, or emergency-stop integration.
- The session starts with sample shift totals. State lives in memory in the current tab; reload or Reset discards it. Export a report to retain a copy. The activity log retains the latest 80 events; the chart retains up to 61 one-second samples.
- The fault workflow demonstrates a control sequence and cannot establish physical safety. Any future hardware integration must use validated commands and real device acknowledgments before claiming that equipment stopped or restarted.
- The current 3D view needs WebGL. It constructs meshes locally and makes no splat-model downloads. Rendering quality and performance depend on the browser and GPU. A rendering failure shows a fallback while simulation controls remain available.
- Production totals are synthetic counter logic, not counts derived from product arrival in a bin. The shared clock keeps elapsed time aligned; it does not turn the demo into a product-tracking or throughput-validation system.
- CSS transitions respect reduced-motion preferences. Inspector motion and automatic camera rotation start off and require explicit activation; requested rotation remains available even with reduced motion enabled. Production movement remains under the line pause and speed controls. This is not a comprehensive reduced-motion implementation or an accessibility certification.
