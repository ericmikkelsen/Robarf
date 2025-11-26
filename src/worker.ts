// Web Worker for computational tasks
import { instantiate } from '@assemblyscript/loader';

let wasmModule: any = null;

// Seeded random number generator for reproducible results
class SeededRandom {
  private seed: number;
  
  constructor(seed: number = 12345) {
    this.seed = seed;
  }
  
  random(): number {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return this.seed / 233280;
  }
  
  setSeed(seed: number) {
    this.seed = seed;
  }
}

const rng = new SeededRandom();

// Load WASM module
async function loadWasm() {
  try {
    const response = await fetch('/optimized.wasm');
    if (!response.ok) {
      throw new Error(`Failed to fetch WASM: ${response.status}`);
    }
    const bytes = await response.arrayBuffer();
    wasmModule = await instantiate(bytes);
    console.log('WASM module loaded successfully');
    console.log('Available exports:', Object.keys(wasmModule.exports));
    console.log('generateParallelPaths available:', typeof wasmModule.exports.generateParallelPaths);
  } catch (error) {
    console.warn('WASM module not available, falling back to JS implementation:', error);
  }
}

// JavaScript fallback implementations
function generateFlowFieldJS(pathPoints: number[], gridWidth: number, gridHeight: number, cellSize: number): number[] {
  // For now, we'll generate a simple directional field based on path segments
  const result: number[] = [];
  
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const worldX = x * cellSize + cellSize / 2;
      const worldY = y * cellSize + cellSize / 2;
      
      let closestDirection = { x: 0, y: 0 };
      let minDistance = Infinity;
      
      // Find the closest path segment and use its direction
      for (let i = 0; i < pathPoints.length - 2; i += 2) {
        const pathX1 = pathPoints[i];
        const pathY1 = pathPoints[i + 1];
        const pathX2 = pathPoints[i + 2];
        const pathY2 = pathPoints[i + 3];
        
        // Get direction vector of the path segment
        const segmentDx = pathX2 - pathX1;
        const segmentDy = pathY2 - pathY1;
        const segmentLength = Math.sqrt(segmentDx * segmentDx + segmentDy * segmentDy);
        
        if (segmentLength < 1) continue;
        
        // Find closest point on this segment
        const toPointX = worldX - pathX1;
        const toPointY = worldY - pathY1;
        let t = (toPointX * segmentDx + toPointY * segmentDy) / (segmentLength * segmentLength);
        t = Math.max(0, Math.min(1, t));
        
        const closestX = pathX1 + t * segmentDx;
        const closestY = pathY1 + t * segmentDy;
        const distance = Math.sqrt((worldX - closestX) ** 2 + (worldY - closestY) ** 2);
        
        if (distance < minDistance) {
          minDistance = distance;
          // Normalize direction
          closestDirection.x = segmentDx / segmentLength;
          closestDirection.y = segmentDy / segmentLength;
        }
      }
      
      // Apply influence falloff
      const maxInfluence = cellSize * 8;
      const influence = minDistance < maxInfluence ? (maxInfluence - minDistance) / maxInfluence : 0;
      
      result.push(closestDirection.x * influence);
      result.push(closestDirection.y * influence);
    }
  }
  
  return result;
}

/**
 * Generate parallel offset paths from a single input path.
 * Core abstraction for creating flowing lines alongside any path.
 * 
 * @param pathPoints - Flat array of [x, y, x, y, ...] coordinates
 * @param numPaths - Number of parallel paths to generate
 * @param gutter - Base spacing in pixels between paths
 * @param strokeWidth - Stroke width to account for in spacing
 * @param canvasWidth - Canvas width for capping offsets
 * @param canvasHeight - Canvas height for capping offsets
 * @returns Flat array with path coordinates separated by [-1, -1]
 */
function generateParallelPaths(
  pathPoints: number[],
  numPaths: number,
  gutter: number,
  strokeWidth: number,
  canvasWidth: number,
  canvasHeight: number
): number[] {
  const result: number[] = [];
  const numPoints = pathPoints.length / 2;
  if (numPoints < 2) return result;

  // Build array of direction + perpendicular for each point with aggressive smoothing
  const dirs: {dx: number; dy: number; px: number; py: number}[] = [];
  for (let i = 0; i < numPoints; i++) {
    // Use wider window for smoother direction calculation
    const windowSize = Math.min(5, Math.floor(numPoints / 10));
    const ixPrev = Math.max(0, i - windowSize) * 2;
    const ixNext = Math.min(numPoints - 1, i + windowSize) * 2;
    const xPrev = pathPoints[ixPrev];
    const yPrev = pathPoints[ixPrev + 1];
    const xNext = pathPoints[ixNext];
    const yNext = pathPoints[ixNext + 1];
    let dx = xNext - xPrev;
    let dy = yNext - yPrev;
    const len = Math.sqrt(dx*dx + dy*dy) || 1;
    dx /= len; dy /= len;
    // Perpendicular
    const px = -dy;
    const py = dx;
    dirs.push({dx, dy, px, py});
  }

  // Apply smoothing filter to directions for even smoother perpendiculars
  const smoothedDirs: {dx: number; dy: number; px: number; py: number}[] = [];
  for (let i = 0; i < numPoints; i++) {
    let sumDx = 0, sumDy = 0;
    let count = 0;
    const smoothWindow = 3;
    for (let j = Math.max(0, i - smoothWindow); j <= Math.min(numPoints - 1, i + smoothWindow); j++) {
      sumDx += dirs[j].dx;
      sumDy += dirs[j].dy;
      count++;
    }
    const avgDx = sumDx / count;
    const avgDy = sumDy / count;
    const len = Math.sqrt(avgDx*avgDx + avgDy*avgDy) || 1;
    const dx = avgDx / len;
    const dy = avgDy / len;
    smoothedDirs.push({dx, dy, px: -dy, py: dx});
  }

  // Spacing should account for stroke thickness to avoid overlap
  const baseSpacing = Math.max(1, gutter + strokeWidth);
  const maxRadius = 0.45 * Math.min(canvasWidth, canvasHeight); // keep within view ~45%
  
  // Distribute paths across total width but cap to keep visible
  const unclampedTotal = baseSpacing * numPaths;
  const totalWidth = Math.min(unclampedTotal, maxRadius);
  const spacingPerPath = totalWidth / Math.max(1, numPaths);
  
  for (let p = 0; p < numPaths; p++) {
    // Alternate sides and calculate distance based on position in distribution
    const side = (p % 2 === 0) ? 1 : -1;
    const offsetLevel = Math.floor(p / 2) + 1;
    const dist = Math.min(spacingPerPath * offsetLevel, maxRadius);
    
    // Create one complete offset line following the entire path
    for (let i = 0; i < numPoints; i++) {
      const ix = i * 2;
      const x = pathPoints[ix];
      const y = pathPoints[ix + 1];
      const {px, py} = smoothedDirs[i];
      const ox = x + px * dist * side;
      const oy = y + py * dist * side;
      result.push(ox, oy);
    }
    // separator
    result.push(-1, -1);
  }

  return result;
}

function generateFlowPathsJS(
  pathPoints: number[],
  flowField: number[], 
  gridWidth: number, 
  gridHeight: number, 
  cellSize: number, 
  numPaths: number,
  gutter: number,
  strokeWidth: number
): number[] {
  console.log('[worker] generateFlowPathsJS input:', {
    numPoints: pathPoints.length / 2,
    gridWidth,
    gridHeight,
    cellSize,
    numPaths,
    gutter,
    strokeWidth
  });

  const canvasWidth = gridWidth * cellSize;
  const canvasHeight = gridHeight * cellSize;
  
  console.log('[worker] paths config:', {
    numPaths,
    gutter,
    strokeWidth,
    canvasWidth,
    canvasHeight
  });
  
  // Use the abstracted parallel path generator
  const result = generateParallelPaths(
    pathPoints,
    numPaths,
    gutter,
    strokeWidth,
    canvasWidth,
    canvasHeight
  );

  console.log('[worker] generated flat points length:', result.length);
  return result;
}

// Message handler
self.addEventListener('message', async (event) => {
  const { type, data, id } = event.data;
  
  try {
    switch (type) {
      case 'init':
        await loadWasm();
        self.postMessage({ type: 'init-complete', id });
        break;
        
      case 'generateFlowField':
        const { pathPoints, gridWidth, gridHeight, cellSize } = data;
        let flowField: number[];
        
        console.log('Flow field generation - pathPoints:', pathPoints.length, 'grid:', gridWidth, 'x', gridHeight);
        
        if (wasmModule && wasmModule.exports && typeof wasmModule.exports.generateFlowField === 'function') {
          // Use WASM implementation
          console.log('Using WASM for flow field generation');
          const f64Path = new Float64Array(pathPoints);
          let inPtr = (wasmModule.exports.__newArray
            ? wasmModule.exports.__newArray(wasmModule.exports.F64Array_ID, f64Path)
            : null);
          if (inPtr && wasmModule.exports.__pin) inPtr = wasmModule.exports.__pin(inPtr);
          let outPtr = wasmModule.exports.generateFlowField(
            inPtr || f64Path,
            gridWidth,
            gridHeight,
            cellSize
          );
          let pinnedOut = outPtr;
          if (wasmModule.exports.__pin) pinnedOut = wasmModule.exports.__pin(outPtr);
          if (wasmModule.exports.__getFloat64Array) {
            const outArr = wasmModule.exports.__getFloat64Array(pinnedOut);
            flowField = Array.from(outArr);
          } else if (wasmModule.exports.__getArray) {
            flowField = wasmModule.exports.__getArray(pinnedOut) as number[];
          } else {
            console.warn('No typed getter for Float64Array; falling back to JS');
            flowField = generateFlowFieldJS(pathPoints, gridWidth, gridHeight, cellSize);
          }
          if (wasmModule.exports.__pin && wasmModule.exports.__unpin) {
            if (inPtr) wasmModule.exports.__unpin(inPtr);
            wasmModule.exports.__unpin(pinnedOut);
          }
          console.log('WASM flow field result length:', flowField.length);
        } else {
          // Use JavaScript fallback
          console.log('Using JS fallback for flow field generation');
          flowField = generateFlowFieldJS(pathPoints, gridWidth, gridHeight, cellSize);
          console.log('JS flow field result length:', flowField.length);
        }
        
        self.postMessage({ 
          type: 'flowField-result', 
          data: flowField, 
          id 
        });
        break;
        
      case 'generateFlowPaths':
        const { flowField: field, gridWidth: gw, gridHeight: gh, cellSize: cs, numPaths, pathPoints: originalPath, gutter, strokeWidth } = data;
        let paths: number[][];
        
        if (wasmModule && wasmModule.exports && typeof wasmModule.exports.generateParallelPaths === 'function') {
          console.log('Using WASM for parallel paths generation');
          const canvasWidth = gw * cs;
          const canvasHeight = gh * cs;
          
          const f32Points = new Float32Array(originalPath);
          const t0 = performance.now();
          let inputPtr = (wasmModule.exports.__newArray
            ? wasmModule.exports.__newArray(wasmModule.exports.F32Array_ID, f32Points)
            : null);
          // Pin the input array before calling into WASM to prevent GC moving it
          if (inputPtr && wasmModule.exports.__pin) {
            inputPtr = wasmModule.exports.__pin(inputPtr);
          }

          let flatPaths: Float32Array;
          if (inputPtr) {
            const outPtr = wasmModule.exports.generateParallelPaths(
              inputPtr,
              f32Points.length,
              numPaths,
              gutter || 2,
              strokeWidth || 1,
              canvasWidth,
              canvasHeight
            );
            // Pin the returned array while reading to prevent GC aborts
            let pinnedPtr = outPtr;
            if (wasmModule.exports.__pin) {
              pinnedPtr = wasmModule.exports.__pin(outPtr);
            }
            // Prefer typed getter if available to avoid type flags errors
            if (wasmModule.exports.__getFloat32Array) {
              flatPaths = wasmModule.exports.__getFloat32Array(pinnedPtr);
            } else if (wasmModule.exports.__getArray) {
              const arr = wasmModule.exports.__getArray(pinnedPtr) as number[];
              flatPaths = new Float32Array(arr);
            } else {
              console.warn('No __getFloat32Array or __getArray available; falling back to JS');
              flatPaths = new Float32Array(generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1));
            }
            if (wasmModule.exports.__pin && wasmModule.exports.__unpin) {
              // Unpin both input and output pointers after reading
              if (inputPtr) wasmModule.exports.__unpin(inputPtr);
              wasmModule.exports.__unpin(pinnedPtr);
            }
          } else {
            console.warn('AssemblyScript loader helpers not available; falling back to JS');
            flatPaths = new Float32Array(generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1));
          }

          // Convert flat array (with -1,-1 separators) to array of paths
          paths = [];
          let currentPath: number[] = [];
          for (let i = 0; i < flatPaths.length; i += 2) {
            const x = flatPaths[i];
            const y = flatPaths[i + 1];
            if (x === -1 && y === -1) {
              if (currentPath.length >= 4) paths.push(currentPath);
              currentPath = [];
            } else {
              currentPath.push(x, y);
            }
          }
          if (currentPath.length >= 4) paths.push(currentPath);
          const t1 = performance.now();
          console.log(`[worker] WASM parallel paths: ${(t1-t0).toFixed(2)}ms (${paths.length} paths)`);
          if (!paths || paths.length === 0) {
            console.warn('[worker] WASM returned no paths; using JS fallback');
            const flatFallback = generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1);
            paths = [];
            currentPath = [];
            for (let i = 0; i < flatFallback.length; i += 2) {
              const x = flatFallback[i];
              const y = flatFallback[i + 1];
              if (x === -1 && y === -1) {
                if (currentPath.length >= 4) paths.push(currentPath);
                currentPath = [];
              } else {
                currentPath.push(x, y);
              }
            }
            if (currentPath.length >= 4) paths.push(currentPath);
          }
        } else {
          // Use JavaScript fallback
          console.log('Using JS fallback for flow paths generation');
          const t0 = performance.now();
          const flatPaths = generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1);
          const t1 = performance.now();
          console.log(`[worker] JS parallel paths: ${(t1-t0).toFixed(2)}ms`);
          
          // Convert flat array (with -1,-1 separators) to array of paths
          paths = [];
          let currentPath: number[] = [];
          
          for (let i = 0; i < flatPaths.length; i += 2) {
            const x = flatPaths[i];
            const y = flatPaths[i + 1];
            
            // Check for separator
            if (x === -1 && y === -1) {
              if (currentPath.length >= 4) {
                paths.push(currentPath);
              }
              currentPath = [];
            } else {
              currentPath.push(x, y);
            }
          }
          
          // Add last path if any
          if (currentPath.length >= 4) {
            paths.push(currentPath);
          }

          console.log('[worker] deliver paths count:', paths.length);
        }
        
        self.postMessage({ 
          type: 'flowPaths-result', 
          data: paths, 
          id 
        });
        break;
        
      default:
        throw new Error(`Unknown message type: ${type}`);
    }
  } catch (error) {
    self.postMessage({ 
      type: 'error', 
      error: error instanceof Error ? error.message : String(error), 
      id 
    });
  }
});