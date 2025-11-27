// PDF export removed: no external dependencies allowed
// SVG Drawing Handler with Enhanced UX
export class DrawingManager {
    /**
     * Returns the SVG string for export (for DrawingControls to use).
     */
    public getSvgString(): string {
      return new XMLSerializer().serializeToString(this.memorySvg);
    }

    /**
     * Returns a PNG Blob of the current drawing (for DrawingControls to use).
     */
    /**
     * Utility: Draws SVG groups to a canvas context.
     */
    private async drawGroupsToCanvas(ctx: CanvasRenderingContext2D, groups: SVGGElement[], width: number, height: number): Promise<void> {
      for (const group of groups) {
        const svgData = new XMLSerializer().serializeToString(group);
        const img = new window.Image();
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml' });
        const svgUrl = URL.createObjectURL(svgBlob);
        await new Promise<void>((resolve) => {
          img.onload = () => {
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(svgUrl);
            resolve();
          };
          img.src = svgUrl;
        });
      }
    }

    public async getPngBlob(): Promise<Blob> {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Failed to create 2D context');
      const viewBox = this.svg.viewBox.baseVal;
      canvas.width = viewBox.width;
      canvas.height = viewBox.height;
      await this.drawGroupsToCanvas(ctx, this.strokeGroups, viewBox.width, viewBox.height);
      return await new Promise<Blob>((resolve) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
        }, 'image/png');
      });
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
  private currentPoints: { x: number; y: number }[] = [];
  private strokeGroups: SVGGElement[] = [];
  // In-memory SVG DOM for completed strokes
  private memorySvg: SVGSVGElement;
  // Track the last completed group to defer removal
  private completedGroup: SVGGElement | null = null;
  private strokeWidth = 8;
  private flowStrokeColor = '#ff0000';
  private colorRandomness = 50;
  private strokeRandomness = 50;
  private gradientMode = false;
  // Drawing mode removed; always drawing
  private lastDrawTime = 0;
  private drawingThrottle = 8 // ~120fps for smoother drawing
  private showGrid = false;
  private strokeCounter = 0;
  // Removed: redrawSeq (no longer needed)
  // Track the last generated blob URL so we can revoke it to avoid leaks
  private lastExportUrl: string | null = null;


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

  private createLayer(id: string): SVGGElement {
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    layer.id = id;
    this.svg.appendChild(layer);
    return layer;
  }

  private createCursorIndicator() {
    this.cursorIndicator = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    this.cursorIndicator.classList.add('cursor-indicator');
    this.cursorIndicator.setAttribute('r', (this.strokeWidth / 2).toString());
    this.cursorIndicator.style.display = 'none';
    this.cursorLayer.appendChild(this.cursorIndicator);
  }

  private updateCursorIndicator(point: { x: number; y: number }) {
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

    // Match background color
    const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
    this.canvas.style.backgroundColor = bgColor;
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
  }

  private getEventPoint(event: MouseEvent | TouchEvent): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    const viewBox = this.svg.viewBox.baseVal;

    let clientX: number, clientY: number;

    // Check for touches property instead of instanceof for better Safari compatibility
    if ('touches' in event && event.touches.length > 0) {
      const touch = event.touches[0];
      clientX = touch.clientX;
      clientY = touch.clientY;
    } else if ('changedTouches' in event && event.changedTouches.length > 0) {
      const touch = event.changedTouches[0];
      clientX = touch.clientX;
      clientY = touch.clientY;
    } else {
      clientX = (event as MouseEvent).clientX;
      clientY = (event as MouseEvent).clientY;
    }

    const x = ((clientX - rect.left) / rect.width) * viewBox.width;
    const y = ((clientY - rect.top) / rect.height) * viewBox.height;

    return { x, y };
  }

  private handleStart(event: MouseEvent) {
    // erase mode removed

    this.isDrawing = true;
    const point = this.getEventPoint(event);
    this.startNewStroke(point);
  }

  private handleTouchStart(event: TouchEvent) {
    event.preventDefault();
    // erase mode removed

    this.isDrawing = true;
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

  private startNewStroke(point: { x: number; y: number }) {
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

  private addPointToCurrentStroke(point: { x: number; y: number }) {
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
        if (group.parentNode) {
          group.parentNode.removeChild(group);
        }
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
    const offscreen = document.createElement('canvas');
    offscreen.width = viewBox.width;
    offscreen.height = viewBox.height;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;
    let opacity = 1;
    const fadeSteps = 30;
    const fadeInterval = 500 / fadeSteps;
    let step = 0;
    const fade = () => {
      const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      tempSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      tempSvg.setAttribute('width', String(viewBox.width));
      tempSvg.setAttribute('height', String(viewBox.height));
      tempSvg.setAttribute('viewBox', `0 0 ${viewBox.width} ${viewBox.height}`);
      const fadedGroup = group.cloneNode(true) as SVGGElement;
      // Fix: ensure child paths are present and opacity is set correctly
      const childPaths = Array.from(group.querySelectorAll('path'));
      if (childPaths.length > 0) {
        fadedGroup.innerHTML = '';
        childPaths.forEach((p) => {
          const clonedPath = p.cloneNode(true) as SVGPathElement;
          // Multiply original opacity by fade opacity
          const origOpacity = parseFloat(clonedPath.getAttribute('opacity') || '1');
          const newOpacity = Math.max(0, Math.min(1, origOpacity * opacity));
          clonedPath.setAttribute('opacity', String(newOpacity));
          clonedPath.style.opacity = String(newOpacity);
          fadedGroup.appendChild(clonedPath);
        });
      }
      fadedGroup.setAttribute('opacity', String(opacity));
      tempSvg.appendChild(fadedGroup);
      const svgData = new XMLSerializer().serializeToString(tempSvg);
      const img = new window.Image();
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      img.onload = () => {
        offCtx.clearRect(0, 0, viewBox.width, viewBox.height);
        offCtx.drawImage(img, 0, 0, viewBox.width, viewBox.height);
        const ctx = this.canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(offscreen, 0, 0);
        }
        URL.revokeObjectURL(svgUrl);
        step++;
        opacity -= 1 / fadeSteps;
        if (step < fadeSteps) {
          setTimeout(fade, fadeInterval);
        } else if (onFadeComplete) {
          onFadeComplete();
        }
      };
      img.src = svgUrl;
    };

    fade();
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

  // Export to PNG Blob
  exportToPngBlob(): Blob {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create 2D context');

    const viewBox = this.svg.viewBox.baseVal;
    canvas.width = viewBox.width;
    canvas.height = viewBox.height;

    // Draw each group onto the canvas
    this.strokeGroups.forEach((group) => {
      const svgData = new XMLSerializer().serializeToString(group);
      const img = new window.Image();
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml' });
      const svgUrl = URL.createObjectURL(svgBlob);
      img.onload = () => {
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(svgUrl);
      };
      img.src = svgUrl;
    });

    // Convert canvas to PNG Blob
    canvas.toBlob((blob) => {
      // handle blob (e.g., save or return via callback)
    }, 'image/png');
    return;
  }

  // Export to JPEG Blob
  exportToJpegBlob(quality: number = 0.92): Blob {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create 2D context');

    const viewBox = this.svg.viewBox.baseVal;
    canvas.width = viewBox.width;
    canvas.height = viewBox.height;

    // Draw each group onto the canvas
    this.strokeGroups.forEach((group) => {
      const svgData = new XMLSerializer().serializeToString(group);
      const img = new window.Image();
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml' });
      const svgUrl = URL.createObjectURL(svgBlob);
      img.onload = () => {
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(svgUrl);
      };
      img.src = svgUrl;
    });

    // Convert canvas to JPEG Blob
    canvas.toBlob((blob) => {
      // handle blob (e.g., save or return via callback)
    }, 'image/jpeg', quality);
    return;
  }

  // PDF export removed: no external dependencies allowed

  public setGradientMode(enabled: boolean) {
    this.gradientMode = enabled;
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

  public getStrokeGroups(): SVGGElement[] {
    return this.strokeGroups.slice();
  }

  // Removed: setupExportLink. DrawingControls should manage export links internally.

  public addGeneratedPaths(group: SVGGElement, paths: number[][], shouldUpdateColors: boolean = true) {
    // Restore: ensure generated paths are appended to the group and not removed prematurely
    if (!paths || paths.length === 0) {
      return;
    }
    // Remove only excess generated paths, not all
    const existingPaths = Array.from(group.querySelectorAll('.generated-stroke')) as SVGPathElement[];
    // Prepare gradient colors if enabled (include human stroke as center)
    let gradientColors: string[] | null = null;
    let centerIndex = 0;
    if (this.gradientMode) {
      const anchorsCount = 3;
      const anchorColors: string[] = [];
      for (let i = 0; i < anchorsCount; i++) {
        anchorColors.push(this.randomizeColor(this.flowStrokeColor, this.colorRandomness));
      }
      const steps = paths.length + 1; // include human path
      gradientColors = this.interpolateColors(anchorColors, steps);
      centerIndex = Math.floor(steps / 2);
      if (shouldUpdateColors) {
        const human = group.querySelector('.human-stroke') as SVGPathElement | null;
        if (human) {
          human.setAttribute('stroke', gradientColors[centerIndex]);
        }
      }
    }
    // Remove only excess generated paths, not all
    for (let i = paths.length; i < existingPaths.length; i++) {
      if (existingPaths[i].parentNode === group) {
        existingPaths[i].remove();
      }
    }
    // Ensure all generated paths are appended to the group
    for (let i = existingPaths.length; i < paths.length; i++) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.classList.add('generated-stroke');
      group.appendChild(path);
    }
    paths.forEach((pathPoints, index) => {
      if (pathPoints.length < 4) return;
      // Treat as polyline: M x1 y1 L x2 y2 L x3 y3 ...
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
      const pathElement = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathElement.setAttribute('d', pathData);
      pathElement.setAttribute('class', 'generated-stroke');
      pathElement.setAttribute('stroke', gradientColors ? gradientColors[index] : this.flowStrokeColor);
      pathElement.setAttribute('stroke-width', this.strokeWidth.toString());
      pathElement.setAttribute('stroke-linecap', 'round');
      pathElement.setAttribute('stroke-linejoin', 'round');
      pathElement.setAttribute('fill', 'none');
      group.appendChild(pathElement);

      if (gradientColors) {
        // Create gradient definition for this path
        const gradId = `grad-${index}`;
        if (!this.svg.querySelector(`#${gradId}`)) {
          const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
          gradient.id = gradId;
          gradient.setAttribute('x1', '0%');
          gradient.setAttribute('y1', '0%');
          gradient.setAttribute('x2', '100%');
          gradient.setAttribute('y2', '100%');

          // Calculate color stops based on path index
          const colorStopCount = 10;
          for (let i = 0; i <= colorStopCount; i++) {
            const colorIndex = Math.floor((i / colorStopCount) * gradientColors.length);
            const color = gradientColors[colorIndex];
            const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
            stop.setAttribute('offset', `${(i / colorStopCount) * 100}%`);
            stop.setAttribute('stop-color', color);
            gradient.appendChild(stop);
          }

          this.svg.appendChild(gradient);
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

    // Update memory SVG dimensions
    this.memorySvg.setAttribute('width', String(width));
    this.memorySvg.setAttribute('height', String(height));
    this.memorySvg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    // Redraw all strokes on the canvas
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    // Clear the canvas
    ctx.clearRect(0, 0, width, height);

    // Redraw each stroke group
    this.drawGroupsToCanvas(ctx, this.strokeGroups, width, height);
  }
}
