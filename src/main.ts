// Main Application
import './components/DrawingControls.ts';
import { DrawingManager } from './DrawingManager.ts';
import { WorkerManager } from './WorkerManager.ts';

class RobarfApp {
    // Helper for custom event dispatching
    private handleControlEvent(event: CustomEvent) {
      const { type, detail } = event;
      switch (type) {
        case 'stroke-width-change':
          this.drawingManager.setStrokeWidth(detail.value);
          break;
        case 'background-color-change': {
          const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
          if (canvas) canvas.style.backgroundColor = detail.color;
          const rasterCanvas = document.getElementById('raster-canvas') as HTMLCanvasElement;
          if (rasterCanvas) rasterCanvas.style.backgroundColor = detail.color;
          break;
        }
        case 'flow-stroke-color-change':
          this.drawingManager.setFlowStrokeColor(detail.color);
          break;
        case 'color-randomness-change':
          this.drawingManager.setColorRandomness(detail.value);
          break;
        case 'stroke-randomness-change':
          this.drawingManager.setStrokeRandomness(detail.value);
          break;
        case 'gradient-colors-toggle':
          this.drawingManager.setGradientMode(detail.enabled);
          break;
        case 'toggle-grid':
          this.drawingManager.setShowGrid(!!detail.show);
          break;
      }
    }
  private drawingManager: DrawingManager;
  private workerManager: WorkerManager;
  private controls: HTMLElement;
  private lastStrokeData: { points: { x: number; y: number }[] } | null = null;
  private autoGenerate = true;
  private liveGeneration = true;
  private isGenerating = false;
  private pendingGenerationFrame: number | null = null;
  private liveGenerationFrameCount = 0;
  private flowFieldSettings = {
    numPaths: 10,
    gutter: 10,
    baseGutter: 10  // Original gutter before pressure adjustment
  };
  private pressureDisplay: HTMLElement | null = null;
  private forceTouchSupported = false;
  private touchRadiusSupported = false;
  private pressureGutterEnabled = false;

  constructor() {
    const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
    const controls = document.querySelector('drawing-controls') as HTMLElement;
    
    if (!canvas || !controls) {
      throw new Error('Required elements not found');
    }

    this.drawingManager = new DrawingManager(canvas);
    this.workerManager = new WorkerManager();
    this.controls = controls;

    this.setupPressureDisplay();
    this.setupEventListeners();
    
    // Defer canvas sizing to ensure layout is stable, especially on mobile
    setTimeout(() => {
      const rect = canvas.getBoundingClientRect();
      canvas.setAttribute('width', `${Math.round(rect.width)}`);
      canvas.setAttribute('height', `${Math.round(rect.height)}`);
      canvas.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
      
      // Also set raster canvas dimensions
      const rasterCanvas = document.getElementById('raster-canvas') as HTMLCanvasElement;
      if (rasterCanvas) {
        rasterCanvas.width = rect.width;
        rasterCanvas.height = rect.height;
      }
    }, 0);
    
    this.initialize();
  }

  private async initialize() {
    try {
      await this.workerManager.initialize();
      this.updateStatus('Ready to draw. Start by drawing a path on the canvas.');
    } catch (error) {
      console.warn('Worker initialization failed, using fallback:', error);
      this.updateStatus('Ready to draw (fallback mode).');
    }
  }

  private setupEventListeners() {
    // Canvas events
    const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
    canvas.addEventListener('stroke-completed', (e: Event) => this.handleStrokeCompleted(e as CustomEvent));
    canvas.addEventListener('stroke-in-progress', (e: Event) => this.handleStrokeInProgress(e as CustomEvent));

    // Control events
    this.controls.addEventListener('stroke-width-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('toggle-grid', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('background-color-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('flow-stroke-color-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('color-randomness-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('stroke-randomness-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('gradient-colors-toggle', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('generate-flow-field', (e: Event) => this.handleGenerateFlowField(e as CustomEvent));
    this.controls.addEventListener('clear-canvas', () => this.handleClearCanvas());
    this.controls.addEventListener('export-svg', () => this.handleExportSvg());
    this.controls.addEventListener('save-png', () => this.handleSavePng());
    this.controls.addEventListener('pressure-gutter-toggle', (e: Event) => this.handlePressureGutterToggle(e as CustomEvent));

    // Window resize
    window.addEventListener('resize', this.handleResize.bind(this));

    // Force Touch events (Mac trackpad) - only if supported
    if (this.forceTouchSupported) {
      canvas.addEventListener('webkitmouseforcechanged', (e: Event) => this.handleForceChange(e as MouseEvent));
      canvas.addEventListener('mousedown', (e: MouseEvent) => this.handleForceChange(e));
      canvas.addEventListener('mousemove', (e: MouseEvent) => this.handleForceChange(e));
      canvas.addEventListener('mouseup', () => this.resetPressureDisplay());
      canvas.addEventListener('mouseleave', () => this.resetPressureDisplay());
    }

    // Touch radius events (touch devices) - only if supported
    if (this.touchRadiusSupported) {
      canvas.addEventListener('touchstart', (e: TouchEvent) => this.handleTouchRadius(e), { passive: true });
      canvas.addEventListener('touchmove', (e: TouchEvent) => this.handleTouchRadius(e), { passive: true });
      canvas.addEventListener('touchend', () => this.resetPressureDisplay());
      canvas.addEventListener('touchcancel', () => this.resetPressureDisplay());
    }
  }

  private handleStrokeCompleted(event: CustomEvent) {
    const { points } = event.detail;
    this.lastStrokeData = { points };
    
    // Cancel any pending live generation
    if (this.pendingGenerationFrame !== null) {
      cancelAnimationFrame(this.pendingGenerationFrame);
      this.pendingGenerationFrame = null;
    }
    
    // Reset frame counter
    this.liveGenerationFrameCount = 0;
    
    // Don't generate on completion - the last live generation already has the final state
    if (!this.autoGenerate) {
      this.updateStatus(`Path drawn with ${points.length} points. Generate flow to see paths running parallel to your path.`);
    }

    // Notify DrawingControls to update export links (if needed)
    if ('updateExportLinks' in this.controls) {
      (this.controls as any).updateExportLinks(this.drawingManager);
    }
  }

  private handleStrokeInProgress(event: CustomEvent) {
    if (!this.liveGeneration) return;
    if (this.isGenerating) return; // Skip if still generating from previous call
    
    const { points } = event.detail;
    this.lastStrokeData = { points };
    
    // Increment frame counter
    this.liveGenerationFrameCount++;
    
    // Use RAF to schedule generation on next frame
    if (this.pendingGenerationFrame === null) {
      this.pendingGenerationFrame = requestAnimationFrame(() => {
        this.pendingGenerationFrame = null;
        this.generateFlowFieldForStroke();
      });
    }
  }

  private handleStrokeWidthChange(event: CustomEvent) {
    const { value } = event.detail;
    this.drawingManager.setStrokeWidth(value);
  }

  // drawing-mode removed

  private handleBackgroundColorChange(event: CustomEvent) {
    const { color } = event.detail;
    const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
    if (canvas) {
      canvas.style.backgroundColor = color;
    }
    const rasterCanvas = document.getElementById('raster-canvas') as HTMLCanvasElement;
    if (rasterCanvas) {
      rasterCanvas.style.backgroundColor = color;
    }
  }

  private handleFlowStrokeColorChange(event: CustomEvent) {
    const { color } = event.detail;
    this.drawingManager.setFlowStrokeColor(color);
  }

  private handleColorRandomnessChange(event: CustomEvent) {
    const { value } = event.detail;
    this.drawingManager.setColorRandomness(value);
  }

  private handleStrokeRandomnessChange(event: CustomEvent) {
    const { value } = event.detail;
    this.drawingManager.setStrokeRandomness(value);
  }

  private handleGradientColorsToggle(event: CustomEvent) {
    const { enabled } = event.detail;
    this.drawingManager.setGradientMode(enabled);
  }


  private handleToggleGrid(event: CustomEvent) {
    const { show } = event.detail || {};
    this.drawingManager.setShowGrid(!!show);
  }

  private handlePressureGutterToggle(event: CustomEvent) {
    const { enabled } = event.detail;
    this.pressureGutterEnabled = enabled;
    console.log('[pressure] Gutter control:', enabled ? 'enabled' : 'disabled');
    
    // Reset to base gutter when disabled
    if (!enabled) {
      this.flowFieldSettings.gutter = this.flowFieldSettings.baseGutter;
    }
  }

  private async handleGenerateFlowField(event: CustomEvent) {
    const { numPaths, gutter } = event.detail;
    
    // Save settings for auto-generation (don't regenerate current stroke)
    this.flowFieldSettings = { numPaths, gutter, baseGutter: gutter };
    // Update DrawingManager's base gutter for pressure calculations
    this.drawingManager.setBaseGutter(gutter);
  }

  private async generateFlowFieldForStroke() {
    if (!this.lastStrokeData) {
      this.updateStatus('Draw a path first, then generate parallel flow paths.');
      return;
    }

    this.isGenerating = true;
    this.setGenerating(true);
    this.updateStatus('Creating flow field parallel to your path...');

    try {
      // Get canvas dimensions
      const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
      const rect = canvas.getBoundingClientRect();
      const gridSize = 20; // Fixed grid size
      const cellSizeX = rect.width / gridSize;
      const cellSizeY = rect.height / gridSize;
      const cellSize = Math.min(cellSizeX, cellSizeY);
      
      // Convert points to arrays (x,y coords and pressure values)
      const pathPoints: number[] = [];
      const pressureValues: number[] = [];
      this.lastStrokeData.points.forEach(point => {
        pathPoints.push(point.x, point.y);
        pressureValues.push(point.pressure ?? 0.5); // Default 0.5 if no pressure
      });

      // Generate flow field - use actual canvas dimensions
      this.updateStatus('Computing flow field...');
        const gridWidth = Math.ceil(rect.width / cellSize);
        const gridHeight = Math.ceil(rect.height / cellSize);
      
      const flowField = await this.workerManager.generateFlowField(
        pathPoints, 
        gridWidth, 
        gridHeight, 
        cellSize
      );

      // Generate flow paths
      this.updateStatus('Generating paths that run parallel to your path...');
      const flowPaths = await this.workerManager.generateFlowPaths(
        flowField,
        gridWidth,
        gridHeight,
        cellSize,
        this.flowFieldSettings.numPaths,
        pathPoints,
        this.flowFieldSettings.gutter,
        this.drawingManager.getStrokeWidth(),
        this.drawingManager.strokeRandomness, // Pass randomness to worker
        this.pressureGutterEnabled ? pressureValues : undefined // Pass pressure if enabled
      );

      const paths = flowPaths;

      // Add paths to the most recent stroke group
      const strokeGroups = this.drawingManager.getStrokeGroups();
      if (strokeGroups.length > 0) {
        const lastGroup = strokeGroups[strokeGroups.length - 1];
        // Update colors every 25 frames during live generation
        const shouldUpdateColors = this.liveGenerationFrameCount % 25 === 0;
        this.drawingManager.addGeneratedPaths(lastGroup, paths, shouldUpdateColors);
        this.updateStatus(`Generated ${paths.length} flow paths!`);
      } else {
        this.updateStatus('No stroke group available for generated paths.');
      }

    } catch (error) {
      console.error('Flow field generation failed:', error);
      this.updateStatus(`Generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      this.isGenerating = false;
      this.setGenerating(false);
    }
  }


  private handleClearCanvas() {
    this.drawingManager.clearCanvas();
    this.lastStrokeData = null;
    this.updateStatus('Canvas cleared. Ready to draw.');
  }

  private async handleExportSvg() {
    try {
      // Get SVG string from DrawingManager
      const svgString = this.drawingManager.getSvgString();
      // Ask DrawingControls to update the export link
      if ('setExportSvg' in this.controls) {
        (this.controls as any).setExportSvg(svgString);
      }
      // Trigger download programmatically
      const controlsEl = this.controls as HTMLElement;
      let exportAnchor: HTMLAnchorElement | null = null;
      if ((controlsEl as any).shadowRoot) {
        exportAnchor = (controlsEl as any).shadowRoot.getElementById('export-svg') as HTMLAnchorElement | null;
      }
      if (!exportAnchor) {
        exportAnchor = document.getElementById('export-svg') as HTMLAnchorElement | null;
      }
      if (exportAnchor) {
        setTimeout(() => exportAnchor!.click(), 50);
      }
      this.updateStatus('SVG export link is ready.');
    } catch (error) {
      console.error('Export failed:', error);
      this.updateStatus('Export failed.');
    }
  }

  private async handleSavePng() {
    try {
      this.updateStatus('Generating PNG...');
      const pngBlob = await this.drawingManager.getPngBlob();
      if ('setExportPng' in this.controls) {
        (this.controls as any).setExportPng(pngBlob);
      }
      // Trigger download programmatically
      const controlsEl = this.controls as HTMLElement;
      let pngAnchor: HTMLAnchorElement | null = null;
      if ((controlsEl as any).shadowRoot) {
        pngAnchor = (controlsEl as any).shadowRoot.getElementById('save-png') as HTMLAnchorElement | null;
      }
      if (!pngAnchor) {
        pngAnchor = document.getElementById('save-png') as HTMLAnchorElement | null;
      }
      if (pngAnchor) {
        setTimeout(() => pngAnchor!.click(), 50);
      }
      this.updateStatus('PNG export link is ready.');
    } catch (error) {
      console.error('PNG export failed:', error);
      this.updateStatus('PNG export failed.');
    }
  }

  private handleResize() {
    // Re-setup the drawing manager viewBox on resize
    setTimeout(() => {
      const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
      const rect = canvas.getBoundingClientRect();
      canvas.setAttribute('width', `${Math.round(rect.width)}`);
      canvas.setAttribute('height', `${Math.round(rect.height)}`);
      canvas.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
      // DrawingManager now preserves canvas through resize internally; no redraw here
    }, 100);
  }

  private setupPressureDisplay() {
    // Feature detection: check if Force Touch is supported
    const hasForceTouch = 'WEBKIT_FORCE_AT_MOUSE_DOWN' in MouseEvent;
    
    // Feature detection: check if Touch radius is supported
    // We check if Touch exists and has radiusX property
    const hasTouchRadius = 'Touch' in window && 'radiusX' in Touch.prototype;
    
    if (!hasForceTouch && !hasTouchRadius) {
      console.log('[pressure] Neither Force Touch nor Touch radius supported');
      this.forceTouchSupported = false;
      this.touchRadiusSupported = false;
      return;
    }
    
    this.forceTouchSupported = hasForceTouch;
    this.touchRadiusSupported = hasTouchRadius;
    
    console.log('[pressure] Force Touch:', hasForceTouch, '| Touch radius:', hasTouchRadius);
    
    // Determine label based on what's supported
    const label = hasForceTouch ? 'Force Pressure' : 'Touch Radius';
    
    // Create pressure display element
    const display = document.createElement('div');
    display.id = 'pressure-display';
    display.innerHTML = `
      <div class="label">${label}</div>
      <div class="value">0.00</div>
    `;
    document.body.appendChild(display);
    this.pressureDisplay = display;
  }

  private handleForceChange(e: MouseEvent) {
    // Access webkitForce property (Mac Force Touch)
    const force = (e as any).webkitForce;
    if (force !== undefined) {
      // Update pressure display
      if (this.pressureDisplay) {
        const valueEl = this.pressureDisplay.querySelector('.value');
        if (valueEl) {
          valueEl.textContent = force.toFixed(3);
          // Color code based on force level
          const normalClick = (MouseEvent as any).WEBKIT_FORCE_AT_MOUSE_DOWN || 1;
          const forceClick = (MouseEvent as any).WEBKIT_FORCE_AT_FORCE_MOUSE_DOWN || 2;
          if (force >= forceClick) {
            valueEl.setAttribute('style', 'color: #f00;'); // Red for force click
          } else if (force >= normalClick) {
            valueEl.setAttribute('style', 'color: #ff0;'); // Yellow for normal click
          } else {
            valueEl.setAttribute('style', 'color: #0f0;'); // Green for light touch
          }
        }
      }
      
      // Normalize force to 0-1 range
      // Force typically ranges from 0 to 3, with 1 being normal click, 2+ being force click
      const normalizedPressure = Math.min(1, force / 3);
      
      // Update gutter based on pressure (only if enabled)
      if (this.pressureGutterEnabled) {
        this.drawingManager.updatePressureGutter(normalizedPressure);
        
        // Update flowFieldSettings with pressure-adjusted gutter
        this.flowFieldSettings.gutter = this.drawingManager.getPressureGutter();
      }
    }
  }

  private handleTouchRadius(e: TouchEvent) {
    const touch = e.touches[0] || e.changedTouches[0];
    if (!touch) return;
    
    const radiusX = touch.radiusX || 0;
    const radiusY = touch.radiusY || 0;
    // Use the average radius as a simple measure
    const avgRadius = (radiusX + radiusY) / 2;
    
    // Update pressure display
    if (this.pressureDisplay) {
      const valueEl = this.pressureDisplay.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = avgRadius.toFixed(1);
        // Color code based on radius size (larger = more pressure typically)
        if (avgRadius > 30) {
          valueEl.setAttribute('style', 'color: #f00;'); // Red for large contact
        } else if (avgRadius > 15) {
          valueEl.setAttribute('style', 'color: #ff0;'); // Yellow for medium
        } else {
          valueEl.setAttribute('style', 'color: #0f0;'); // Green for small/light
        }
      }
    }
    
    // Normalize radius to 0-1 range
    // Touch radius typically ranges from ~10 (light) to ~50+ (heavy press)
    const normalizedPressure = Math.min(1, avgRadius / 50);
    
    // Update gutter based on pressure (only if enabled)
    if (this.pressureGutterEnabled) {
      this.drawingManager.updatePressureGutter(normalizedPressure);
      
      // Update flowFieldSettings with pressure-adjusted gutter
      this.flowFieldSettings.gutter = this.drawingManager.getPressureGutter();
    }
  }

  private resetPressureDisplay() {
    if (this.pressureDisplay) {
      const valueEl = this.pressureDisplay.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = '0.00';
        valueEl.setAttribute('style', 'color: #0f0;');
      }
    }
  }

  private updateStatus(message: string) {
    if ('updateStatus' in this.controls) {
      (this.controls as any).updateStatus(message);
    }
  }

  private setGenerating(isGenerating: boolean) {
    if ('setGenerating' in this.controls) {
      (this.controls as any).setGenerating(isGenerating);
    }
  }
}

// Initialize the app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new RobarfApp();
});

// Prevent default touch behaviors for better mobile experience
document.addEventListener('touchstart', (e) => {
  if ((e.target as Element)?.closest('#canvas')) {
    e.preventDefault();
  }
}, { passive: false });

document.addEventListener('touchend', (e) => {
  if ((e.target as Element)?.closest('#canvas')) {
    e.preventDefault();
  }
}, { passive: false });

document.addEventListener('touchmove', (e) => {
  if ((e.target as Element)?.closest('#canvas')) {
    e.preventDefault();
  }
}, { passive: false });