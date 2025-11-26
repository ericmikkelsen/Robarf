# Robarf

**Generative SVG art tool** — draw a path, generate flowing parallel strokes that follow your gesture with smooth color transitions and randomized thickness.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173` and draw on the canvas. Adjust **Flow Paths**, **Gutter**, **Stroke Width**, and randomness sliders in the controls panel.

## Features

- **Live Generation**: Parallel paths appear in real-time as you draw
- **Smooth Transitions**: CSS transitions on stroke color and width; quadratic Bézier curves for fluid lines
- **Randomization**: Seeded per-stroke and per-path color/thickness variation to avoid repetition
- **Canvas-Aware Spacing**: Gutter (px) + stroke width determines offset; capped to keep paths visible
- **Export**: Download your artwork as SVG

## Architecture Overview

**Core Principle**: Minimal footprint - use the least amount of JavaScript and WebAssembly possible while maintaining performance.

### Technology Stack
- **Vite + TypeScript**: Dev server with HMR; strict mode
- **Web Workers**: Offload flow field and path generation to avoid blocking UI
- **SVG + CSS Transitions**: Programmatic path generation with smooth color/width animations
- **Web Components**: `DrawingControls` with Shadow DOM for encapsulated UI

### Project Structure
```
src/
├── main.ts                    # App orchestration; event wiring; live generation state
├── DrawingManager.ts          # SVG drawing, path reuse, quadratic smoothing, randomization
├── WorkerManager.ts           # Web Worker communication
├── worker.ts                  # Flow field and path generation (JS fallback; WASM disabled)
└── components/
    └── DrawingControls.ts     # UI controls with Shadow DOM
index.html                     # Layout, CSS transitions, dark purple background
```

## Usage

1. **Draw**: Click/touch and drag on the canvas to create a path.
2. **Adjust Controls**:
   - **Flow Paths** (2–100): Number of parallel lines generated.
   - **Gutter** (1–50px): Spacing between paths (accounts for stroke width).
   - **Stroke Width** (1–150px): Base thickness of strokes.
   - **Color Randomness** (0–100%): Variation from base Flow Stroke Color.
   - **Stroke Randomness** (0–100%): Variation in thickness per path.
3. **Clear All**: Remove all strokes and start fresh.
4. **Export SVG**: Download your artwork.

### Live Generation

- Paths generate **as you draw** (throttled every 5 frames).
- Colors and widths update every 5 frames for smooth transitions.
- On stroke completion, the final state is preserved (no extra generation).

## Configuration

- **Grid Size**: Hardcoded to 20; `cellSize` computed from canvas dimensions.
- **Transitions**: 0.2s for `stroke` and `stroke-width` (set in `index.html`).
- **Frame Throttle**: Live generation every 5 frames; adjust `liveGenerationFrameCount % 5` in `src/main.ts`.

## Development
## Development

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server (HMR at localhost:5173)
npm run build      # Production build
```

### Adding Features

1. **Worker Logic**: Update `src/worker.ts` for new generation algorithms.
2. **UI Controls**: Add inputs in `src/components/DrawingControls.ts`; dispatch custom events.
3. **Main Wiring**: Listen for events in `src/main.ts`; call `WorkerManager` and `DrawingManager`.
4. **Rendering**: Extend `addGeneratedPaths` in `DrawingManager.ts` if custom path styling is needed.

### Debugging

- **Worker Logs**: Check console for `[worker]` prefix; shows inputs, spacing config, and path counts.
- **Errors**: Run `npm run build` or check VS Code Problems panel for TypeScript issues.
- **Performance**: Adjust `liveGenerationFrameCount % N` in `src/main.ts` to throttle updates.

## Troubleshooting

- **Port conflict**: Vite auto-switches (e.g., 5173 → 5174). Check terminal output.
- **No paths appear**: Ensure `Flow Paths > 0`, draw a stroke with multiple points, and check worker logs.
- **Strokes "broke"**: Verify `gutter` + `strokeWidth` doesn't push offsets too large; worker caps at ~45% canvas radius.

## License

MIT
