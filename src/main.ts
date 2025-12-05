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
          this.drawingManager.setBackgroundColor(detail.color);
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
        case 'gradient-end-color-change':
          this.drawingManager.setGradientEndColor(detail.color);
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
  private cachedPaths: number[][] | null = null; // Cache generated paths to avoid recalculation
  private lastPathPointCount = 0; // Track number of points in last generation
  private incrementalPaths: number[][] | null = null; // Store full accumulated paths for incremental updates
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
      // Apply default brush preset on startup
      const defaultPreset = document.querySelector('[data-selector="brush-preset"][data-default="true"]');
      if (defaultPreset) {
        (defaultPreset as HTMLElement).click();
      }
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
    this.controls.addEventListener('gradient-end-color-change', (e: Event) => this.handleControlEvent(e as CustomEvent));
    this.controls.addEventListener('generate-flow-field', (e: Event) => this.handleGenerateFlowField(e as CustomEvent));
    this.controls.addEventListener('clear-canvas', () => this.handleClearCanvas());
    this.controls.addEventListener('export-svg', () => this.handleExportSvg());
    this.controls.addEventListener('pressure-gutter-toggle', (e: Event) => this.handlePressureGutterToggle(e as CustomEvent));
    this.controls.addEventListener('request-export-svg', () => this.updateExportSvgLink());
    this.controls.addEventListener('request-export-png', () => this.updateExportPngLink());

    // Window resize
    window.addEventListener('resize', this.handleResize.bind(this));

    // Force Touch events (Mac trackpad) - only if supported
    if (this.forceTouchSupported) {
      canvas.addEventListener('webkitmouseforcechanged', (e: Event) => this.handleForceChange(e as MouseEvent));
      canvas.addEventListener('mousedown', (e: MouseEvent) => this.handleForceChange(e));
      canvas.addEventListener('mousemove', (e: MouseEvent) => this.handleForceChange(e));
    }

    // Touch radius events (touch devices) - only if supported
    if (this.touchRadiusSupported) {
      canvas.addEventListener('touchstart', (e: TouchEvent) => this.handleTouchRadius(e), { passive: true });
      canvas.addEventListener('touchmove', (e: TouchEvent) => this.handleTouchRadius(e), { passive: true });
    }

    // Menu button events
    const clearCanvasBtn = document.getElementById('clear-canvas-btn');
    const brushColorInput = document.getElementById('brush-color-input') as HTMLInputElement;
    
    // Brush preset buttons
    const brushPresets = document.querySelectorAll('[data-selector="brush-preset"]');
    brushPresets.forEach(preset => {
      preset.addEventListener('click', () => {
        const element = preset as HTMLElement;
        const numPaths = parseInt(element.dataset.floatPaths || '20');
        const gutter = parseInt(element.dataset.gutter || '0');
        const strokeWidth = parseInt(element.dataset.strokeWidth || '5');
        const colorRandomness = parseInt(element.dataset.colorRandomness || '50');
        const strokeRandomness = parseInt(element.dataset.strokeRandomness || '50');
        
        // Update controls via shadow root
        const shadowRoot = (this.controls as any).shadowRoot;
        if (shadowRoot) {
          // Update stroke width
          const strokeWidthInput = shadowRoot.getElementById('stroke-width') as HTMLInputElement;
          const strokeWidthValue = shadowRoot.getElementById('stroke-width-value');
          if (strokeWidthInput && strokeWidthValue) {
            strokeWidthInput.value = strokeWidth.toString();
            strokeWidthValue.textContent = `${strokeWidth}px`;
            this.drawingManager.setStrokeWidth(strokeWidth);
          }
          
          // Update num paths
          const numPathsInput = shadowRoot.getElementById('num-paths') as HTMLInputElement;
          const numPathsValue = shadowRoot.getElementById('num-paths-value');
          if (numPathsInput && numPathsValue) {
            numPathsInput.value = numPaths.toString();
            numPathsValue.textContent = `${numPaths} paths`;
          }
          
          // Update gutter
          const gutterInput = shadowRoot.getElementById('gutter') as HTMLInputElement;
          const gutterValue = shadowRoot.getElementById('gutter-value');
          if (gutterInput && gutterValue) {
            gutterInput.value = gutter.toString();
            gutterValue.textContent = `${gutter}px`;
          }
          
          // Update color randomness
          const colorRandomnessInput = shadowRoot.getElementById('color-randomness') as HTMLInputElement;
          const colorRandomnessValue = shadowRoot.getElementById('color-randomness-value');
          if (colorRandomnessInput && colorRandomnessValue) {
            colorRandomnessInput.value = colorRandomness.toString();
            colorRandomnessValue.textContent = `${colorRandomness}%`;
            this.drawingManager.setColorRandomness(colorRandomness);
          }
          
          // Update stroke randomness
          const strokeRandomnessInput = shadowRoot.getElementById('stroke-randomness') as HTMLInputElement;
          const strokeRandomnessValue = shadowRoot.getElementById('stroke-randomness-value');
          if (strokeRandomnessInput && strokeRandomnessValue) {
            strokeRandomnessInput.value = strokeRandomness.toString();
            strokeRandomnessValue.textContent = `${strokeRandomness}%`;
            this.drawingManager.setStrokeRandomness(strokeRandomness);
          }
          
          // Dispatch flow field settings update
          this.flowFieldSettings = { numPaths, gutter, baseGutter: gutter };
          this.drawingManager.setBaseGutter(gutter);
        }
      });
    });
    
    clearCanvasBtn?.addEventListener('click', () => {
      this.handleClearCanvas();
    });

    brushColorInput?.addEventListener('change', (e) => {
      const newColor = (e.target as HTMLInputElement).value;
      this.drawingManager.setFlowStrokeColor(newColor);
      // Update the SVG circle fill
      const svgCircle = brushColorInput?.parentElement?.querySelector('circle') as SVGCircleElement;
      if (svgCircle) {
        svgCircle.setAttribute('fill', newColor);
      }
    });
  }

  private handleStrokeCompleted(event: CustomEvent) {
    const { points } = event.detail;
    this.lastStrokeData = { points };
    
    // Clear cached paths when stroke is completed
    this.cachedPaths = null;
    this.incrementalPaths = null;
    this.lastPathPointCount = 0;
    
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
    
    // Reset to base gutter when disabled
    if (!enabled) {
      this.flowFieldSettings.gutter = this.flowFieldSettings.baseGutter;
    }
  }

  private async handleGenerateFlowField(event: CustomEvent) {
    const { numPaths, gutter, pathMode } = event.detail;
    
    // Save settings for auto-generation (don't regenerate current stroke)
    this.flowFieldSettings = { numPaths, gutter, baseGutter: gutter, pathMode: pathMode || 'ribbon' };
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
      
      // Regenerate paths every 5 frames for smooth updates without excessive recomputation
      let paths: number[][];
      const currentPointCount = pathPoints.length / 2;
      const pointDelta = currentPointCount - this.lastPathPointCount;
      
      // Only regenerate every 5 frames or on first generation
      const shouldRegenerate = !this.incrementalPaths || this.liveGenerationFrameCount % 5 === 0;
      
      if (shouldRegenerate) {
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
          this.drawingManager.getStrokeRandomness(), // Pass randomness to worker
          this.pressureGutterEnabled ? pressureValues : undefined, // Pass pressure if enabled
          this.flowFieldSettings.pathMode || 'ribbon'
        );
        
        this.incrementalPaths = flowPaths;
        paths = flowPaths;
      } else {
        // Use existing paths - no regeneration
        paths = this.incrementalPaths;
      }

      // Add paths to the most recent stroke group
      const strokeGroups = this.drawingManager.getStrokeGroups();
      if (strokeGroups.length > 0) {
        const lastGroup = strokeGroups[strokeGroups.length - 1];
        // Update colors every 18 frames, widths every 500 frames for very slow variation
        const shouldUpdateColors = this.liveGenerationFrameCount % 18 === 0;
        const shouldUpdateWidths = this.liveGenerationFrameCount % 500 === 0;
        this.drawingManager.addGeneratedPaths(lastGroup, paths, shouldUpdateColors, shouldUpdateWidths, false, 0);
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

  // Update the export SVG link href (called on mousedown/touchstart/keydown)
  private updateExportSvgLink() {
    const svgString = this.drawingManager.getSvgString();
    if ('setExportSvg' in this.controls) {
      (this.controls as any).setExportSvg(svgString);
    }
  }
  
  // Generate PNG and trigger download (async operation)
  private async updateExportPngLink() {
    try {
      const pngBlob = await this.drawingManager.getPngBlob();
      // Create a temporary anchor to trigger download
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'drawing.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('[png] PNG export failed:', error);
    }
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
      this.forceTouchSupported = false;
      this.touchRadiusSupported = false;
      return;
    }
    
    this.forceTouchSupported = hasForceTouch;
    this.touchRadiusSupported = hasTouchRadius;
  }

  private handleForceChange(e: MouseEvent) {
    // Access webkitForce property (Mac Force Touch)
    const force = (e as any).webkitForce;
    if (force !== undefined) {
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