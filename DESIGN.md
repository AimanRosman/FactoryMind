---
name: FactoryMind
description: A dark industrial workspace for a three-station factory preview.
colors:
  canvas: "#101416"
  navigation: "#15191b"
  panel: "#171c1f"
  text: "#e6e7e5"
  muted: "#80898d"
  line: "#ffffff0c"
  accent: "#dc8968"
  action-copper: "#d78c6b"
  healthy-sage: "#a3bfaa"
  approval-sage: "#c7d3c4"
  warning-amber: "#e9b16a"
  button-surface: "#1f2528"
  button-hover: "#293034"
  button-text: "#d1d5d3"
  copper-ink: "#211f1b"
  sage-ink: "#1e2822"
  model-steel: "#a7b1b4"
  model-ivory: "#e0e2d9"
  model-steel-edge: "#77898f"
  model-charcoal: "#292e32"
  model-belt: "#353a3d"
  model-blue: "#668d9a"
  model-copper: "#d99062"
  model-sage: "#86b49a"
  model-coral: "#bd6b57"
  model-safety-yellow: "#c7b16d"
  model-label-paper: "#e6dfcc"
typography:
  headline:
    fontFamily: "'Manrope Variable', sans-serif"
    fontSize: "27px"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.9px"
  metric:
    fontFamily: "'Manrope Variable', sans-serif"
    fontSize: "28px"
    fontWeight: 550
    lineHeight: 1
    letterSpacing: "-0.8px"
  title:
    fontFamily: "'DM Sans Variable', system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  body:
    fontFamily: "'DM Sans Variable', system-ui, sans-serif"
    fontSize: "12px"
    lineHeight: 1.7
  button:
    fontFamily: "'DM Sans Variable', system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
rounded:
  tag: "4px"
  control: "6px"
  inset: "8px"
  panel: "10px"
  dialog: "15px"
spacing:
  compact: "6px"
  control-gap: "8px"
  control-inline: "12px"
  inset: "16px"
  panel-inline: "18px"
  section: "24px"
components:
  button-default:
    backgroundColor: "{colors.button-surface}"
    textColor: "{colors.button-text}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "9px 12px"
  button-default-hover:
    backgroundColor: "{colors.button-hover}"
  button-scenario:
    backgroundColor: "{colors.action-copper}"
    textColor: "{colors.copper-ink}"
    rounded: "{rounded.control}"
    padding: "9px 12px"
  button-approval:
    backgroundColor: "{colors.approval-sage}"
    textColor: "{colors.sage-ink}"
    rounded: "{rounded.control}"
    padding: "9px 12px"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
  navigation-item:
    rounded: "{rounded.control}"
    padding: "12px"
  status-pill:
    rounded: "{rounded.tag}"
    padding: "5px 6px"
---

# Design System: FactoryMind

## Overview

**Creative North Star: "Industrial control room"**

FactoryMind presents the production line as a working instrument. The dark charcoal shell recedes behind the scene, clear machine state, compact readings, and direct controls. Warm copper identifies interaction and selection; sage and amber communicate operation and attention.

The implemented system uses softly rounded panels, quiet hairline borders, restrained gradients, and a rendered factory as its main visual material. Manrope brings structure to page titles and numbers while DM Sans carries controls and operational detail. The user selected the clean procedural factory view as the visual authority for the complete component catalog: crisp industrial silhouettes, lightly beveled housings, steel support frames, and readable moving mechanisms. The surrounding dashboard retains its existing identity.

**Key Characteristics:**

- Charcoal surfaces with tonal separation and quiet borders.
- Copper interaction, sage operation, and amber warning states.
- Compact instrument panels surrounding an interactive 3D scene.
- Tabular numbers and direct, state-dependent controls.
- One consistent set of industrial mesh components in the assembly and individual inspector.

## Colors

The palette pairs cool charcoal neutrals with warm copper and muted operational colors. Frontmatter values are extracted from `src/styles.css` and the shared palette in `src/FactoryModels.tsx`; the sidecar extends them with presentation metadata. Its generated tonal ramps are design-panel swatches, not additional colors used by the application.

### Primary

**Copper accent** identifies the brand mark, selected stations, and keyboard focus. **Action copper** fills the overload-scenario button. These are distinct implemented values; do not flatten them into one color during an unrelated change.

### Secondary

**Healthy sage** marks operation and success. **Approval sage** is the lighter fill used for clearance and restart controls, paired with dark sage ink.

### Tertiary

**Warning amber** identifies faults, abnormal readings, and warning events. The 3D scene may also use red illumination to make a simulated overload visible.

### Neutral

**Canvas**, **navigation**, and **panel** form the application depth. Primary text is an off-white; muted text recedes. Low-opacity white provides hairline panel borders. Secondary text colors vary by component and have been adjusted in the final stylesheet for readability; the muted primitive is not a universal label color.

### Model materials

The shared `model-*` colors belong to the 3D geometry, separate from dashboard status tokens. Steel and ivory define the frames and housings; charcoal defines belts and mechanical recesses. Muted blue distinguishes mechanical equipment, copper marks the diverter, sage and coral distinguish collection routes, and muted yellow identifies safety details. Individual parts may use neighboring shades for ribs, seams, labels, and active lamps. Do not flatten those authored details into a single uniform material.

`ModelHousing` uses metalness 0.25 and roughness 0.52 with a default 0.035-unit bevel. `ModelBlock` defaults to metalness 0.25 and roughness 0.65. `ModelCylinder` defaults to metalness 0.6 and roughness 0.43. These are renderer material settings in illustrative model units, not physical measurements. The sidecar records them as 3D-specific extensions.

**The State Pairing Rule.** Pair state color with a readable word or event description. Running, paused, fault, and restart-ready states cannot be communicated by a colored dot alone.

## Typography

Manrope Variable is the display and numeric family; DM Sans Variable is the body and interface family. Both are locally bundled through Fontsource. The root body fallback is `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`.

The frontmatter records the base desktop page heading, metric, panel title, asset-description body, and button roles. Page headings contract at narrower breakpoints; large desktop metrics grow to 33px. Dialog headings use Manrope at 23px and weight 600. Body and control sizes vary with density and component role.

**The Stable Reading Rule.** Use tabular numerals for changing metrics, telemetry readings, elapsed time, and report timestamps so updates do not shift the reading column.

Some existing dense secondary labels are below 10px. This is a current implementation limitation, not a minimum-size rule for future screens. Likewise, uppercase section eyebrows in the build are not promoted into the reusable type system.

## Layout

At desktop widths, a fixed 226px sidebar sits beside a 69px top bar. Main content is centered within a maximum width of 1800px and uses 34px horizontal padding at the base breakpoint. Four equal metric columns precede the main scene. The factory panel pairs a flexible canvas with a 234px station-detail rail, then a three-column station selector. Telemetry and recent activity share a two-column region below it.

The scene is 395px high at the base desktop width. At 1600px and above it grows to 470px and the detail rail to 270px. Below 1200px the sidebar narrows to 194px; below 1000px it becomes an icon rail. Below 760px metrics form two columns, selected-station telemetry moves beneath the scene, lower panels stack, and the machine directory becomes a list. Expanded 3D mode hides the mobile detail panel. Below 430px the station selector stacks vertically and scene height becomes 310px.

The asset library pairs a 245px scrolling list with the component viewer. Below 760px the viewer moves above a compact list. Its canvas steps from 470px through 440px and 330px to 290px at the smallest breakpoint.

Panel interiors commonly use 18px padding, controls use an 8px gap, and section gaps commonly use 24px. These are observed repeated values, not a strict universal grid. Preserve component-specific spacing rather than applying a new scale indiscriminately.

## Elevation & Depth

Depth is primarily tonal. Panels sit one charcoal step above the canvas and use a faint border; gradients softly differentiate metrics and the scene background. Most cards have no drop shadow. The rendered factory supplies literal depth through bevels, directional lighting, surface roughness, and grounded shadows. Its model geometry and material definitions are shared with the component inspector.

The dialog uses a diffuse shadow (`0 24px 80px #0007`) over a blurred dark backdrop. Expanded scene mode uses a viewport-sized dark shadow (`0 0 0 100vmax #070a0de8`) to isolate the scene. The small simulated-connection dot uses a faint halo; it is not a general surface-elevation pattern.

**The Tonal Depth Rule.** Use surface tone and a quiet border for ordinary panels. Reserve strong overlay separation for dialogs and expanded scene mode.

## Shapes

The shape language is softened industrial geometry: 10px panel corners, 6px controls, 8px inset scenario containers, and 4px compact state tags. Dialogs have the largest recurring corner at 15px. Status dots remain circular. Icon plates use their own compact rounded rectangles.

Borders are generally a single low-opacity stroke. Selected station buttons add a thin copper edge; selected asset rows use a copper-tinted border and surface. Preserve that combination of local selection and restrained surface contrast.

## Components

### Buttons

Default buttons are dark, compact, and outlined. Scenario actions use copper; fault clearance and approved restart use pale sage. Labels and Lucide icons share an 8px gap. The regular button padding is 9px vertically and 12px horizontally.

State transitions cover background, text, border, and opacity over 180ms. Hover brightens enabled buttons; the default variant also changes its surface. Disabled buttons reduce opacity and show a not-allowed cursor. Keyboard focus uses a 2px copper outline with 4px offset. Coarse-pointer rules enlarge touch controls. Inspector motion and camera-rotation controls expose their selected state through `aria-pressed` and a sage-tinted surface.

### Chips

Status pills combine a small dot with text, a lightly tinted background, and a low-opacity border. Sage, amber, and neutral variants match machine state. Compact informational tags use quieter outlines and do not imply a healthy or fault state.

### Cards / Containers

Panels use the panel primitive and a faint border. Their headings separate title and tools with a bottom divider. Metric cards use a restrained charcoal gradient and larger Manrope numbers. The scenario strip adds a warm tint and a stronger amber treatment when a fault is active.

### Inputs / Fields

Preferences uses a native select for speed and a native checkbox for station labels. The select has a dark inset fill, faint outline, 5px corners, and compact padding. Both retain the shared keyboard-focus outline. Checkbox accent color follows the warm copper family. There is no text-input pattern in the current product.

### Navigation

Navigation is a vertical row of icons and labels. Active items use a copper-tinted background, warm text, and a thin marker at the sidebar edge. The sidebar compresses to icons below 1000px; accessible button labels retain each destination name. A top-bar settings control appears when the desktop preference entry is hidden.

### Production-line viewer

The scene is framed by a top status line, perspective/top-view toggle, camera tools, and station selector. The lower line offers orbit and zoom hints. Selected stations are visible both in the scene and in the selector; the detail panel follows selection beside the scene on desktop and beneath it on mobile. A **15 components** link opens the library. There is one authored production-line presentation; the former uploaded/schematic tabs are absent.

### Industrial components

All 15 catalog entries use the same `FactoryModel` implementation in the line and the inspector. Preserve the selected reference’s functional proportions: slender steel conveyor frames, dark belt surfaces, ivory machine housings, visible rollers and drive details, taped tan cartons, and low open collection bins. Colored details identify controls and states rather than covering entire assemblies. Supporting equipment sits around the conveyor without obscuring the inspection and sorting sequence.

The library displays a stationary component on a quiet platform by default. Its list identifies each part by name and category; the description explains its role. **Play motion** is available for supported mechanisms and is independent of line playback. **Auto rotate** controls the inspection camera separately. Orbit, zoom, and camera reset remain available for every model.

### Dialogs and motion

Dialogs center on a blurred backdrop, expose an explicit close button, trap Tab navigation, close on Escape, and restore the invoking focus. The scene expansion also closes on Escape. CSS transitions are removed under `prefers-reduced-motion`. Inspector motion and automatic camera rotation start off; **Play motion** and **Auto rotate** are explicit opt-ins, and a requested camera rotation remains available with reduced motion enabled. Essential production movement remains controlled by pause and speed settings. This is not a comprehensive reduced-motion implementation.

A shared animation-frame clock drives the simulation and assembly timeline. It preserves line progress across navigation and freezes both while the document is hidden. Camera reset is separate from simulation reset. Resizing preserves the viewing direction instead of restoring the default orbit.

## Do's and Don'ts

### Do:

- **Do** use copper for local interaction and selection, with sage and amber reserved for meaningful operational states.
- **Do** pair status colors with words and keep changing readings aligned with tabular numerals.
- **Do** preserve the quiet panel frame around the 3D content and use tonal depth for ordinary surfaces.
- **Do** retain explicit keyboard focus and accessible labels when navigation contracts to icons.
- **Do** reuse the catalog geometry and materials for each component wherever it appears; the library and assembly should remain recognizable as the same parts.

### Don'ts:

- **Don't** merge fault clearance and restart approval into one control.
- **Don't** use a healthy-state color as proof of hardware connectivity or real command execution.
- **Don't** treat the current tiny metadata or uppercase eyebrows as requirements for future components.
- **Don't** apply dialog shadows to ordinary dashboard cards.
- **Don't** replace the selected crisp industrial model style with noisy splat rendering in the active production-line or component-library view.
