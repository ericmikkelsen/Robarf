# Robarf - Generative SVG Art Tool

Robarf is a web application that allows users to draw on an SVG canvas and use generative algorithms as paint brushes to create flowing, organic artwork.

## Architecture Overview

**Core Principle**: Minimal footprint - use the least amount of JavaScript and WebAssembly possible while maintaining performance.

### Technology Stack
- **Build System**: Vite with TypeScript
- **Computation**: AssemblyScript compiled to WebAssembly for performance-critical algorithms
- **Threading**: Web Workers to prevent main thread blocking
- **UI**: Native Web Components with Shadow DOM
- **Graphics**: SVG with programmatic path generation

### Project Structure
```
src/
├── main.ts                    # Application entry point and orchestration
├── DrawingManager.ts          # SVG drawing, path management, touch/mouse events
├── WorkerManager.ts           # Web Worker communication layer
├── worker.ts                  # Web Worker with WASM loading and JS fallbacks
└── components/
    └── DrawingControls.ts     # Web Component for tool controls
assembly/
└── index.ts                   # AssemblyScript algorithms (flow fields, etc.)
public/
└── optimized.wasm             # Compiled WASM (generated)
```

## Core Features

### Drawing System
- **SVG Canvas**: Responsive drawing area with proper coordinate transformation
- **Human-Guided Strokes**: Each user stroke creates an SVG `<g>` element where:
  - First `<path>` = human-drawn stroke
  - Subsequent `<path>` elements = algorithm-generated strokes
- **Multi-Modal Input**: Touch and mouse support with smooth path interpolation
- **Drawing Modes**: Draw and erase with configurable stroke width

### Generative Tools

#### Flow Fields
- **Input**: User-drawn path points
- **Algorithm**: Generates perpendicular flow vectors from path influence
- **Output**: Flowing paths that follow the generated field
- **Parameters**: 
  - Grid resolution (affects field granularity)
  - Number of generated paths
  - Path length (steps in flow field)

### UI Components

#### DrawingControls Web Component
- **Shadow DOM**: Encapsulated styling and behavior
- **Form Controls**: Semantic HTML with proper labels for accessibility
- **Real-time Feedback**: Range inputs show current values
- **Mobile-First**: Scrollable panel design optimized for touch interfaces
- **Event System**: Custom events for component communication

### Performance Architecture

#### Web Worker Pipeline
1. Main thread handles UI and drawing
2. Worker receives computation requests with path data
3. WASM modules process algorithms (with JS fallbacks)
4. Results returned as path arrays for SVG rendering

#### AssemblyScript Modules
- **Vector2 Class**: 2D vector operations (add, multiply, normalize)
- **generateFlowField()**: Creates flow field from path influence
- **generateFlowPaths()**: Traces paths through flow field
- **Typed Arrays**: Efficient data transfer between JS and WASM

## Development Guidelines

### Code Organization
- **Single Responsibility**: Each class handles one concern
- **Event-Driven**: Components communicate via CustomEvents
- **Type Safety**: Full TypeScript coverage with strict mode
- **Error Handling**: Graceful fallbacks for WASM unavailability

### Adding New Generative Tools
1. **AssemblyScript**: Implement algorithm in `assembly/index.ts`
2. **Worker**: Add message handler in `src/worker.ts`
3. **WorkerManager**: Add method for new computation
4. **Controls**: Add UI controls in DrawingControls component
5. **Integration**: Wire up in `src/main.ts`

### Mobile Considerations
- **Touch Events**: Prevent default to avoid scrolling conflicts
- **Responsive Design**: Flex layout adapts to screen orientation
- **Scrollable Controls**: Avoid modal dialogs, prefer scrolling panels
- **Performance**: Throttle drawing events for smooth interaction

### Git Workflow
- **Feature Branches**: Create new branch for each feature (`feat/tool-name`)
- **Semantic Commits**: Use conventional commit format
- **Component Isolation**: Separate commits for each architectural layer
- **Testing Protocol**: All changes should be tested and verified before committing

### AI Development Protocol
When working with AI assistants on this project:
1. **Test First**: Always test functionality in the browser before committing
2. **Verify Behavior**: Confirm that new features work as expected across different scenarios
3. **Visual Validation**: Check that UI changes render correctly on both desktop and mobile
4. **Performance Check**: Ensure new algorithms don't cause performance regression
5. **Incremental Changes**: Make small, testable changes rather than large refactors
6. **Documentation**: Update this README when adding new features or changing architecture

**Important**: AI should implement features but human verification is required before git commits. This ensures code quality and prevents accumulation of untested changes.

### Build Process
```bash
npm run dev     # Development server with HMR
npm run build   # Production build with WASM compilation
npm run asbuild # Compile AssemblyScript to WASM
```

## Current Implementation Status

✅ **Core Drawing System**: SVG canvas with touch/mouse support  
✅ **Web Components**: DrawingControls with proper form semantics  
✅ **Web Worker**: Computation threading with WASM integration  
✅ **Flow Field Tool**: Generate flowing paths from user drawings  
✅ **Mobile Support**: Responsive design with touch optimization  
✅ **Export**: SVG download functionality

## Future Tool Ideas
- **Particle Systems**: Physics-based generative effects
- **L-Systems**: Fractal growth patterns from stroke seeds  
- **Noise Fields**: Perlin/Simplex noise-driven distortions
- **Stroke Analysis**: Detect shapes and apply style transfers
- **Collaborative**: Real-time multi-user drawing sessions 
