// AssemblyScript module: parallel path generation
// Build with: asbuild (optimized.wasm) and serve from /optimized.wasm

// Helpers to expose array IDs for the loader
export const F32Array_ID: i32 = idof<Float32Array>();
export const F64Array_ID: i32 = idof<Float64Array>();

function minF(a: f32, b: f32): f32 { return a < b ? a : b; }
function maxF(a: f32, b: f32): f32 { return a > b ? a : b; }

// Compute smoothed perpendiculars along the path
function computePerps(points: Float32Array): Float32Array {
  const numPoints = points.length / 2;
  const perps = new Float32Array(numPoints * 2);
  const windowSize = <i32>Math.min(5, Math.floor(numPoints / 10));

  for (let i = 0; i < numPoints; i++) {
    const ixPrev = max(0, i - windowSize) * 2;
    const ixNext = min(numPoints - 1, i + windowSize) * 2;
    const xPrev = points[ixPrev];
    const yPrev = points[ixPrev + 1];
    const xNext = points[ixNext];
    const yNext = points[ixNext + 1];

    let dx = xNext - xPrev;
    let dy = yNext - yPrev;
    let len = Mathf.sqrt(dx * dx + dy * dy);
    if (len == 0) len = 1;
    dx /= len; dy /= len;
    // perpendicular = (-dy, dx)
    perps[i * 2] = -dy;
    perps[i * 2 + 1] = dx;
  }

  // Smooth with a small window
  const smoothWindow: i32 = 3;
  const out = new Float32Array(numPoints * 2);
  for (let i = 0; i < numPoints; i++) {
    let sumDx: f32 = 0.0, sumDy: f32 = 0.0;
    let count: i32 = 0;
    for (let j = max(0, i - smoothWindow); j <= min(numPoints - 1, i + smoothWindow); j++) {
      sumDx += perps[j * 2];
      sumDy += perps[j * 2 + 1];
      count++;
    }
    const avgDx: f32 = sumDx / <f32>count;
    const avgDy: f32 = sumDy / <f32>count;
    let len: f32 = <f32>Mathf.sqrt(avgDx * avgDx + avgDy * avgDy);
    if (len == 0) len = 1;
    out[i * 2] = avgDx / len;
    out[i * 2 + 1] = avgDy / len;
  }
  return out;
}

// Exported function: generate parallel offset paths
export function generateParallelPaths(
  pointsPtr: usize,
  pointsLen: i32,
  numPaths: i32,
  gutter: f32,
  strokeWidth: f32,
  canvasWidth: f32,
  canvasHeight: f32
): usize {
  const points = changetype<Float32Array>(pointsPtr);
  const numPoints = pointsLen / 2;
  if (numPoints < 2 || numPaths <= 0) {
    // Return empty Float32Array (return array pointer, not buffer)
    const empty = new Float32Array(0);
    return changetype<usize>(empty);
  }

  const perps = computePerps(points);
  const baseSpacing: f32 = Mathf.max(1.0, gutter + strokeWidth);
  const maxRadius: f32 = <f32>(0.45) * Mathf.min(canvasWidth, canvasHeight);
  const unclampedTotal: f32 = baseSpacing * <f32>numPaths;
  const totalWidth: f32 = Mathf.min(unclampedTotal, maxRadius);
  const spacingPerPath: f32 = totalWidth / Mathf.max(1.0, <f32>numPaths);

  // Flat output with -1,-1 separators
  const outLen = (numPoints + 1) * 2 * numPaths; // rough upper bound
  const result = new Float32Array(outLen);
  let w = 0;

  for (let p = 0; p < numPaths; p++) {
    const side: f32 = (p % 2 == 0) ? 1.0 : -1.0;
    const offsetLevel: f32 = <f32>(p / 2 | 0) + 1.0;
    const dist: f32 = Mathf.min(spacingPerPath * offsetLevel, maxRadius);

    for (let i = 0; i < numPoints; i++) {
      const x = points[i * 2];
      const y = points[i * 2 + 1];
      const px = perps[i * 2];
      const py = perps[i * 2 + 1];
      const ox = x + px * dist * side;
      const oy = y + py * dist * side;
      result[w++] = ox;
      result[w++] = oy;
    }
    // separator
    result[w++] = -1.0;
    result[w++] = -1.0;
  }

  // Return the managed array pointer for loader __getArray
  return changetype<usize>(result);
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