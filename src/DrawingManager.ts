// SVG Drawing Handler with Enhanced UX
export class DrawingManager {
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
    this.createCursorIndicator();

    // Create in-memory SVG for completed strokes
    this.memorySvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.memorySvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    this.memorySvg.setAttribute('width', this.svg.getAttribute('width') || '800');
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
      fadedGroup.setAttribute('opacity', String(opacity));
      fadedGroup.querySelectorAll('path').forEach((p) => {
        (p as SVGPathElement).setAttribute('opacity', String(opacity));
        (p as SVGPathElement).style.opacity = String(opacity);
      });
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

  // Draw a single SVG group to the canvas, fade out over 0.5s, then remove
  private drawGroupToCanvas(group: SVGGElement) {
    const viewBox = this.svg.viewBox.baseVal;
    // Create a temporary SVG containing only this group
    const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tempSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    tempSvg.setAttribute('width', String(viewBox.width));
    tempSvg.setAttribute('height', String(viewBox.height));
    tempSvg.setAttribute('viewBox', `0 0 ${viewBox.width} ${viewBox.height}`);
    tempSvg.appendChild(group.cloneNode(true));
    // Add background only if desired (optional)
    // const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
    // const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    // bgRect.setAttribute('width', '100%');
    // bgRect.setAttribute('height', '100%');
    // bgRect.setAttribute('fill', bgColor);
    // tempSvg.insertBefore(bgRect, tempSvg.firstChild);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const svgData = new XMLSerializer().serializeToString(tempSvg);
    const img = new window.Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    img.onload = () => {
      ctx.drawImage(img, 0, 0, viewBox.width, viewBox.height);
      URL.revokeObjectURL(svgUrl);
    };
    img.src = svgUrl;
  }

  private smoothPath() {
    if (!this.currentPath || this.currentPoints.length < 3) return;

    let pathData = `M ${this.currentPoints[0].x} ${this.currentPoints[0].y}`;

    for (let i = 1; i < this.currentPoints.length - 1; i++) {
      const current = this.currentPoints[i];
      const next = this.currentPoints[i + 1];
      const controlX = current.x;
      const controlY = current.y;
      const endX = (current.x + next.x) / 2;
      const endY = (current.y + next.y) / 2;

      pathData += ` Q ${controlX} ${controlY} ${endX} ${endY}`;
    }

    // Add final point
    const last = this.currentPoints[this.currentPoints.length - 1];
    pathData += ` T ${last.x} ${last.y}`;

    this.currentPath.setAttribute('d', pathData);
  }

  // Erase functionality removed

  public setStrokeWidth(width: number) {
    this.strokeWidth = width;
    if (this.cursorIndicator) {
      this.cursorIndicator.setAttribute('r', (width / 2).toString());
    }
  }

  public getStrokeWidth(): number {
    return this.strokeWidth;
  }

  public setFlowStrokeColor(color: string) {
    this.flowStrokeColor = color;
  }

  public setColorRandomness(randomness: number) {
    this.colorRandomness = randomness;
  }

  public setStrokeRandomness(randomness: number) {
    this.strokeRandomness = randomness;
  }

  public setGradientMode(enabled: boolean) {
    this.gradientMode = enabled;
  }

  private randomizeColor(baseColor: string, randomness: number): string {
    if (randomness === 0) return baseColor;

    if (randomness === 100) {
      // At 100%, generate completely random colors
      const newR = Math.floor(Math.random() * 255);
      const newG = Math.floor(Math.random() * 255);
      const newB = Math.floor(Math.random() * 255);
      return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
    }

    const hex = baseColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    // Interpolate between base color and random color based on randomness
    const randomR = Math.floor(Math.random() * 255);
    const randomG = Math.floor(Math.random() * 255);
    const randomB = Math.floor(Math.random() * 255);

    const factor = randomness / 100;
    const newR = Math.round(r * (1 - factor) + randomR * factor);
    const newG = Math.round(g * (1 - factor) + randomG * factor);
    const newB = Math.round(b * (1 - factor) + randomB * factor);

    return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
  }

  // Drawing mode removed

  // rasterizeStrokeGroup removed (no longer needed)

  // Resize raster canvas and redraw all previously rasterized groups without distortion
  public resizeAndRedraw(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.clearRect(0, 0, width, height);
    const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
    this.ctx.fillStyle = bgColor;
    this.ctx.fillRect(0, 0, width, height);
    // Optionally, redraw the in-memory SVG to canvas if needed
  }

  // absorbLiveGroupsToRasterized removed (no longer needed)

  // redrawRasterizedToCanvas removed (no longer needed)

  public clearCanvas() {
    this.strokeGroups.forEach(group => group.remove());
    this.strokeGroups = [];
    this.currentPath = null;
    this.currentPoints = [];
    this.isDrawing = false;

    // Clear the in-memory SVG
    while (this.memorySvg.firstChild) {
      this.memorySvg.removeChild(this.memorySvg.firstChild);
    }

    // Clear the raster canvas
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  public getStrokeGroups(): SVGGElement[] {
    return this.strokeGroups.slice();
  }

  public clearGeneratedPathsFromGroup(group: SVGGElement) {
    // Remove all generated-stroke paths, but keep the human-stroke
    const generatedPaths = group.querySelectorAll('.generated-stroke');
    generatedPaths.forEach(path => path.remove());
  }

  public addGeneratedPaths(group: SVGGElement, paths: number[][], shouldUpdateColors: boolean = true) {
    // If no paths were generated (e.g., transient worker issue), keep existing ones intact
    if (!paths || paths.length === 0) {
      return;
    }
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
      // Assign color to human stroke based on center index only when updating colors
      if (shouldUpdateColors) {
        const human = group.querySelector('.human-stroke') as SVGPathElement | null;
        if (human) {
          human.setAttribute('stroke', gradientColors[centerIndex]);
        }
      }
    }

    paths.forEach((pathPoints, index) => {
      if (pathPoints.length < 4) return; // Need at least 2 points (x,y pairs)

      // Reuse existing path element if available, otherwise create new one
      let path: SVGPathElement;
      const isNewPath = index >= existingPaths.length;

      if (!isNewPath) {
        path = existingPaths[index];
      } else {
        path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.classList.add('generated-stroke');
        // Set color immediately on creation
        let colorIndex = index;
        if (this.gradientMode && gradientColors) {
          // Shift index to skip center (human stroke)
          colorIndex = index >= centerIndex ? index + 1 : index;
        }
        const strokeColor = this.gradientMode && gradientColors ? gradientColors[colorIndex] : this.randomizeColor(this.flowStrokeColor, this.colorRandomness);
        path.setAttribute('stroke', strokeColor);
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        path.setAttribute('fill', 'none');

        // Set initial opacity
        const opacity = 0.6 + Math.random() * 0.3;
        path.style.opacity = opacity.toString();

        // Set randomized stroke width on creation
        const randomFactor = 1 + (Math.random() - 0.5) * (this.strokeRandomness / 100) * 4;
        const randomizedWidth = Math.max(0.5, this.strokeWidth * randomFactor);
        path.setAttribute('stroke-width', randomizedWidth.toString());

        group.appendChild(path);
      }

      // Only update colors if requested (for throttling) and not a new path
      if (shouldUpdateColors && !isNewPath) {
        let colorIndex = index;
        if (this.gradientMode && gradientColors) {
          colorIndex = index >= centerIndex ? index + 1 : index;
        }
        const strokeColor = this.gradientMode && gradientColors ? gradientColors[colorIndex] : this.randomizeColor(this.flowStrokeColor, this.colorRandomness);
        path.setAttribute('stroke', strokeColor);

        const randomFactor = 1 + (Math.random() - 0.5) * (this.strokeRandomness / 100) * 4;
        const randomizedWidth = Math.max(0.5, this.strokeWidth * randomFactor);
        path.setAttribute('stroke-width', randomizedWidth.toString());
      }

      // Always update path data
      // Create smooth continuous path using quadratic curves
      const r = (n: number) => Math.round(n);
      let pathData = `M ${r(pathPoints[0])} ${r(pathPoints[1])}`;

      if (pathPoints.length >= 6) {
        // Use smooth quadratic curves
        for (let i = 2; i < pathPoints.length - 2; i += 2) {
          const x = pathPoints[i];
          const y = pathPoints[i + 1];
          const nextX = pathPoints[i + 2];
          const nextY = pathPoints[i + 3];

          // Control point is current point, end at midpoint to next for smooth transition
          const endX = (x + nextX) / 2;
          const endY = (y + nextY) / 2;

          pathData += ` Q ${r(x)} ${r(y)}, ${r(endX)} ${r(endY)}`;
        }

        // Final segment to last point
        const lastX = pathPoints[pathPoints.length - 2];
        const lastY = pathPoints[pathPoints.length - 1];
        pathData += ` T ${r(lastX)} ${r(lastY)}`;
      } else {
        // Simple line for very short paths
        for (let i = 2; i < pathPoints.length; i += 2) {
          pathData += ` L ${r(pathPoints[i])} ${r(pathPoints[i + 1])}`;
        }
      }

      path.setAttribute('d', pathData);
    });

    // Remove excess paths if we have fewer paths now
    for (let i = paths.length; i < existingPaths.length; i++) {
      existingPaths[i].remove();
    }
  }

  private interpolateColors(anchors: string[], steps: number): string[] {
    const hexToRgb = (hex: string) => {
      const r = parseInt(hex.substring(1, 3), 16);
      const g = parseInt(hex.substring(3, 5), 16);
      const b = parseInt(hex.substring(5, 7), 16);
      return { r, g, b };
    };
    const rgbToHex = (r: number, g: number, b: number) => `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;

    const anchorRgbs = anchors.map(hexToRgb);
    const segments = Math.max(1, anchors.length - 1);
    const result: string[] = [];
    for (let i = 0; i < steps; i++) {
      const t = steps <= 1 ? 0 : i / (steps - 1);
      const seg = Math.min(Math.floor(t * segments), segments - 1);
      const segStartT = seg / segments;
      const segEndT = (seg + 1) / segments;
      const localT = segEndT === segStartT ? 0 : (t - segStartT) / (segEndT - segStartT);
      const a = anchorRgbs[seg];
      const b = anchorRgbs[Math.min(seg + 1, anchorRgbs.length - 1)];
      const r = Math.round(a.r + (b.r - a.r) * localT);
      const g = Math.round(a.g + (b.g - a.g) * localT);
      const bC = Math.round(a.b + (b.b - a.b) * localT);
      result.push(rgbToHex(r, g, bC));
    }
    return result;
  }

  private clearPreview() {
    if (this.previewPath) {
      this.previewPath.remove();
      this.previewPath = null;
    }
  }

  public toggleGrid() {
    this.showGrid = !this.showGrid;
    const gridBg = this.svg.querySelector('#grid-background') as SVGRectElement;
    if (gridBg) {
      gridBg.setAttribute('opacity', this.showGrid ? '1' : '0');
    }
  }

  public setShowGrid(show: boolean) {
    this.showGrid = show;
    const gridBg = this.svg.querySelector('#grid-background') as SVGRectElement;
    if (gridBg) {
      gridBg.setAttribute('opacity', show ? '1' : '0');
    }
  }

  private generateExportFilename(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const period = hours >= 12 ? 'pm' : 'am';
    const formattedHours = String((hours % 12) || 12).padStart(2, '0');
    return `robarf-artwork-${year}-${month}-${day}-${formattedHours}-${minutes}${period}.svg`;
  }

  public exportSVG(): string {
    // Clone the in-memory SVG and add background
    const clone = this.memorySvg.cloneNode(true) as SVGSVGElement;
    const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('width', '100%');
    bgRect.setAttribute('height', '100%');
    bgRect.setAttribute('fill', bgColor);
    clone.insertBefore(bgRect, clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  }

  private findAnchorElement(id: string): HTMLAnchorElement | null {
    // 1) Try the main document
    const direct = document.getElementById(id) as HTMLAnchorElement | null;
    if (direct) return direct;

    // 2) Try the drawing-controls shadow root, if present
    const controls = document.querySelector('drawing-controls') as HTMLElement | null;
    if (controls && (controls as any).shadowRoot) {
      const anchorInShadow = (controls as any).shadowRoot.getElementById(id) as HTMLAnchorElement | null;
      if (anchorInShadow) return anchorInShadow;
      const q = (controls as any).shadowRoot.querySelector(`#${id}`) as HTMLAnchorElement | null;
      if (q) return q;
    }

    // 3) As a last resort, try a query selector on the main document
    return document.querySelector(`#${id}`) as HTMLAnchorElement | null;
  }

  private lastPngUrl: string | null = null;

  public async setupExportPngLink(linkId: string): Promise<void> {
    // Revoke previous PNG blob URL if present
    if (this.lastPngUrl) {
      try { URL.revokeObjectURL(this.lastPngUrl); } catch (e) { /* ignore */ }
      this.lastPngUrl = null;
    }

    // Generate PNG from in-memory SVG
    const filename = this.generateExportFilename().replace(/\.svg$/, '.png');
    const rect = this.svg.getBoundingClientRect();
    const pngCanvas = document.createElement('canvas');
    pngCanvas.width = rect.width;
    pngCanvas.height = rect.height;
    const ctx = pngCanvas.getContext('2d');
    if (ctx) {
      // Fill background color first
      const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, rect.width, rect.height);
      // Draw the in-memory SVG as an image
      const svgData = this.exportSVG();
      const img = new window.Image();
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      await new Promise<void>((resolve) => {
        img.onload = () => {
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
          URL.revokeObjectURL(svgUrl);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          resolve();
        };
        img.src = svgUrl;
      });
    }
    // Convert to PNG blob
    const blob: Blob = await new Promise((resolve) => pngCanvas.toBlob(b => resolve(b!), 'image/png'));
    const url = URL.createObjectURL(blob);
    this.lastPngUrl = url;

    // Find the anchor (shadow DOM safe)
    const applyHref = () => {
      const foundLink = this.findAnchorElement(linkId);
      if (foundLink) {
        foundLink.href = url;
        foundLink.download = filename;
        foundLink.onclick = () => {
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
            this.lastPngUrl = null;
          }, 1000);
        };
        return true;
      }
      return false;
    };

    // Retry logic for anchor presence
    const MAX_RETRIES = 8;
    await new Promise<void>((resolve) => {
      const maxTime = Date.now() + (MAX_RETRIES * 50) + 200;
      const checkResolve = () => {
        const ok = applyHref();
        if (ok) return resolve();
        if (Date.now() > maxTime) return resolve();
        setTimeout(checkResolve, 50);
      };
      checkResolve();
    });
  }

  public async setupExportLink(linkId: string): Promise<void> {
    const exportLink = this.findAnchorElement(linkId);
    // Also support a method on the `drawing-controls` component for updating the export href
    const controls = document.querySelector('drawing-controls') as any;
    console.debug('[DrawingManager] setupExportLink: exportLink found?', !!exportLink, 'controls found?', !!controls, 'controls.setExportHref?', !!(controls && typeof controls.setExportHref === 'function'));

    // Revoke previous generated export URL if present to avoid memory leaks
    if (this.lastExportUrl) {
      try {
        URL.revokeObjectURL(this.lastExportUrl);
      } catch (e) {
        // ignore
      }
      this.lastExportUrl = null;
    }

    const svgData = this.exportSVG();
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    this.lastExportUrl = url;

    const filename = this.generateExportFilename();

    // Helper that applies the url to the anchor or the component setter if present
    const applyHref = () => {
      const foundLink = this.findAnchorElement(linkId);
      const controlsNow = document.querySelector('drawing-controls') as any;

      if (controlsNow && typeof controlsNow.setExportHref === 'function') {
        try { controlsNow.setExportHref(url, filename); } catch (e) { /* ignore */ }
      }

      if (foundLink) {
        foundLink.href = url;
        foundLink.download = filename;

        // Revoke the object URL when the link is clicked to free memory
        foundLink.onclick = () => {
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
            this.lastExportUrl = null;
          }, 1000);
        };
        return true;
      }

      return false;
    };

    // If neither the anchor nor the controls setter are available yet, retry for a short while
    const MAX_RETRIES = 8; // ~400ms backoff (50ms intervals)
    let tries = 0;
    const attemptApply = () => {
      tries += 1;
      const ok = applyHref();
      if (!ok && tries < MAX_RETRIES) {
        setTimeout(attemptApply, 50);
        return;
      }
      if (!ok) {
        console.error(`[DrawingManager] Export link with ID '${linkId}' not found and controls does not expose setExportHref() after ${tries} attempts.`);
      }
    };

    // If the custom element is not yet defined, use the platform hook to wait and then attempt to apply
    const controlsTag = 'drawing-controls';
    const isDefined = customElements.get(controlsTag) !== undefined;
    if (!isDefined) {
      customElements.whenDefined(controlsTag).then(() => {
        // Attempt immediately once the element is defined
        attemptApply();
      }).catch(() => {
        // If waiting fails for some reason, still start our retry attempts in case elements are present later
        attemptApply();
      });
    }

    // Kick off an immediate attempt as well (covers the case where the element is already defined)
    await new Promise<void>((resolve) => {
      const maxTime = Date.now() + (MAX_RETRIES * 50) + 200; // a little extra slack
      const checkResolve = () => {
        // If we've applied href or exhausted tries, resolve; otherwise keep waiting
        const ok = applyHref();
        if (ok) return resolve();
        if (Date.now() > maxTime) return resolve();
        // Otherwise try again soon. This keeps the retry loop while letting resolve when done.
        setTimeout(checkResolve, 50);
      };
      // Start resolution process
      checkResolve();
    });
  }

  // Add a helper to update the raster canvas from the in-memory SVG
  private updateRasterCanvasFromMemorySvg() {
    // Use the SVG's viewBox for correct scaling
    const viewBox = this.svg.viewBox.baseVal;
    this.canvas.width = viewBox.width;
    this.canvas.height = viewBox.height;
    // Match in-memory SVG dimensions to viewBox
    this.memorySvg.setAttribute('width', String(viewBox.width));
    this.memorySvg.setAttribute('height', String(viewBox.height));
    this.memorySvg.setAttribute('viewBox', `0 0 ${viewBox.width} ${viewBox.height}`);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    // Fill background color
    const bgColor = this.svg.style.backgroundColor || '#2a1a3d';
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, viewBox.width, viewBox.height);
    // Render in-memory SVG to canvas
    const svgData = this.exportSVG();
    const img = new window.Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    img.onload = () => {
      ctx.clearRect(0, 0, viewBox.width, viewBox.height); // Prevent double fill
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, viewBox.width, viewBox.height);
      ctx.drawImage(img, 0, 0, viewBox.width, viewBox.height);
      URL.revokeObjectURL(svgUrl);
    };
    img.src = svgUrl;
  }
}