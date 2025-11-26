// SVG Drawing Handler with Enhanced UX
export class DrawingManager {
  private svg: SVGSVGElement;
  private drawingLayer!: SVGGElement;
  private cursorLayer!: SVGGElement;
  private isDrawing = false;
  private currentPath: SVGPathElement | null = null;
  private previewPath: SVGPathElement | null = null;
  private cursorIndicator: SVGCircleElement | null = null;
  private currentPoints: { x: number; y: number }[] = [];
  private strokeGroups: SVGGElement[] = [];
  private strokeWidth = 8;
  private flowStrokeColor = '#ff0000';
  private colorRandomness = 50;
  private strokeRandomness = 50;
  private gradientMode = false;
  // Drawing mode removed; always drawing
  private lastDrawTime = 0;
  private drawingThrottle = 16; // ~60fps
  private showGrid = false;
  private strokeCounter = 0;

  constructor(svgElement: SVGSVGElement) {
    this.svg = svgElement;
    this.setupLayers();
    this.setupEventListeners();
    this.setupViewBox();
    this.createCursorIndicator();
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
    // Create a new group for this stroke
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('stroke-group');
    // Removed drop shadow for cleaner strokes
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

  private finishCurrentStroke() {
    if (!this.currentPath || this.currentPoints.length < 2) return;
    
    // Smooth the final path
    this.smoothPath();
    
    // Dispatch event for stroke completion
    const event = new CustomEvent('stroke-completed', {
      detail: {
        points: this.currentPoints.slice(),
        group: this.strokeGroups[this.strokeGroups.length - 1]
      }
    });
    this.svg.dispatchEvent(event);
    
    this.currentPath = null;
    this.currentPoints = [];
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

  public clearCanvas() {
    this.strokeGroups.forEach(group => group.remove());
    this.strokeGroups = [];
    this.currentPath = null;
    this.currentPoints = [];
    this.isDrawing = false;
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
      console.log('[DrawingManager] No paths to add, keeping existing');
      return;
    }
    console.log(`[DrawingManager] Adding ${paths.length} generated paths, updateColors=${shouldUpdateColors}, flowColor=${this.flowStrokeColor}`);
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
        console.log(`[DrawingManager] Path ${index}: stroke=${strokeColor}, width=${this.strokeWidth}, randomness=${this.colorRandomness}`);
        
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
      console.log(`[DrawingManager] Path ${index} data set: ${pathData.substring(0, 50)}... (${pathPoints.length/2} points)`);
    });
    
    // Remove excess paths if we have fewer paths now
    for (let i = paths.length; i < existingPaths.length; i++) {
      existingPaths[i].remove();
    }
  }

  private interpolateColors(anchors: string[], steps: number): string[] {
    const hexToRgb = (hex: string) => {
      const r = parseInt(hex.substring(1,3), 16);
      const g = parseInt(hex.substring(3,5), 16);
      const b = parseInt(hex.substring(5,7), 16);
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

  public exportSVG(): string {
    const clone = this.svg.cloneNode(true) as SVGSVGElement;
    // Remove cursor and preview layers from export
    const cursorLayer = clone.querySelector('#cursor-layer');
    const previewLayer = clone.querySelector('#preview-layer');
    cursorLayer?.remove();
    previewLayer?.remove();
    return new XMLSerializer().serializeToString(clone);
  }
}