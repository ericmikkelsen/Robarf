// Main Application
import './components/DrawingControls.ts';
import { DrawingManager } from './DrawingManager.ts';
import { WorkerManager } from './WorkerManager.ts';

class RobarfApp {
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
    gutter: 10
  };

  constructor() {
    const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
    const controls = document.querySelector('drawing-controls') as HTMLElement;
    
    if (!canvas || !controls) {
      throw new Error('Required elements not found');
    }

    this.drawingManager = new DrawingManager(canvas);
    this.workerManager = new WorkerManager();
    this.controls = controls;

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
    this.controls.addEventListener('stroke-width-change', (e: Event) => this.handleStrokeWidthChange(e as CustomEvent));
    // drawing-mode removed
    this.controls.addEventListener('toggle-grid', (e: Event) => this.handleToggleGrid(e as CustomEvent));
    this.controls.addEventListener('background-color-change', (e: Event) => this.handleBackgroundColorChange(e as CustomEvent));
    this.controls.addEventListener('flow-stroke-color-change', (e: Event) => this.handleFlowStrokeColorChange(e as CustomEvent));
    this.controls.addEventListener('color-randomness-change', (e: Event) => this.handleColorRandomnessChange(e as CustomEvent));
    this.controls.addEventListener('stroke-randomness-change', (e: Event) => this.handleStrokeRandomnessChange(e as CustomEvent));
    this.controls.addEventListener('generate-flow-field', (e: Event) => this.handleGenerateFlowField(e as CustomEvent));
    this.controls.addEventListener('gradient-colors-toggle', (e: Event) => this.handleGradientColorsToggle(e as CustomEvent));
    this.controls.addEventListener('clear-canvas', () => this.handleClearCanvas());
    this.controls.addEventListener('export-svg', () => this.handleExportSvg());
    this.controls.addEventListener('save-png', () => this.handleSavePng());

    // Window resize
    window.addEventListener('resize', this.handleResize.bind(this));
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

    // Keep the export link up to date so the user can immediately download the latest SVG
    try {
      this.drawingManager.setupExportLink('export-svg');
    } catch (err) {
      // Non-fatal; log and continue
      console.warn('Failed to update export link after stroke:', err);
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

  private async handleGenerateFlowField(event: CustomEvent) {
    const { numPaths, gutter } = event.detail;
    
    // Save settings for auto-generation (don't regenerate current stroke)
    this.flowFieldSettings = { numPaths, gutter };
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
      
      // Convert points to array
      const pathPoints: number[] = [];
      this.lastStrokeData.points.forEach(point => {
        pathPoints.push(point.x, point.y);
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
        this.drawingManager.getStrokeWidth()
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
      await this.drawingManager.setupExportLink('export-svg');
      // Trigger download programmatically. Prefer shadow root anchor in drawing-controls if present.
      const controlsEl = this.controls as HTMLElement;
      let exportAnchor: HTMLAnchorElement | null = null;
      if ((controlsEl as any).shadowRoot) {
        exportAnchor = (controlsEl as any).shadowRoot.getElementById('export-svg') as HTMLAnchorElement | null;
      }
      if (!exportAnchor) {
        exportAnchor = document.getElementById('export-svg') as HTMLAnchorElement | null;
      }
      if (exportAnchor) {
        // Use a small timeout to ensure the browser has applied the new href before click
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
      const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
      const rasterCanvas = document.getElementById('raster-canvas') as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      const svgData = this.drawingManager.exportSVG();
      
      // Create an image from the SVG
      const img = new Image();
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      
      img.onload = () => {
        // Create a canvas to render the image
        const pngCanvas = document.createElement('canvas');
        pngCanvas.width = rect.width;
        pngCanvas.height = rect.height;
        const ctx = pngCanvas.getContext('2d');
        
        if (ctx) {
          // Fill background color first
          const bgColor = canvas.style.backgroundColor || '#2a1a3d';
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, rect.width, rect.height);
          
          // Draw the raster canvas first (completed strokes)
          if (rasterCanvas) {
            ctx.drawImage(rasterCanvas, 0, 0);
          }
          
          // Draw the active SVG on top (current stroke being drawn)
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
          
          // Convert to PNG and download
          pngCanvas.toBlob((blob) => {
            if (blob) {
              const pngUrl = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = pngUrl;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(pngUrl);
              this.updateStatus('PNG saved successfully.');
            }
          }, 'image/png');
        }
        
        URL.revokeObjectURL(url);
      };
      
      img.onerror = () => {
        URL.revokeObjectURL(url);
        this.updateStatus('PNG export failed.');
      };
      
      img.src = url;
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

      // Ask DrawingManager to resize raster canvas and redraw rasterized groups from source SVG
      if (this.drawingManager) {
        this.drawingManager.resizeAndRedraw(Math.round(rect.width), Math.round(rect.height));
      }
    }, 100);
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