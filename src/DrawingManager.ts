// PDF export removed: no external dependencies allowed
// SVG Drawing Handler with Enhanced UX
export class DrawingManager {
        public setStrokeRandomness(value: number) {
          if (typeof value !== 'number' || isNaN(value)) {
            return;
          }
          this.strokeRandomness = value;
        }
      public setColorRandomness(value: number) {
        if (typeof value !== 'number' || isNaN(value)) {
          return;
        }
        this.colorRandomness = value;
      }
      
      public setFlowStrokeColor(color: string) {
        if (typeof color !== 'string' || !color) {
          return;
        }
        this.flowStrokeColor = color;
      }
    /**
     * Returns the SVG string for export (for DrawingControls to use).
     * Syncs current stroke groups to memory SVG first.
     */
    public getSvgString(): string {
      // Sync all current stroke groups to memory SVG before export
      this.syncToMemorySvg();
      return new XMLSerializer().serializeToString(this.memorySvg);
    }
    
    /**
     * Sync all DOM stroke groups to memory SVG (for export)
     */
    private syncToMemorySvg(): void {
      // Clear existing groups from memorySvg
      while (this.memorySvg.firstChild) {
        this.memorySvg.removeChild(this.memorySvg.firstChild);
      }
      // Clone all stroke groups from the drawing layer
      for (const group of this.strokeGroups) {
        const groupClone = group.cloneNode(true) as SVGGElement;
        this.memorySvg.appendChild(groupClone);
      }
    }

    /**
     * Returns a PNG Blob of the current drawing (for DrawingControls to use).
     */
    public async getPngBlob(): Promise<Blob> {
      
      // Sync memory SVG first to include all strokes
      this.syncToMemorySvg();
      
      const viewBox = this.svg.viewBox.baseVal;
      const width = viewBox.width || this.svg.clientWidth || 800;
      const height = viewBox.height || this.svg.clientHeight || 600;
      
      // Create a complete SVG with all strokes
      const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      tempSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      tempSvg.setAttribute('width', String(width));
      tempSvg.setAttribute('height', String(height));
      tempSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      
      // Copy background color
      const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
      tempSvg.style.backgroundColor = bgColor;
      
      // Add a background rect
      const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bgRect.setAttribute('width', '100%');
      bgRect.setAttribute('height', '100%');
      bgRect.setAttribute('fill', bgColor);
      tempSvg.appendChild(bgRect);
      
      // Clone all stroke groups from memory SVG
      const memoryGroups = this.memorySvg.querySelectorAll('.stroke-group');
      memoryGroups.forEach(group => {
        tempSvg.appendChild(group.cloneNode(true));
      });
      
      // Clone current stroke groups
      this.strokeGroups.forEach(group => {
        tempSvg.appendChild(group.cloneNode(true));
      });
      
      // Serialize to string
      const svgString = new XMLSerializer().serializeToString(tempSvg);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      
      // Create canvas and draw
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Failed to create 2D context');
      
      // Load and draw the SVG
      const img = new Image();
      
      return new Promise<Blob>((resolve, reject) => {
        img.onload = () => {
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(svgUrl);
          
          canvas.toBlob((blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Failed to create blob'));
            }
          }, 'image/png');
        };
        
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          reject(new Error('Failed to load SVG as image'));
        };
        
        img.src = svgUrl;
      });
    }
    
    /**
     * Utility: Draws SVG groups to a canvas context.
     * @deprecated Use getPngBlob instead
     */
    private async drawGroupsToCanvas(ctx: CanvasRenderingContext2D, groups: SVGGElement[], width: number, height: number): Promise<void> {
      for (const group of groups) {
        const svgData = new XMLSerializer().serializeToString(group);
        const img = new window.Image();
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml' });
        const svgUrl = URL.createObjectURL(svgBlob);
        await new Promise<void>((resolve, reject) => {
          img.onload = () => {
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(svgUrl);
            resolve();
          };
          img.onerror = () => {
            URL.revokeObjectURL(svgUrl);
            resolve(); // Continue even on error
          };
          img.src = svgUrl;
        });
      }
    }
  private svg: SVGSVGElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private drawingLayer!: SVGGElement;
  private cursorLayer!: SVGGElement;
  private isDrawing = false;
  private currentPath: SVGPathElement | null = null;
  private previewPath: SVGPathElement | null = null;
  private cursorIndicator: SVGCircleElement | null = null;
  private currentPoints: { x: number; y: number; pressure: number }[] = [];
  private strokeGroups: SVGGElement[] = [];
  // In-memory SVG DOM for completed strokes
  private memorySvg: SVGSVGElement;
  // Track the last completed group to defer removal
  private completedGroup: SVGGElement | null = null;
  private strokeWidth = 8;
  private flowStrokeColor = '#ff0000';
  private gradientEndColor = '#0000ff';
  private colorRandomness = 80;
  private strokeRandomness = 80;
  private gradientMode = false;
  // Pressure-based gutter control
  private baseGutter = 10;
  private pressureGutter = 10;
  private minGutterMultiplier = 0.2;  // At max pressure, gutter = base * 0.2
  private maxGutterMultiplier = 2.0;  // At min pressure, gutter = base * 2.0
  // Drawing mode removed; always drawing
  private lastDrawTime = 0;
  private drawingThrottle = 8 // ~120fps for smoother drawing
  private showGrid = false;
  private strokeCounter = 0;
  // Removed: redrawSeq (no longer needed)
  // Track the last generated blob URL so we can revoke it to avoid leaks
  private lastExportUrl: string | null = null;
  // Hint text shown before first stroke
  private hintText: SVGTextElement | null = null;
  // Background color for exports
  private backgroundColor = '#2C1376';
  // For velocity-based pressure simulation
  private lastTouchPoint: { x: number; y: number; time: number } | null = null;
  private lastVelocityPressure = 0.5;


  constructor(svgElement: SVGSVGElement) {
    this.svg = svgElement;
    // Get the canvas element
    const canvasElement = document.getElementById('raster-canvas') as HTMLCanvasElement;
    if (!canvasElement) {
      throw new Error('Raster canvas element not found');
    }
    this.canvas = canvasElement;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not get 2D context from canvas');
    }
    this.ctx = ctx;

    this.setupLayers();
    this.setupEventListeners();
    this.setupViewBox();
    this.createHintText();

    // Create in-memory SVG for completed strokes
    this.memorySvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.memorySvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    this.memorySvg.setAttribute('height', this.svg.getAttribute('height') || '600');
    this.memorySvg.setAttribute('viewBox', this.svg.getAttribute('viewBox') || '0 0 800 600');

    // Defer canvas setup to ensure dimensions are ready
    setTimeout(() => {
      this.setupCanvas();
    }, 50);
  }

  private setupLayers() {
    this.drawingLayer = this.svg.querySelector('#drawing-layer') || this.createLayer('drawing-layer');
    this.cursorLayer = this.svg.querySelector('#cursor-layer') || this.createLayer('cursor-layer');
  }

  public setBackgroundColor(color: string) {
    this.backgroundColor = color;
    // Only set on raster canvas - SVG must be transparent to show canvas behind it
    this.canvas.style.backgroundColor = color;
    // Clear SVG background so raster canvas shows through
    this.svg.style.backgroundColor = 'transparent';
  }

  private createLayer(id: string): SVGGElement {
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    layer.id = id;
    this.svg.appendChild(layer);
    return layer;
  }

  private createHintText() {
    this.hintText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    this.hintText.setAttribute('x', '50%');
    this.hintText.setAttribute('y', '50%');
    this.hintText.setAttribute('text-anchor', 'middle');
    this.hintText.setAttribute('dominant-baseline', 'middle');
    this.hintText.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
    this.hintText.setAttribute('font-size', '48');
    this.hintText.setAttribute('font-family', 'system-ui, sans-serif');
    this.hintText.setAttribute('font-weight', 'bold');
    this.hintText.setAttribute('pointer-events', 'none');
    this.hintText.textContent = 'Draw!';
    this.svg.appendChild(this.hintText);
  }

  private hideHintText() {
    if (this.hintText) {
      this.hintText.remove();
      this.hintText = null;
    }
  }

  private createCursorIndicator() {
    this.cursorIndicator = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    this.cursorIndicator.classList.add('cursor-indicator');
    this.cursorIndicator.setAttribute('r', (this.strokeWidth / 2).toString());
    this.cursorIndicator.style.display = 'none';
    this.cursorLayer.appendChild(this.cursorIndicator);
  }

  private updateCursorIndicator(point: { x: number; y: number; pressure?: number }) {
    if (this.cursorIndicator) {
      this.cursorIndicator.setAttribute('cx', point.x.toString());
      this.cursorIndicator.setAttribute('cy', point.y.toString());
      this.cursorIndicator.setAttribute('r', (this.strokeWidth / 2).toString());
      this.cursorIndicator.style.display = 'none';
    }
  }

  private setupViewBox() {
    // Ensure we have valid dimensions before setting viewBox
    const rect = this.svg.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  private setupCanvas() {
    // Match canvas dimensions to SVG
    const rect = this.svg.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;

    // Match background color - set on canvas only, SVG stays transparent
    const bgColor = this.backgroundColor || '#2C1376';
    this.canvas.style.backgroundColor = bgColor;
    this.svg.style.backgroundColor = 'transparent';
  }

  private setupEventListeners() {
    // Mouse events
    this.svg.addEventListener('mousedown', this.handleStart.bind(this));
    this.svg.addEventListener('mousemove', this.handleMove.bind(this));
    this.svg.addEventListener('mouseup', this.handleEnd.bind(this));
    this.svg.addEventListener('mouseleave', this.handleEnd.bind(this));
    this.svg.addEventListener('mouseenter', this.handleMouseEnter.bind(this));
    this.svg.addEventListener('mouseleave', this.handleMouseLeave.bind(this));

    // Touch events
    this.svg.addEventListener('touchstart', this.handleTouchStart.bind(this), { passive: false });
    this.svg.addEventListener('touchmove', this.handleTouchMove.bind(this), { passive: false });
    this.svg.addEventListener('touchend', this.handleEnd.bind(this));
    
    // iOS force change event - updates pressure during touch
    this.svg.addEventListener('touchforcechange' as any, this.handleTouchMove.bind(this), { passive: false });

    // Window resize: keep SVG and canvas in sync
    window.addEventListener('resize', this.handleResize.bind(this));
  }

  private handleResize() {
    const rect = this.svg.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight));

    // Update SVG dimensions and viewBox only
    this.svg.setAttribute('width', String(width));
    this.svg.setAttribute('height', String(height));
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    // Preserve current canvas content before resizing (resizing clears bitmap)
    const prevW = this.canvas.width;
    const prevH = this.canvas.height;
    const snapshot = document.createElement('canvas');
    snapshot.width = prevW;
    snapshot.height = prevH;
    const snapCtx = snapshot.getContext('2d');
    if (snapCtx) {
      snapCtx.drawImage(this.canvas, 0, 0);
    }

    // Update canvas bitmap and CSS size to match SVG
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    // Restore previous content scaled to new size (no vector redraw)
    const ctx = this.canvas.getContext('2d');
    if (ctx && snapCtx) {
      ctx.drawImage(snapshot, 0, 0, prevW, prevH, 0, 0, width, height);
    }

    // No redraw on resize by design
    // Overlay current SVG (active paths) onto the resized canvas for crispness
    this.overlayCurrentSvgToCanvas();
  }

  private overlayCurrentSvgToCanvas() {
    const viewBox = this.svg.viewBox.baseVal;
    const tempSvg = this.svg.cloneNode(true) as SVGSVGElement;
    // Ensure xmlns present for proper data URL rendering
    tempSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    tempSvg.setAttribute('width', String(viewBox.width));
    tempSvg.setAttribute('height', String(viewBox.height));
    tempSvg.setAttribute('viewBox', `0 0 ${viewBox.width} ${viewBox.height}`);
    const svgData = new XMLSerializer().serializeToString(tempSvg);
    const img = new Image();
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, viewBox.width, viewBox.height);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  private getEventPoint(event: MouseEvent | TouchEvent): { x: number; y: number; pressure: number } {
    const rect = this.svg.getBoundingClientRect();
    const viewBox = this.svg.viewBox.baseVal;

    let clientX: number, clientY: number;
    let pressure = 0.5; // Default pressure (normalized 0-1)
    let usedRealPressure = false;

    // Check for touches property instead of instanceof for better Safari compatibility
    if ('touches' in event && event.touches.length > 0) {
      const touch = event.touches[0];
      clientX = touch.clientX;
      clientY = touch.clientY;
      
      // Try touch.force first (iOS 3D Touch / Force Touch, 0-1 range)
      if (touch.force > 0) {
        pressure = touch.force;
        usedRealPressure = true;
      }
    } else if ('changedTouches' in event && event.changedTouches.length > 0) {
      const touch = event.changedTouches[0];
      clientX = touch.clientX;
      clientY = touch.clientY;
      
      if (touch.force > 0) {
        pressure = touch.force;
        usedRealPressure = true;
      }
    } else {
      const mouseEvent = event as MouseEvent;
      clientX = mouseEvent.clientX;
      clientY = mouseEvent.clientY;
      // Get Force Touch pressure (webkitForce ranges 0-3, normalize to 0-1)
      const force = (mouseEvent as any).webkitForce;
      if (force !== undefined && force > 0) {
        pressure = Math.min(1, force / 3);
        usedRealPressure = true;
      }
    }

    const x = ((clientX - rect.left) / rect.width) * viewBox.width;
    const y = ((clientY - rect.top) / rect.height) * viewBox.height;

    // Velocity-based pressure simulation when no real pressure data available
    // Faster movement = lighter touch (lower pressure), slower = heavier (higher pressure)
    if (!usedRealPressure && this.lastTouchPoint) {
      const now = performance.now();
      const dt = now - this.lastTouchPoint.time;
      if (dt > 0) {
        const dx = x - this.lastTouchPoint.x;
        const dy = y - this.lastTouchPoint.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const velocity = distance / dt; // pixels per ms
        
        // Map velocity to pressure with gentler curve for smoother transitions
        // slow (< 0.3 px/ms) = high pressure, fast (> 2 px/ms) = low pressure
        const velocityPressure = Math.max(0.15, Math.min(0.95, 1 - (velocity - 0.2) / 2.5));
        
        // Heavy smoothing (90/10) for very gradual pressure changes
        this.lastVelocityPressure = this.lastVelocityPressure * 0.9 + velocityPressure * 0.1;
        pressure = this.lastVelocityPressure;
      }
    }
    this.lastTouchPoint = { x, y, time: performance.now() };

    return { x, y, pressure };
  }

  private handleStart(event: MouseEvent) {
    this.hideHintText();
    this.isDrawing = true;
    // Reset velocity tracking for new stroke
    this.lastTouchPoint = null;
    this.lastVelocityPressure = 0.5;
    const point = this.getEventPoint(event);
    this.startNewStroke(point);
  }

  private handleTouchStart(event: TouchEvent) {
    event.preventDefault();
    this.hideHintText();
    this.isDrawing = true;
    // Reset velocity tracking for new stroke
    this.lastTouchPoint = null;
    this.lastVelocityPressure = 0.5;
    const point = this.getEventPoint(event);
    this.startNewStroke(point);
  }

  private handleMove(event: MouseEvent) {
    const point = this.getEventPoint(event);

    // Always update cursor indicator
    this.updateCursorIndicator(point);

    // Throttle drawing for better performance
    const now = Date.now();
    if (!this.isDrawing) return;
    if (now - this.lastDrawTime < this.drawingThrottle) return;

    this.lastDrawTime = now;
    this.addPointToCurrentStroke(point);
  }

  private handleTouchMove(event: TouchEvent) {
    event.preventDefault();
    if (!this.isDrawing) return;

    // Throttle touch move for better performance
    const now = Date.now();
    if (now - this.lastDrawTime < this.drawingThrottle) return;
    
    this.lastDrawTime = now;
    const point = this.getEventPoint(event);
    this.addPointToCurrentStroke(point);
  }

  private handleEnd() {
    if (this.isDrawing) {
      this.finishCurrentStroke();
    }
    this.isDrawing = false;
    this.clearPreview();
  }

  private handleMouseEnter() {
    if (this.cursorIndicator) {
      this.cursorIndicator.style.display = 'none';
    }
  }

  private handleMouseLeave() {
    if (this.cursorIndicator) {
      this.cursorIndicator.style.display = 'none';
    }
    this.clearPreview();
  }

  // Erase mode removed

  private startNewStroke(point: { x: number; y: number; pressure: number }) {
    // Before starting a new stroke, migrate previous completed group to memory SVG and remove from DOM
    if (this.completedGroup) {
      const groupClone = this.completedGroup.cloneNode(true) as SVGGElement;
      this.memorySvg.appendChild(groupClone);
      this.completedGroup.remove(); // Remove from DOM so only latest stroke is visible
      this.completedGroup = null;
    }

    // Create a new group for this stroke
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('stroke-group');
    group.dataset.strokeId = (this.strokeCounter++).toString();
    this.drawingLayer.appendChild(group);
    this.strokeGroups.push(group);

    // Create the human path element
    this.currentPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    this.currentPath.classList.add('human-stroke');
    // Use randomized color for human stroke
    const humanColor = this.randomizeColor(this.flowStrokeColor, this.colorRandomness);
    this.currentPath.setAttribute('stroke', humanColor);
    this.currentPath.setAttribute('stroke-width', this.strokeWidth.toString());
    this.currentPath.setAttribute('stroke-linecap', 'round');
    this.currentPath.setAttribute('stroke-linejoin', 'round');
    this.currentPath.setAttribute('fill', 'none');

    this.currentPoints = [point];
    group.appendChild(this.currentPath);
  }

  private addPointToCurrentStroke(point: { x: number; y: number; pressure: number }) {
    if (!this.currentPath) return;

    this.currentPoints.push(point);

    // Emit progress event for live generation
    const progressEvent = new CustomEvent('stroke-in-progress', {
      detail: {
        points: this.currentPoints.slice()
      }
    });
    this.svg.dispatchEvent(progressEvent);

    let pathData = `M ${this.currentPoints[0].x} ${this.currentPoints[0].y}`;

    if (this.currentPoints.length > 1) {
      // Use quadratic curves for smoother lines
      for (let i = 1; i < this.currentPoints.length; i++) {
        const current = this.currentPoints[i];
        const previous = this.currentPoints[i - 1];

        if (i === 1) {
          pathData += ` L ${current.x} ${current.y}`;
        } else {
          const midX = (previous.x + current.x) / 2;
          const midY = (previous.y + current.y) / 2;
          pathData += ` Q ${previous.x} ${previous.y} ${midX} ${midY}`;
        }
      }
    }

    this.currentPath.setAttribute('d', pathData);
  }

  /**
   * Call this when a stroke is completed. Migrates the stroke to canvas and fades it out.
   * Only removes the SVG group after fade completes.
   */
  private finishCurrentStroke() {
    if (!this.currentPath || this.currentPoints.length < 2) return;

    // Smooth the final path
    this.smoothPath();

    // Do NOT remove the group from DOM yet; defer until next stroke starts
    const group = this.strokeGroups[this.strokeGroups.length - 1];
    if (group) {
      this.completedGroup = group;
      // Fade out on canvas, then remove from SVG after fade
      this.drawGroupToCanvasWithFade(group, () => {
        // Wait 0.25s for CSS transitions to complete before removing SVG
        setTimeout(() => {
          if (group.parentNode) {
            group.parentNode.removeChild(group);
          }
        }, 250);
      });
    }

    // Dispatch event for stroke completion
    const event = new CustomEvent('stroke-completed', {
      detail: {
        points: this.currentPoints.slice(),
        group: group
      }
    });
    this.svg.dispatchEvent(event);

    this.currentPath = null;
    this.currentPoints = [];
  }

  /**
   * Fades a group to canvas, then calls onFadeComplete.
   * Ensures stroke transparency is preserved on the canvas.
   */
  private drawGroupToCanvasWithFade(group: SVGGElement, onFadeComplete?: () => void) {
    const viewBox = this.svg.viewBox.baseVal;
    const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tempSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    tempSvg.setAttribute('width', String(viewBox.width));
    tempSvg.setAttribute('height', String(viewBox.height));
    tempSvg.setAttribute('viewBox', `0 0 ${viewBox.width} ${viewBox.height}`);
    const clonedGroup = group.cloneNode(true) as SVGGElement;
    tempSvg.appendChild(clonedGroup);
    const svgData = new XMLSerializer().serializeToString(tempSvg);
    const img = new window.Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, viewBox.width, viewBox.height);
      }
      URL.revokeObjectURL(svgUrl);
      if (onFadeComplete) {
        onFadeComplete();
      }
    };
    img.src = svgUrl;
  }

  private clearPreview() {
    if (this.previewPath) {
      this.previewPath.remove();
      this.previewPath = null;
    }
  }

  private randomizeColor(baseColor: string, randomness: number): string {
    const rand = (min: number, max: number) => Math.random() * (max - min) + min;
    const hex = (c: number) => Math.round(c).toString(16).padStart(2, '0');
    const rgb = baseColor.match(/\w\w/g)?.map((c) => parseInt(c, 16));
    if (!rgb) return baseColor;

    const r = Math.max(0, Math.min(255, rgb[0] + rand(-randomness, randomness)));
    const g = Math.max(0, Math.min(255, rgb[1] + rand(-randomness, randomness)));
    const b = Math.max(0, Math.min(255, rgb[2] + rand(-randomness, randomness)));

    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  private smoothPath() {
    if (!this.currentPath) return;

    const points = this.currentPoints;
    const n = points.length;

    if (n < 2) return;

    let pathData = `M ${points[0].x} ${points[0].y}`;

    // Add a smoothing factor based on the distance between points
    const getControlPoint = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
      const cp = {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2
      };
      return cp;
    };

    for (let i = 1; i < n; i++) {
      const p0 = points[i - 1];
      const p1 = points[i];
      const cp = getControlPoint(p0, p1);

      pathData += ` Q ${cp.x} ${cp.y} ${p1.x} ${p1.y}`;
    }

    this.currentPath.setAttribute('d', pathData);
  }

  // Export to SVG Blob
  exportToSvgBlob(): Blob {
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(this.memorySvg);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    return svgBlob;
  }


  // PDF export removed: no external dependencies allowed

  public setGradientMode(enabled: boolean) {
    this.gradientMode = enabled;
  }

  public setGradientEndColor(color: string) {
    this.gradientEndColor = color;
  }

  /**
   * Set the base gutter value (from UI slider).
   * This is the starting point that pressure modifies.
   */
  public setBaseGutter(gutter: number) {
    this.baseGutter = Math.max(1, gutter);
    this.pressureGutter = this.baseGutter;
  }

  /**
   * Get the current pressure-adjusted gutter value.
   * Use this when generating flow paths.
   */
  public getPressureGutter(): number {
    return this.pressureGutter;
  }

  /**
   * Update gutter based on normalized pressure value.
   * @param normalizedPressure - Value between 0 (no pressure) and 1 (max pressure)
   * 
   * At low pressure: gutter expands (paths spread out)
   * At high pressure: gutter contracts (paths bunch together)
   */
  public updatePressureGutter(normalizedPressure: number) {
    // Clamp to 0-1
    const p = Math.max(0, Math.min(1, normalizedPressure));
    
    // Interpolate multiplier: high pressure = small multiplier, low pressure = large multiplier
    const multiplier = this.maxGutterMultiplier - p * (this.maxGutterMultiplier - this.minGutterMultiplier);
    
    this.pressureGutter = Math.max(1, Math.round(this.baseGutter * multiplier));
    
    // Dispatch event so main.ts can use updated value for generation
    this.svg.dispatchEvent(new CustomEvent('pressure-gutter-change', {
      bubbles: true,
      detail: { gutter: this.pressureGutter, pressure: p }
    }));
  }

  public setStrokeWidth(width: number) {
    this.strokeWidth = width;
    if (this.cursorIndicator) {
      this.cursorIndicator.setAttribute('r', (width / 2).toString());
    }
  }

  public getStrokeWidth(): number {
    return this.strokeWidth;
  }

  public getStrokeRandomness(): number {
    return this.strokeRandomness;
  }

  public getStrokeGroups(): SVGGElement[] {
    return this.strokeGroups.slice();
  }

  // Removed: setupExportLink. DrawingControls should manage export links internally.

  public addGeneratedPaths(group: SVGGElement, paths: number[][], shouldUpdateColors: boolean = true, shouldUpdateWidths: boolean = true, isIncremental: boolean = false, previousPointCount: number = 0) {
    // Restore: ensure generated paths are appended to the group and not removed prematurely
    if (!paths || paths.length === 0) {
      return;
    }
    // Get existing generated paths
    const existingPaths = Array.from(group.querySelectorAll('.generated-stroke')) as SVGPathElement[];
    
    // Prepare gradient colors if enabled (only when updating colors)
    let gradientColors: string[] | null = null;
    let pathOrder: number[] | null = null;
    
    // Always calculate spatial order when in gradient mode (for consistent ordering)
    if (this.gradientMode && paths.length > 0) {
      const human = group.querySelector('.human-stroke') as SVGPathElement | null;
      
      // Collect all paths (human + generated) with their X positions for gradient
      const allPathPositions: Array<{index: number, avgX: number, isHuman: boolean}> = [];
      
      // Add human stroke to gradient calculation
      if (human) {
        const humanD = human.getAttribute('d') || '';
        // Extract first move command to get starting position
        const moveMatch = humanD.match(/M\s+([\d.]+)\s+([\d.]+)/);
        const humanX = moveMatch ? parseFloat(moveMatch[1]) : 0;
        allPathPositions.push({ index: -1, avgX: humanX, isHuman: true });
      }
      
      // Add generated paths
      paths.forEach((pathPoints, index) => {
        let sumX = 0;
        for (let i = 0; i < pathPoints.length; i += 2) {
          sumX += pathPoints[i];
        }
        const avgX = sumX / (pathPoints.length / 2);
        allPathPositions.push({ index, avgX, isHuman: false });
      });
      
      // Sort by X position (left to right)
      allPathPositions.sort((a, b) => a.avgX - b.avgX);
      
      // Create mapping for all paths
      pathOrder = new Array(paths.length);
      allPathPositions.forEach((item, sortedIndex) => {
        if (!item.isHuman) {
          pathOrder![item.index] = sortedIndex;
        }
      });
      
      // Generate gradient colors for all paths (human + generated)
      gradientColors = this.interpolateColors([this.flowStrokeColor, this.gradientEndColor], allPathPositions.length);
      
      // Apply color to human stroke if in gradient mode
      if (human && gradientColors) {
        const humanIndex = allPathPositions.findIndex(p => p.isHuman);
        const gradientPosition = humanIndex / Math.max(1, allPathPositions.length - 1);
        const gradientIdx = Math.round(gradientPosition * (gradientColors.length - 1));
        const baseColor = gradientColors[gradientIdx];
        const colorRandomnessImpact = (this.colorRandomness / 100) * 120;
        human.setAttribute('stroke', this.randomizeColor(baseColor, colorRandomnessImpact));
      }
    }
    // Hide excess generated paths instead of removing them (prevents pop-in/out)
    for (let i = paths.length; i < existingPaths.length; i++) {
      existingPaths[i].style.display = 'none';
    }
    // Ensure all generated paths exist in the group
    for (let i = existingPaths.length; i < paths.length; i++) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.classList.add('generated-stroke');
      path.classList.add('flow-path-transition');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('fill', 'none');
      
      // Set random width immediately for new paths
      const baseWidth = this.strokeWidth;
      const sr = Math.max(0, Math.min(100, this.strokeRandomness));
      const span = 0.05 + (sr / 100) * 1.45; // 0.05..1.5 span around base
      // Use path index for additional entropy to ensure varied widths across all paths
      const seed = (Math.sin(i * 12.9898) + 1) / 2; // Deterministic but varied per index
      const factor = 1 + (seed - 0.5) * 2 * span; // (1-span)..(1+span)
      const randWidth = Math.max(1, Math.round(baseWidth * factor));
      path.setAttribute('stroke-width', String(randWidth));
      
      // Set initial color immediately for new paths
      // Use frame-based randomness for consistent, controllable variation
      let initialColor: string;
      if (this.gradientMode && gradientColors && pathOrder) {
        // In gradient mode, use the gradient color with randomness added
        const spatialIndex = pathOrder[i];
        const totalPaths = gradientColors.length;
        // spatialIndex is already in range [0, totalPaths-1] from sorting
        const gradientPosition = spatialIndex / Math.max(1, totalPaths - 1);
        const gradientIndex = Math.round(gradientPosition * (gradientColors.length - 1));
        const baseColor = gradientColors[gradientIndex];
        const colorRandomnessImpact = (this.colorRandomness / 100) * 120;
        initialColor = this.randomizeColor(baseColor, colorRandomnessImpact);
      } else if (this.gradientMode) {
        // Fallback: gradient mode but colors not ready yet
        const colorRandomnessImpact = (this.colorRandomness / 100) * 120;
        initialColor = this.randomizeColor(this.flowStrokeColor, colorRandomnessImpact);
      } else {
        // Non-gradient mode - use full randomness from start
        const colorRandomnessImpact = this.colorRandomness * 1.25;
        initialColor = this.randomizeColor(this.flowStrokeColor, colorRandomnessImpact);
      }
      path.setAttribute('stroke', initialColor);
      
      group.appendChild(path);
    }
    // Get all generated paths after ensuring they exist
    const allGeneratedPaths = Array.from(group.querySelectorAll('.generated-stroke')) as SVGPathElement[];
    
    paths.forEach((pathPoints, index) => {
      if (pathPoints.length < 4) return;
      // Get the existing path element for this index
      const pathElement = allGeneratedPaths[index];
      if (!pathElement) return;
      
      // Make sure this path is visible (may have been hidden before)
      pathElement.style.display = '';
      
      // Treat as polyline: M x1 y1 L x2 y2 L x3 y3 ...
      // If incremental update, only append new points to existing path
      if (isIncremental && previousPointCount > 0) {
        const existingD = pathElement.getAttribute('d') || '';
        let newSegments = '';
        // Append only new points (start from previousPointCount * 2)
        for (let i = previousPointCount * 2; i < pathPoints.length; i += 2) {
          const x = pathPoints[i];
          const y = pathPoints[i + 1];
          newSegments += ` L ${x} ${y}`;
        }
        pathElement.setAttribute('d', existingD + newSegments);
      } else {
        // Full path generation (initial or after regeneration)
        let pathData = '';
        for (let i = 0; i < pathPoints.length; i += 2) {
          const x = pathPoints[i];
          const y = pathPoints[i + 1];
          if (i === 0) {
            pathData += `M ${x} ${y}`;
          } else {
            pathData += ` L ${x} ${y}`;
          }
        }
        pathElement.setAttribute('d', pathData);
      }
      
      // Update width with randomness every 500 frames (independent from color updates)
      // Use a stable calculation per frame so all paths get same timestamp
      if (shouldUpdateWidths) {
        const baseWidth = this.strokeWidth;
        const sr = Math.max(0, Math.min(100, this.strokeRandomness));
        const span = 0.05 + (sr / 100) * 1.45;
        
        // Use index-based deterministic variation (no time component)
        const seed = (Math.sin(index * 12.9898) + 1) / 2;
        const factor = 1 + (seed - 0.5) * 2 * span;
        const randWidth = Math.max(1, Math.round(baseWidth * factor));
        pathElement.setAttribute('stroke-width', String(randWidth));
      }
      
      // For each path, update color only on color update frames
      let color: string;
      if (shouldUpdateColors) {
        if (gradientColors && pathOrder) {
          // Use the spatially sorted position (left to right) for gradient
          const spatialIndex = pathOrder[index];
          const totalPaths = gradientColors.length;
          // spatialIndex is already in range [0, totalPaths-1] from sorting
          const gradientPosition = spatialIndex / Math.max(1, totalPaths - 1);
          const gradientIndex = Math.round(gradientPosition * (gradientColors.length - 1));
          
          const baseColor = gradientColors[gradientIndex];
          // Randomness affects gradient visibility: 0% = clear gradient, 100% = heavily randomized (faint)
          const randomnessImpact = (this.colorRandomness / 100) * 120; // 0..120 channel shift
          color = this.randomizeColor(baseColor, randomnessImpact);
        } else {
          // Scaled so 50% slider = what was 13%
          const colorRandomnessImpact = this.colorRandomness * 1.25;
          color = this.randomizeColor(this.flowStrokeColor, colorRandomnessImpact);
        }
        
        // Apply color
        pathElement.setAttribute('stroke', color);
      } else {
        // On non-update frames, only set color if missing (first render)
        const existingColor = pathElement.getAttribute('stroke');
        if (!existingColor) {
          // Apply gradient even on first render if in gradient mode
          if (this.gradientMode && gradientColors && pathOrder) {
            // Use the spatially sorted position (left to right) for gradient
            const spatialIndex = pathOrder[index];
            const totalPaths = gradientColors.length;
            // spatialIndex is already in range [0, totalPaths-1] from sorting
            const gradientPosition = spatialIndex / Math.max(1, totalPaths - 1);
            const gradientIndex = Math.round(gradientPosition * (gradientColors.length - 1));
            
            const baseColor = gradientColors[gradientIndex];
            const randomnessImpact = (this.colorRandomness / 100) * 120;
            color = this.randomizeColor(baseColor, randomnessImpact);
          } else if (this.gradientMode) {
            // Gradient mode but colors not yet generated - use base color
            const seedImpact = 4 + (this.colorRandomness / 100) * 17;
            color = this.randomizeColor(this.flowStrokeColor, seedImpact);
          } else {
            // Non-gradient mode
            const seedImpact = 6 + (this.colorRandomness / 100) * 30;
            color = this.randomizeColor(this.flowStrokeColor, seedImpact);
          }
          pathElement.setAttribute('stroke', color);
        }
      }
    });
  }

  private interpolateColors(colors: string[], steps: number): string[] {
    const result: string[] = [];
    const stepSize = 1 / (steps - 1);
    for (let i = 0; i < steps; i++) {
      const color = this.interpolateColor(colors, i * stepSize);
      result.push(color);
    }
    return result;
  }

  private interpolateColor(colors: string[], factor: number): string {
    const index = Math.floor(factor * (colors.length - 1));
    const color1 = this.hexToRgb(colors[index]);
    const color2 = this.hexToRgb(colors[index + 1]) || color1;
    const ratio = (factor * (colors.length - 1)) - index;

    const r = Math.round(color1.r + (color2.r - color1.r) * ratio);
    const g = Math.round(color1.g + (color2.g - color1.g) * ratio);
    const b = Math.round(color1.b + (color2.b - color1.b) * ratio);

    return this.rgbToHex(r, g, b);
  }

  private interpolateTwoColors(color1: string, color2: string, factor: number): string {
    const rgb1 = this.hexToRgb(color1);
    const rgb2 = this.hexToRgb(color2);
    
    const r = Math.round(rgb1.r + (rgb2.r - rgb1.r) * factor);
    const g = Math.round(rgb1.g + (rgb2.g - rgb1.g) * factor);
    const b = Math.round(rgb1.b + (rgb2.b - rgb1.b) * factor);

    return this.rgbToHex(r, g, b);
  }

  private hexToRgb(hex: string) {
    if (!hex) return { r: 0, g: 0, b: 0 };
    hex = hex.replace('#', '');
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return { r, g, b };
  }

  private rgbToHex(r: number, g: number, b: number): string {
    const hex = (c: number) => c.toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  public resizeAndRedraw(width: number, height: number) {
    // Update SVG viewBox
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    // Optionally reflect width/height attributes for consumers relying on them
    this.svg.setAttribute('width', String(width));
    this.svg.setAttribute('height', String(height));

    // Update memory SVG dimensions
    this.memorySvg.setAttribute('width', String(width));
    this.memorySvg.setAttribute('height', String(height));
    this.memorySvg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    // Resize canvas to match
    this.canvas.width = width;
    this.canvas.height = height;
    // Keep CSS size in sync for layout
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    // Redraw all strokes on the canvas
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    // Clear the canvas
    ctx.clearRect(0, 0, width, height);

    // Redraw each stroke group
    this.drawGroupsToCanvas(ctx, this.strokeGroups, width, height);
  }

  public clearCanvas() {
    // Clear the canvas
    const ctx = this.canvas.getContext('2d');
    if (ctx) {
      const viewBox = this.svg.viewBox.baseVal;
      ctx.clearRect(0, 0, viewBox.width, viewBox.height);
    }
    // Clear all stroke groups from SVG
    this.strokeGroups.forEach(group => {
      if (group.parentNode) {
        group.parentNode.removeChild(group);
      }
    });
    this.strokeGroups = [];
    // Clear memory SVG
    this.memorySvg.innerHTML = '';
    // Reset completed group tracking
    this.completedGroup = null;
    // Clear current path if any
    if (this.currentPath) {
      this.currentPath.remove();
      this.currentPath = null;
    }
    this.currentPoints = [];
  }
}
