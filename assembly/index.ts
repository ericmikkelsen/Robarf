// AssemblyScript module: parallel path generation
// Build with: asbuild (optimized.wasm) and serve from /optimized.wasm

// Helpers to expose array IDs for the loader
export const F32Array_ID: i32 = idof<Float32Array>();
export const F64Array_ID: i32 = idof<Float64Array>();

function minF(a: f32, b: f32): f32 { return a < b ? a : b; }
function maxF(a: f32, b: f32): f32 { return a > b ? a : b; }

// Seeded RNG for deterministic path generation (matching JS implementation)
class SeededRNG {
  private seed: u32;
  
  constructor(seed: u32) {
    this.seed = seed;
  }
  
  // Get deterministic random for a specific path and point index
  forPoint(pathIndex: i32, pointIndex: i32, channel: i32): f32 {
    let h: u32 = this.seed;
    h ^= <u32>pathIndex * 0x85ebca6b;
    h ^= <u32>pointIndex * 0xc2b2ae35;
    h ^= <u32>channel * 0x27d4eb2d;
    h = <u32>Math.imul(<i32>h ^ <i32>(h >>> 15), <i32>h | 1);
    h ^= h + <u32>Math.imul(<i32>h ^ <i32>(h >>> 7), <i32>h | 61);
    return <f32>((h ^ (h >>> 14)) >>> 0) / 4294967296.0;
  }
}

// Compute smoothed directions with mode-specific windowing
function computeSmoothDirections(
  points: Float32Array, 
  pathMode: i32  // 0 = ribbon, 1 = train
): Float32Array {
  const numPoints = points.length / 2;
  const dirs = new Float32Array(numPoints * 4); // dx, dy, px, py per point
  
  // Build array of direction + perpendicular for each point
  for (let i = 0; i < numPoints; i++) {
    let ixPrev: i32, ixCurr: i32;
    
    if (i === 0) {
      // First point: look forward
      ixPrev = 0;
      ixCurr = 2;
    } else {
      // Train mode: look farther back for straighter lines
      // Ribbon mode: look back less for more responsive curves
      const windowSize = pathMode === 1 
        ? <i32>Math.min(12, i)  // Train: longer window
        : <i32>Math.min(8, i);  // Ribbon: shorter window
      ixPrev = max(0, i - windowSize) * 2;
      ixCurr = i * 2;
    }
    
    const xPrev = points[ixPrev];
    const yPrev = points[ixPrev + 1];
    const xCurr = points[ixCurr];
    const yCurr = points[ixCurr + 1];
    let dx = xCurr - xPrev;
    let dy = yCurr - yPrev;
    const len = Mathf.sqrt(dx * dx + dy * dy) || 1.0;
    dx /= len;
    dy /= len;
    
    // Perpendicular
    const px = -dy;
    const py = dx;
    
    dirs[i * 4] = dx;
    dirs[i * 4 + 1] = dy;
    dirs[i * 4 + 2] = px;
    dirs[i * 4 + 3] = py;
  }
  
  // Apply direction smoothing with mode-specific window
  const smoothWindow = pathMode === 1 ? 8 : 6; // Train = 8, Ribbon = 6
  const smoothedDirs = new Float32Array(numPoints * 4);
  
  for (let i = 0; i < numPoints; i++) {
    let sumDx: f32 = 0.0, sumDy: f32 = 0.0;
    let count: i32 = 0;
    
    for (let j = max(0, i - smoothWindow); j <= i; j++) {
      sumDx += dirs[j * 4];
      sumDy += dirs[j * 4 + 1];
      count++;
    }
    
    const avgDx = sumDx / <f32>count;
    const avgDy = sumDy / <f32>count;
    const len = Mathf.sqrt(avgDx * avgDx + avgDy * avgDy) || 1.0;
    
    smoothedDirs[i * 4] = avgDx / len;
    smoothedDirs[i * 4 + 1] = avgDy / len;
    smoothedDirs[i * 4 + 2] = -avgDy / len; // px
    smoothedDirs[i * 4 + 3] = avgDx / len;  // py
  }
  
  return smoothedDirs;
}

// Point decimation for Train mode
function decimatePoints(points: Float32Array, rate: i32): Float32Array {
  const numPoints = points.length / 2;
  const decimated = new Float32Array((numPoints / rate + 1) * 2);
  let w = 0;
  
  for (let i = 0; i < numPoints; i += rate) {
    decimated[w++] = points[i * 2];
    decimated[w++] = points[i * 2 + 1];
  }
  
  const result = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    result[i] = decimated[i];
  }
  
  return result;
}

// Enhanced function: generate parallel offset paths with all features
export function generateParallelPathsV2(
  pointsPtr: usize,
  pointsLen: i32,
  numPaths: i32,
  gutter: f32,
  strokeWidth: f32,
  canvasWidth: f32,
  canvasHeight: f32,
  strokeRandomness: f32,
  seed: u32,
  pathMode: i32,  // 0 = ribbon, 1 = train
  pressurePtr: usize,
  pressureLen: i32
): usize {
  let points = changetype<Float32Array>(pointsPtr);
  let numPoints = pointsLen / 2;
  
  if (numPoints < 2 || numPaths <= 0) {
    const empty = new Float32Array(0);
    return changetype<usize>(empty);
  }
  
  // Train mode: adaptive decimation based on movement speed
  if (pathMode === 1 && numPoints >= 2) {
    let totalDistance: f32 = 0.0;
    for (let i = 1; i < numPoints; i++) {
      const dx = points[i * 2] - points[(i - 1) * 2];
      const dy = points[i * 2 + 1] - points[(i - 1) * 2 + 1];
      totalDistance += Mathf.sqrt(dx * dx + dy * dy);
    }
    const avgSpacing = totalDistance / <f32>numPoints;
    
    // Adaptive decimation rate - only decimate if we have enough points
    if (numPoints > 6) {
      const decimationRate = avgSpacing < 2.0 ? 4 : avgSpacing < 4.0 ? 3 : 2;
      points = decimatePoints(points, decimationRate);
      numPoints = points.length / 2;
    }
  }
  
  if (numPoints < 2) {
    const empty = new Float32Array(0);
    return changetype<usize>(empty);
  }
  
  const smoothedDirs = computeSmoothDirections(points, pathMode);
  const rng = new SeededRNG(seed);
  
  // Spacing calculation
  const baseSpacing = Mathf.max(1.0, (gutter + strokeWidth) * 1.0);
  const totalWidth = baseSpacing * <f32>numPaths;
  const spacingPerPath = totalWidth / Mathf.max(1.0, <f32>numPaths);
  
  // Pressure values (optional)
  const hasPressure = pressureLen > 0;
  const pressureValues = hasPressure ? changetype<Float32Array>(pressurePtr) : new Float32Array(0);
  
  // Jitter config (Train mode: no jitter; Ribbon mode: full jitter)
  const randomnessFactor = strokeRandomness / 100.0;
  const baseJitter = gutter * 0.8 + strokeWidth * 0.5;
  const jitterAmp = pathMode === 1 ? 0.0 : Mathf.min(8.0, baseJitter) * randomnessFactor * 2.0;
  const tangentAmp = jitterAmp * 0.6;
  
  // Output buffer (rough upper bound)
  const outLen = (numPoints + 1) * 2 * numPaths;
  const result = new Float32Array(outLen);
  let w = 0;
  
  for (let p = 0; p < numPaths; p++) {
    let side: f32, dist: f32;
    
    if (pathMode === 1) {
      // Train mode: perfectly even spacing
      const centeredP = <f32>p - (<f32>numPaths - 1.0) / 2.0;
      const signedDist = centeredP * spacingPerPath;
      side = signedDist < 0.0 ? -1.0 : 1.0;
      dist = Mathf.abs(signedDist);
    } else {
      // Ribbon mode: linear signed with randomness
      const centeredP = <f32>p - (<f32>numPaths - 1.0) / 2.0;
      const signedBaseDist = centeredP * spacingPerPath;
      const randomVariation = (rng.forPoint(p, 0, 2) - 0.5) * 0.6 * spacingPerPath;
      const signedDist = signedBaseDist + randomVariation;
      side = signedDist < 0.0 ? -1.0 : 1.0;
      dist = Mathf.abs(signedDist);
    }
    
    // Build raw offset points
    const rawPoints = new Float32Array(numPoints * 2);
    
    for (let i = 0; i < numPoints; i++) {
      const x = points[i * 2];
      const y = points[i * 2 + 1];
      const dx = smoothedDirs[i * 4];
      const dy = smoothedDirs[i * 4 + 1];
      const px = smoothedDirs[i * 4 + 2];
      const py = smoothedDirs[i * 4 + 3];
      
      // Pressure multiplier
      let pressureMultiplier: f32 = 1.0;
      if (hasPressure && i < pressureLen) {
        const pressure = pressureValues[i];
        const expPressure = pressure * pressure;
        pressureMultiplier = 0.02 + expPressure * 1.98;
      }
      
      // Curvature modulation (Ribbon mode only)
      let curvatureMod: f32 = 1.0;
      if (pathMode === 0 && i > 0) {
        const prevDx = smoothedDirs[(i - 1) * 4];
        const prevDy = smoothedDirs[(i - 1) * 4 + 1];
        const cross = prevDx * dy - prevDy * dx;
        const turnFactor = side * cross;
        
        if (turnFactor > 0.0) {
          // Inside turn: compress
          curvatureMod = Mathf.max(0.1, 1.0 - Mathf.abs(cross) * 3.5);
        } else {
          // Outside turn: expand
          curvatureMod = Mathf.min(1.8, 1.0 + Mathf.abs(cross) * 0.8);
        }
      }
      
      const pressureDist = dist * pressureMultiplier * curvatureMod;
      
      // Per-point jitter
      const jx = (rng.forPoint(p, i, 0) - 0.5) * 2.0 * jitterAmp;
      const tx = (rng.forPoint(p, i, 1) - 0.5) * 2.0 * tangentAmp;
      const ox: f32 = <f32>(x + px * (pressureDist * side + jx) + dx * tx);
      const oy: f32 = <f32>(y + py * (pressureDist * side + jx) + dy * tx);
      
      rawPoints[i * 2] = ox;
      rawPoints[i * 2 + 1] = oy;
    }
    
    // Apply smoothing (Ribbon only)
    const smoothWindow = pathMode === 1 ? 0 : 5;
    
    if (smoothWindow > 0) {
      for (let i = 0; i < numPoints; i++) {
        let sumX: f32 = 0.0, sumY: f32 = 0.0;
        let count: i32 = 0;
        
        for (let j = max(0, i - smoothWindow); j <= i; j++) {
          sumX += rawPoints[j * 2];
          sumY += rawPoints[j * 2 + 1];
          count++;
        }
        
        result[w++] = sumX / <f32>count;
        result[w++] = sumY / <f32>count;
      }
    } else {
      // No smoothing for Train
      for (let i = 0; i < numPoints; i++) {
        result[w++] = rawPoints[i * 2];
        result[w++] = rawPoints[i * 2 + 1];
      }
    }
    
    // Separator
    result[w++] = -1.0;
    result[w++] = -1.0;
  }
  
  // Trim result to actual size
  const finalResult = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    finalResult[i] = result[i];
  }
  
  return changetype<usize>(finalResult);
}

// Legacy function for backward compatibility
export function generateParallelPaths(
  pointsPtr: usize,
  pointsLen: i32,
  numPaths: i32,
  gutter: f32,
  strokeWidth: f32,
  canvasWidth: f32,
  canvasHeight: f32
): usize {
  // Call V2 with default parameters (Ribbon mode, no pressure, default randomness)
  // Use a simple seed based on pointsLen to avoid Date dependency
  const simpleSeed: u32 = <u32>(pointsLen * 12345 + numPaths * 67890);
  return generateParallelPathsV2(
    pointsPtr,
    pointsLen,
    numPaths,
    gutter,
    strokeWidth,
    canvasWidth,
    canvasHeight,
    50.0,  // default strokeRandomness
    simpleSeed,
    0,     // ribbon mode
    0,     // no pressure
    0
  );
}

// Flow field computation functions

// Vector utility functions (not exported as class since WASM doesn't support class exports)
function vectorLength(x: f64, y: f64): f64 {
  return Math.sqrt(x * x + y * y);
}

function vectorNormalize(x: f64, y: f64): Float64Array {
  const length = vectorLength(x, y);
  if (length === 0) return new Float64Array([0, 0]);
  return new Float64Array([x / length, y / length]);
}

// Generate flow field based on input path
export function generateFlowField(
  pathPoints: Float64Array, 
  gridWidth: i32, 
  gridHeight: i32, 
  cellSize: f64
): Float64Array {
  const result = new Float64Array(gridWidth * gridHeight * 2);
  
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const worldX = x * cellSize + cellSize / 2;
      const worldY = y * cellSize + cellSize / 2;
      
      let totalInfluenceX: f64 = 0;
      let totalInfluenceY: f64 = 0;
      let totalWeight: f64 = 0;
      
      // Calculate influence from path segments
      for (let i = 0; i < pathPoints.length - 2; i += 2) {
        const pathX1 = pathPoints[i];
        const pathY1 = pathPoints[i + 1];
        const pathX2 = pathPoints[i + 2];
        const pathY2 = pathPoints[i + 3];
        
        // Get direction vector of the path segment (this is what we want to flow parallel to)
        const segmentDx = pathX2 - pathX1;
        const segmentDy = pathY2 - pathY1;
        const segmentLength = Math.sqrt(segmentDx * segmentDx + segmentDy * segmentDy);
        
        if (segmentLength < 1) continue; // Skip very short segments
        
        // Normalize segment direction - this becomes our flow direction
        const flowDirX = segmentDx / segmentLength;
        const flowDirY = segmentDy / segmentLength;
        
        // Find closest point on the line segment to our grid point
        const toPointX = worldX - pathX1;
        const toPointY = worldY - pathY1;
        
        // Project onto the segment
        let t = (toPointX * segmentDx + toPointY * segmentDy) / (segmentLength * segmentLength);
        t = Math.max(0, Math.min(1, t)); // Clamp to segment
        
        const closestX = pathX1 + t * segmentDx;
        const closestY = pathY1 + t * segmentDy;
        
        // Distance from grid point to closest point on segment
        const dx = worldX - closestX;
        const dy = worldY - closestY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Larger influence radius for better coverage
        const influenceRadius = cellSize * 6;
        
        if (distance < influenceRadius) {
          // Smoother weight falloff
          const normalizedDistance = distance / influenceRadius;
          const weight = Math.pow(1 - normalizedDistance, 2); // Quadratic falloff
          totalWeight += weight;
          
          // Flow direction is parallel to the path segment
          totalInfluenceX += flowDirX * weight;
          totalInfluenceY += flowDirY * weight;
        }
      }
      
      if (totalWeight > 0) {
        totalInfluenceX /= totalWeight;
        totalInfluenceY /= totalWeight;
        
        // Normalize final direction
        const length = Math.sqrt(totalInfluenceX * totalInfluenceX + totalInfluenceY * totalInfluenceY);
        if (length > 0) {
          totalInfluenceX /= length;
          totalInfluenceY /= length;
        }
      }
      
      const index = (y * gridWidth + x) * 2;
      result[index] = totalInfluenceX;
      result[index + 1] = totalInfluenceY;
    }
  }
  
  return result;
}

// Generate flowing paths based on flow field
export function generateFlowPaths(
  flowField: Float64Array,
  gridWidth: i32,
  gridHeight: i32,
  cellSize: f64,
  numPaths: i32,
  pathLength: i32
): Float64Array {
  // Basic validation - less strict
  if (gridWidth <= 0 || gridHeight <= 0 || cellSize <= 0 || numPaths <= 0 || pathLength <= 0) {
    return new Float64Array(0);
  }
  
  const expectedFieldSize = gridWidth * gridHeight * 2;
  if (flowField.length < expectedFieldSize) {
    return new Float64Array(0);
  }
  
  // Simpler approach: use fixed-size paths for now to debug
  const totalResultSize = numPaths * pathLength * 2;
  const result = new Float64Array(totalResultSize);
  let resultIndex = 0;
  
  for (let pathIndex = 0; pathIndex < numPaths; pathIndex++) {
    // Start particles randomly but prefer areas with flow
    let x: f64 = Math.random() * (gridWidth * cellSize);
    let y: f64 = Math.random() * (gridHeight * cellSize);
    
    // Try to find a better starting position
    for (let attempt = 0; attempt < 10; attempt++) {
      const testX = Math.random() * (gridWidth * cellSize);
      const testY = Math.random() * (gridHeight * cellSize);
      
      const gridX = Math.floor(testX / cellSize) as i32;
      const gridY = Math.floor(testY / cellSize) as i32;
      
      if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
        const fieldIndex = (gridY * gridWidth + gridX) * 2;
        
        if (fieldIndex + 1 < flowField.length) {
          const flowX = flowField[fieldIndex];
          const flowY = flowField[fieldIndex + 1];
          const flowMagnitude = Math.sqrt(flowX * flowX + flowY * flowY);
          
          if (flowMagnitude > 0.02) {
            x = testX;
            y = testY;
            break;
          }
        }
      }
    }
    
    // Add some velocity for smoother movement
    let velocityX: f64 = 0;
    let velocityY: f64 = 0;
    const damping: f64 = 0.85; // Less damping for more responsive flow following
    const maxSpeed: f64 = cellSize * 1.2; // Slightly larger steps
    
    for (let step = 0; step < pathLength; step++) {
      // Store current position
      if (resultIndex + 1 < result.length) {
        result[resultIndex++] = x;
        result[resultIndex++] = y;
      } else {
        break; // Prevent overflow
      }
      
      // Sample flow field at current position
      const gridX = Math.floor(x / cellSize) as i32;
      const gridY = Math.floor(y / cellSize) as i32;
      
      if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
        const fieldIndex = (gridY * gridWidth + gridX) * 2;
        
        // Bounds check for flow field access
        if (fieldIndex + 1 < flowField.length) {
          const flowX = flowField[fieldIndex];
          const flowY = flowField[fieldIndex + 1];
          
          // Much more lenient flow check - only stop if there's absolutely no flow
          const flowMagnitude = Math.sqrt(flowX * flowX + flowY * flowY);
          if (flowMagnitude < 0.001) {
            break; // Stop if we're in an area with no flow
          }
          
          // Apply flow direction with momentum
          velocityX = velocityX * damping + flowX * (1 - damping);
          velocityY = velocityY * damping + flowY * (1 - damping);
          
          // Normalize velocity and apply max speed
          const speed = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
          if (speed > 0) {
            const normalizedVelX = velocityX / speed;
            const normalizedVelY = velocityY / speed;
            const stepSize = Math.min(speed, maxSpeed);
            
            x += normalizedVelX * stepSize;
            y += normalizedVelY * stepSize;
          }
        } else {
          break; // Flow field index out of bounds
        }
      } else {
        break; // Out of bounds
      }
      
      // Stop if we've moved outside the canvas
      if (x < 0 || x > gridWidth * cellSize || y < 0 || y > gridHeight * cellSize) {
        break;
      }
    }
  }
  
  return result;
}

// Resample and smooth a path to a target number of points
export function resampleAndSmooth(
  pointsPtr: usize,
  pointsLen: i32,
  targetCount: i32,
  smoothWindow: i32
): usize {
  const points = changetype<Float32Array>(pointsPtr);
  const n = pointsLen / 2;
  if (n < 2 || targetCount <= 2) {
    const empty = new Float32Array(0);
    return changetype<usize>(empty);
  }
  const cum = new Float32Array(n);
  let total: f32 = 0.0;
  cum[0] = 0.0;
  for (let i = 1; i < n; i++) {
    const x0 = points[(i - 1) * 2];
    const y0 = points[(i - 1) * 2 + 1];
    const x1 = points[i * 2];
    const y1 = points[i * 2 + 1];
    const dx: f32 = <f32>(x1 - x0);
    const dy: f32 = <f32>(y1 - y0);
    const d: f32 = <f32>Mathf.sqrt(dx * dx + dy * dy);
    total += d;
    cum[i] = total;
  }
  const out = new Float32Array(targetCount * 2);
  for (let k = 0; k < targetCount; k++) {
    const tDist: f32 = (<f32>k) * (total / <f32>(targetCount - 1));
    let idx = 0;
    while (idx < n - 1 && cum[idx + 1] < tDist) idx++;
    const segStart = cum[idx];
    const segLen = cum[idx + 1] - segStart;
    const alpha: f32 = segLen > 0.0 ? (tDist - segStart) / segLen : 0.0;
    const x0 = points[idx * 2];
    const y0 = points[idx * 2 + 1];
    const x1 = points[(idx + 1) * 2];
    const y1 = points[(idx + 1) * 2 + 1];
    const rx: f32 = <f32>(x0 + (x1 - x0) * alpha);
    const ry: f32 = <f32>(y0 + (y1 - y0) * alpha);
    out[k * 2] = rx;
    out[k * 2 + 1] = ry;
  }
  const win = smoothWindow > 0 ? smoothWindow : 1;
  const sm = new Float32Array(targetCount * 2);
  for (let i = 0; i < targetCount; i++) {
    let sx: f32 = 0.0, sy: f32 = 0.0;
    let cnt: i32 = 0;
    const a = max(0, i - win);
    const b = min(targetCount - 1, i + win);
    for (let j = a; j <= b; j++) {
      sx += out[j * 2];
      sy += out[j * 2 + 1];
      cnt++;
    }
    sm[i * 2] = sx / <f32>cnt;
    sm[i * 2 + 1] = sy / <f32>cnt;
  }
  return changetype<usize>(sm);
}