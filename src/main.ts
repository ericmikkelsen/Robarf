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
  private flowFieldSettings = {
    gridSize: 20,
    numPaths: 10,
    pathLength: 100,
    flowStrength: 3,
    flowProximity: 1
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
    canvas.addEventListener('stroke-completed', this.handleStrokeCompleted.bind(this) as EventListener);
    canvas.addEventListener('stroke-in-progress', this.handleStrokeInProgress.bind(this) as EventListener);

    // Control events
    this.controls.addEventListener('stroke-width-change', this.handleStrokeWidthChange.bind(this) as EventListener);
    this.controls.addEventListener('drawing-mode-change', this.handleDrawingModeChange.bind(this) as EventListener);
    this.controls.addEventListener('toggle-grid', this.handleToggleGrid.bind(this) as EventListener);
    this.controls.addEventListener('background-color-change', this.handleBackgroundColorChange.bind(this) as EventListener);
    this.controls.addEventListener('flow-stroke-color-change', this.handleFlowStrokeColorChange.bind(this) as EventListener);
    this.controls.addEventListener('color-randomness-change', this.handleColorRandomnessChange.bind(this) as EventListener);
    this.controls.addEventListener('stroke-randomness-change', this.handleStrokeRandomnessChange.bind(this) as EventListener);
    this.controls.addEventListener('generate-flow-field', this.handleGenerateFlowField.bind(this) as unknown as EventListener);
    this.controls.addEventListener('clear-canvas', this.handleClearCanvas.bind(this) as EventListener);
    this.controls.addEventListener('export-svg', this.handleExportSvg.bind(this) as EventListener);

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
    
    // Don't generate on completion - the last live generation already has the final state
    if (!this.autoGenerate) {
      this.updateStatus(`Path drawn with ${points.length} points. Generate flow to see paths running parallel to your path.`);
    }
  }

  private handleStrokeInProgress(event: CustomEvent) {
    if (!this.liveGeneration) return;
    if (this.isGenerating) return; // Skip if still generating from previous call
    
    const { points } = event.detail;
    this.lastStrokeData = { points };
    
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

  private handleDrawingModeChange(event: CustomEvent) {
    const { mode } = event.detail;
    this.drawingManager.setDrawingMode(mode);
    this.updateStatus(`Switched to ${mode} mode.`);
  }

  private handleToggleGrid(event: CustomEvent) {
    const { show } = event.detail;
    this.drawingManager.setShowGrid(show);
    this.updateStatus(`Grid ${show ? 'enabled' : 'disabled'}`);
  }

  private handleBackgroundColorChange(event: CustomEvent) {
    const { color } = event.detail;
    const canvas = document.getElementById('canvas') as unknown as SVGSVGElement;
    if (canvas) {
      canvas.style.backgroundColor = color;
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

  private async handleGenerateFlowField(event: CustomEvent) {
    const { gridSize, numPaths, pathLength, flowStrength, flowProximity } = event.detail;
    
    // Save settings for auto-generation
    this.flowFieldSettings = { gridSize, numPaths, pathLength, flowStrength, flowProximity };
    
    await this.generateFlowFieldForStroke();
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
      const cellSizeX = rect.width / this.flowFieldSettings.gridSize;
      const cellSizeY = rect.height / this.flowFieldSettings.gridSize;
      const cellSize = Math.min(cellSizeX, cellSizeY);
      
      // Convert points to array and calculate cumulative distance
      const pathPoints: number[] = [];
      let cumulativeDistance = 0;
      this.lastStrokeData.points.forEach((point, index) => {
        pathPoints.push(point.x, point.y);
        if (index > 0) {
          const prev = this.lastStrokeData!.points[index - 1];
          const dx = point.x - prev.x;
          const dy = point.y - prev.y;
          cumulativeDistance += Math.sqrt(dx * dx + dy * dy);
        }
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
        this.flowFieldSettings.pathLength,
        pathPoints,
        this.flowFieldSettings.flowProximity
      );

      const paths = flowPaths;

      // Add paths to the most recent stroke group
      const strokeGroups = this.drawingManager.getStrokeGroups();
      console.log('Received', paths.length, 'paths from worker, adding to stroke group');
      if (strokeGroups.length > 0) {
        const lastGroup = strokeGroups[strokeGroups.length - 1];
        // Pass cumulative distance to determine color/width variations
        this.drawingManager.addGeneratedPaths(lastGroup, paths, cumulativeDistance);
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

  private handleExportSvg() {
    try {
      const svgData = this.drawingManager.exportSVG();
      const blob = new Blob([svgData], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.href = url;
      link.download = `robarf-artwork-${Date.now()}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      this.updateStatus('SVG exported successfully.');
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
      canvas.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    }, 100);
  }

  private updateStatus(message: string) {
    if ('updateStatus' in this.controls) {
      (this.controls as any).updateStatus(message);
    }
    console.log('Status:', message);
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