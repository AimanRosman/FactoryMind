# FactoryMind product context

## Purpose

FactoryMind is a hackathon concept for an AI-assisted factory operator workspace. Its production line has three dependent stations: motor and conveyor, quality inspection, and sorting and packaging. The user needs a professional dark industrial web preview that makes the line, telemetry, and coordinated response understandable, using the 15 supplied 3D components.

The immediate deliverable is the interactive frontend in this repository. The broader project brief describes real ESP32 communication, MQTT, backend validation, and OpenAI tool calling; those integrations are future work and are absent from this preview.

## Users and success

The primary user is a hackathon presenter or evaluator exploring the production line and its recovery story. The interface adopts an operator's perspective: identify the current line state, select a station, inspect readings, understand the incident, and explicitly approve recovery.

A successful preview lets a visitor:

- Recognize the three stations and the flow from motor/conveyor through inspection to sorting.
- Explore the supplied assets individually and in an authored assembly.
- Follow a complete overload, investigation, coordinated pause, fault clearance, and approved restart.
- See that production counters and animated movement stop when the line pauses.
- Read the session history and export a copy without confusing simulated events with hardware or AI execution.

## Implemented scope

The five navigation destinations are Overview, Digital twin, Machines, 3D assets, and Incident reports. Navigation is local React state; these are not independently routed URLs. Preferences and preview information are dialogs.

The browser reducer is the source of simulation state. It drives the line controls, virtual station statuses, counters, synthetic telemetry, event log, and scene playback. The clock advances in 250ms timer ticks. Telemetry history samples once per simulated second and retains the latest minute. No network service drives the values.

| Station | Preview data and role |
| --- | --- |
| A · M–01 · Motor & conveyor | Current, temperature, vibration, and RPM; source of the overload scenario. |
| B · M–02 · Quality inspection | Production count, demo inspection accuracy, defects, and scan frequency. |
| C · M–03 · Sorting & packaging | Accepted/rejected counts, demo gate response, and sorting rate. |

The two scene presentations share the same simulation state. Uploaded models renders reduced-density versions of the supplied Gaussian splats in an authored assembly, with at most 6,000 splats per component and enlarged footprints for visual coverage. Schematic renders a procedural factory illustration. The asset library loads the full converted version of each source component separately. Component names and placements are application-authored descriptions, not properties inferred by an AI service.

The incident report is the session activity log. JSON export includes an explicit browser-simulation mode, export timestamp, current phase, virtual machines, current motor telemetry, and retained activity. There is no database or cross-session persistence.

## Recovery behavior

The normal phase is `running`. Simulate overload enters `investigating`, adds an investigation event around 1.8 seconds, enters `pausing` around three seconds, and reaches `fault` around five seconds. The line is still running during the investigation and coordinated-pause animation; it stops in `fault`.

The operator must clear the fault to enter `ready`, then approve restart to return to `running`. A restart action in `fault` is ignored by the reducer. Manual pause of a healthy line enters `paused`; resume returns to `running`. Reset restores sample totals and clears the session. Playback speed changes throughput and scene motion, not incident timing.

## Product commitments

- Keep the browser-simulation status visible. Use explicit language for scripted activity and virtual devices.
- Separate fault clearance from approval to restart. Clearing a fault does not itself resume production.
- Retain the user's original uploaded assets. Conversion produces separate web assets and does not overwrite the source PLYs.
- Treat the static reconstructed models as visual references. Do not infer physical geometry, safety, calibration, or measured performance from them.
- Keep the industrial dark visual character, clear station structure, and direct controls. Avoid presenting the interface as a marketing site.

## Future integration boundary

The original brief proposes **OpenAI Responses API → laptop backend → MQTT → three ESP32 devices → digital twin**, with firmware-generated telemetry, validated commands, acknowledgments, and incident persistence. It names FastAPI, Mosquitto, and SQLite as possible implementation choices. None is installed or implemented here.

If that system is added, replace the local simulated source of truth with explicit telemetry and command-state adapters. Record command validation, delivery, acknowledgment, timeouts, duplicate handling, and offline status before displaying an action as executed. The UI must not label a device as stopped simply because the operator or an agent requested a stop.

The demonstration is not a safety system or production controller. The future backend must own validation and the agent must not bypass it. Operator-approved recovery remains a product requirement.

## Platform and technical context

This is a responsive web app implemented with React, TypeScript, Vite, Three.js, React Three Fiber, Drei, Lucide, and plain CSS. Fonts are bundled locally. Narrow screens keep line controls, station selection, selected-station telemetry, scene exploration, asset browsing, and reports, with a compact navigation rail. Station telemetry moves beneath the scene on mobile and is hidden only while the mobile 3D view is expanded.

The source product brief is the user-provided `Pasted text.txt` under `/workspace/attachments`. That file describes the broader target; implemented behavior must be verified against the repository.
