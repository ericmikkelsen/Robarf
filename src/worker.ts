// Web Worker for computational tasks
import { instantiate } from '@assemblyscript/loader';

const DEBUG = true; // Enable debug logging for pressure

let wasmModule: any = null;

// Seeded random number generator for deterministic path generation
// This ensures the same stroke produces the same geometry across frames
class SeededRNG {
  private seed: number;
  
  constructor(seed: number) {
    this.seed = seed;
  }
  
  // Simple mulberry32 PRNG
  next(): number {
    let t = this.seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  
  // Get deterministic random for a specific path and point index
  // This produces the same value for the same (pathIndex, pointIndex) pair
  forPoint(pathIndex: number, pointIndex: number, channel: number = 0): number {
    // Hash combining path index, point index, and channel
    let h = this.seed;
    h ^= pathIndex * 0x85ebca6b;
    h ^= pointIndex * 0xc2b2ae35;
    h ^= channel * 0x27d4eb2d;
    h = Math.imul(h ^ h >>> 15, h | 1);
    h ^= h + Math.imul(h ^ h >>> 7, h | 61);
    return ((h ^ h >>> 14) >>> 0) / 4294967296;
  }
}

let currentRNG: SeededRNG | null = null;

// Load WASM module
async function loadWasm() {
  try {
    const response = await fetch(new URL('/optimized.wasm', location.href));
    if (!response.ok) {
      throw new Error(`Failed to fetch WASM: ${response.status}`);
    }
    const bytes = await response.arrayBuffer();
    wasmModule = await instantiate(bytes);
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
 * @param pressureValues - Optional array of pressure values (0-1) per point
 * @returns Flat array with path coordinates separated by [-1, -1]
 */
function generateParallelPaths(
  pathPoints: number[],
  numPaths: number,
  gutter: number,
  strokeWidth: number,
  canvasWidth: number,
  canvasHeight: number,
  rng: SeededRNG,
  strokeRandomness: number = 50,
  pressureValues?: number[],
  pathMode: string = 'ribbon'
): number[] {
  const result: number[] = [];
  let workingPoints = pathPoints;
  
  // For Train mode, reduce point density to eliminate squiggle
  // Detect slow movement and increase decimation to remove more squiggle
  if (pathMode === 'train' && pathPoints.length >= 4) {
    // Calculate average point spacing to detect slow drawing
    let totalDistance = 0;
    for (let i = 2; i < pathPoints.length; i += 2) {
      const dx = pathPoints[i] - pathPoints[i - 2];
      const dy = pathPoints[i + 1] - pathPoints[i - 1];
      totalDistance += Math.sqrt(dx * dx + dy * dy);
    }
    const avgSpacing = totalDistance / (pathPoints.length / 2);
    
    // Adaptive decimation: slower movement = more decimation
    const decimationRate = avgSpacing < 2 ? 4 : avgSpacing < 4 ? 3 : 2;
    
    const decimatedPoints: number[] = [];
    for (let i = 0; i < pathPoints.length; i += decimationRate * 2) {
      decimatedPoints.push(pathPoints[i], pathPoints[i + 1]);
    }
    workingPoints = decimatedPoints;
  }
  
  const numPoints = workingPoints.length / 2;
  if (numPoints < 2) return result;

  // Build array of direction + perpendicular for each point
  // Use CAUSAL smoothing only (look backward, not forward) so adding new points
  // doesn't change the direction of existing points
  const dirs: {dx: number; dy: number; px: number; py: number}[] = [];
  for (let i = 0; i < numPoints; i++) {
    // Only look backward to maintain stability as path grows
    // EXCEPTION: For the first point, we must look forward to get a valid direction
    let ixPrev, ixCurr;
    
    if (i === 0) {
      ixPrev = 0;
      ixCurr = 2; // Look at next point
    } else {
      // Train mode: look farther back for straighter lines
      // Ribbon mode: look back less for more responsive curves
      const windowSize = pathMode === 'train' 
        ? Math.min(12, i)  // Longer window = straighter lines
        : Math.min(8, i);  // Shorter window = more responsive
      ixPrev = Math.max(0, i - windowSize) * 2;
      ixCurr = i * 2;
    }

    const xPrev = workingPoints[ixPrev];
    const yPrev = workingPoints[ixPrev + 1];
    const xCurr = workingPoints[ixCurr];
    const yCurr = workingPoints[ixCurr + 1];
    let dx = xCurr - xPrev;
    let dy = yCurr - yPrev;
    const len = Math.sqrt(dx*dx + dy*dy) || 1;
    dx /= len; dy /= len;
    // Perpendicular
    const px = -dy;
    const py = dx;
    dirs.push({dx, dy, px, py});
  }

  // Apply causal smoothing filter (only look backward)
  // Train mode: more aggressive smoothing for straighter lines
  // Ribbon mode: moderate smoothing for organic curves
  const smoothedDirs: {dx: number; dy: number; px: number; py: number}[] = [];
  const dirSmoothWindow = pathMode === 'train' ? 8 : 6;
  
  for (let i = 0; i < numPoints; i++) {
    let sumDx = 0, sumDy = 0;
    let count = 0;
    // Only look backward for causal smoothing
    for (let j = Math.max(0, i - dirSmoothWindow); j <= i; j++) {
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

  // Spacing accounts for stroke thickness; increase base slightly to start paths farther apart
  const baseSpacing = Math.max(1, (gutter + strokeWidth) * 1.0);
  
  // Distribute paths across total width (no cap - let presets control width)
  const totalWidth = baseSpacing * numPaths;
  const spacingPerPath = totalWidth / Math.max(1, numPaths);
  
  for (let p = 0; p < numPaths; p++) {
    let side: number, dist: number;
    
    if (pathMode === 'train') {
      // Train mode: evenly spaced parallel lines like a rake
      // Each path is at a fixed offset from center, no randomness in spacing
      const centeredP = p - (numPaths - 1) / 2;
      const signedDist = centeredP * spacingPerPath;
      side = signedDist < 0 ? -1 : 1;
      dist = Math.abs(signedDist);
    } else {
      // Ribbon mode: use linear signed distribution with some randomness for organic flow
      const centeredP = p - (numPaths - 1) / 2;
      const signedBaseDist = centeredP * spacingPerPath;
      const randomVariation = (rng.forPoint(p, 0, 2) - 0.5) * 0.6 * spacingPerPath;
      const signedDist = signedBaseDist + randomVariation;
      side = signedDist < 0 ? -1 : 1;
      dist = Math.abs(signedDist);
    }

    // Path-local jitter config - scale by strokeRandomness (0-100)
    // Train mode: no jitter for mechanical rake-like behavior
    // Ribbon mode: full jitter for organic flow
    const randomnessFactor = strokeRandomness / 100; // 0.0 to 1.0
    const baseJitter = gutter * 0.8 + strokeWidth * 0.5;
    const jitterAmp = pathMode === 'train' ? 0 : Math.min(8, baseJitter) * randomnessFactor * 2; // 0x to 2x range
    const tangentAmp = jitterAmp * 0.6; // tangential jitter

    // Build raw offset points first
    const rawPoints: number[] = [];
    
    // Create one complete offset line following the entire path with jitter
    for (let i = 0; i < numPoints; i++) {
      const ix = i * 2;
      const x = workingPoints[ix];
      const y = workingPoints[ix + 1];
      const {dx, dy, px, py} = smoothedDirs[i];
      
      // Get pressure for this point (default 0.5 = normal)
      // If pressureValues is not provided, we assume constant spacing (multiplier 1.0)
      let pressureMultiplier = 1.0;
      
      if (pressureValues) {
        const pressure = pressureValues[i] ?? 0.5;
        // Pressure modifies offset: high pressure = larger offset (paths spread wider)
        // low pressure = smaller offset (paths bunch together)
        // Use exponential curve: light touch stays very tight, heavy pressure expands to max
        // pressure^2 gives a steeper curve at low end
        const expPressure = pressure * pressure;
        // Map to multiplier 0.02-2.0 (low pressure = very tight, high = wide)
        pressureMultiplier = 0.02 + expPressure * 1.98;
      }
      
      // Calculate curvature for dynamic offset (only for 'ribbon' mode)
      // Train mode: constant width on all turns
      // Ribbon mode: paths compress on inside turns, expand on outside for organic flow
      let curvatureMod = 1.0;
      if (pathMode === 'ribbon' && i > 0) {
        const prev = smoothedDirs[i-1];
        // Cross product of prev dir and current dir (z-component)
        const cross = prev.dx * dy - prev.dy * dx;
        
        // side * cross > 0 means inside turn
        const turnFactor = side * cross;
        
        if (turnFactor > 0) {
          // Inside turn: compress the offset significantly
          // The sharper the turn, the more we pull it in
          curvatureMod = Math.max(0.1, 1.0 - Math.abs(cross) * 3.5);
        } else {
          // Outside turn: expand the offset for natural flow
          // This makes the outside paths fan out on turns
          curvatureMod = Math.min(1.8, 1.0 + Math.abs(cross) * 0.8);
        }
      }

      const pressureDist = dist * pressureMultiplier * curvatureMod;
      
      // Per-point jitter using position-based randomness (deterministic per point)
      const jx = (rng.forPoint(p, i, 0) - 0.5) * 2 * jitterAmp;      // perpendicular jitter scalar
      const tx = (rng.forPoint(p, i, 1) - 0.5) * 2 * tangentAmp;     // tangential jitter scalar
      const ox = x + px * (pressureDist * side + jx) + dx * tx;
      const oy = y + py * (pressureDist * side + jx) + dy * tx;
      rawPoints.push(ox, oy);
    }
    
    // Apply causal smoothing pass (only look backward so new points don't affect old ones)
    // Skip smoothing for Train mode to maintain consistent width
    const smoothWindow = pathMode === 'train' ? 0 : 5;
    const smoothedPoints: number[] = [];
    const rawNumPoints = rawPoints.length / 2;
    
    if (smoothWindow > 0) {
      // Apply smoothing for Ribbon mode
      for (let i = 0; i < rawNumPoints; i++) {
        let sumX = 0, sumY = 0, count = 0;
        // Only look backward for causal smoothing
        for (let j = Math.max(0, i - smoothWindow); j <= i; j++) {
          sumX += rawPoints[j * 2];
          sumY += rawPoints[j * 2 + 1];
          count++;
        }
        smoothedPoints.push(sumX / count, sumY / count);
      }
    } else {
      // No smoothing for Train mode - use raw points
      for (let i = 0; i < rawNumPoints; i++) {
        smoothedPoints.push(rawPoints[i * 2], rawPoints[i * 2 + 1]);
      }
    }
    
    // Add smoothed points to result
    for (let i = 0; i < smoothedPoints.length; i++) {
      result.push(smoothedPoints[i]);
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
  strokeWidth: number,
  strokeRandomness: number = 50,
  pressureValues?: number[],
  pathMode: string = 'ribbon'
): number[] {
  // touch flowField to avoid unused parameter errors when WASM path doesn't need it
  if (flowField) {
    // no-op: presence check
  }
  const canvasWidth = gridWidth * cellSize;
  const canvasHeight = gridHeight * cellSize;
  
  if (DEBUG) console.log('[worker] paths config:', {
    numPaths,
    gutter,
    strokeWidth,
    canvasWidth,
    canvasHeight,
    pathMode,
    hasPressure: !!pressureValues,
    pressureSample: pressureValues ? pressureValues.slice(0, 5) : null
  });
  
  // Create seeded RNG based on first point of path for deterministic geometry
  // This ensures the same stroke produces the same jitter across frames
  const seed = pathPoints.length >= 2 
    ? Math.floor(pathPoints[0] * 1000 + pathPoints[1] * 7919)
    : 12345;
  const rng = new SeededRNG(seed);
  
  // Use the abstracted parallel path generator
  const result = generateParallelPaths(
    pathPoints,
    numPaths,
    gutter,
    strokeWidth,
    canvasWidth,
    canvasHeight,
    rng,
    strokeRandomness,
    pressureValues,
    pathMode
  );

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
        
        if (wasmModule && wasmModule.exports && typeof wasmModule.exports.generateFlowField === 'function') {
          // Use WASM implementation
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
        } else {
          // Use JavaScript fallback
          flowField = generateFlowFieldJS(pathPoints, gridWidth, gridHeight, cellSize);
        }
        
        self.postMessage({ 
          type: 'flowField-result', 
          data: flowField, 
          id 
        });
        break;
        
      case 'generateFlowPaths':
        const { flowField: field, gridWidth: gw, gridHeight: gh, cellSize: cs, numPaths, pathPoints: originalPath, gutter, strokeWidth, strokeRandomness, pressureValues: pressureData, pathMode } = data;
        let paths: number[][];
        
        const hasPressureData = pressureData && pressureData.length > 0;
        
        // Try WASM V2 path with full feature support
        if (wasmModule && wasmModule.exports && typeof wasmModule.exports.generateParallelPathsV2 === 'function') {
          const canvasWidth = gw * cs;
          const canvasHeight = gh * cs;
          
          const f32Points = new Float32Array(originalPath);
          const f32Pressure = hasPressureData ? new Float32Array(pressureData) : new Float32Array(0);
          
          let inputPtr = (wasmModule.exports.__newArray
            ? wasmModule.exports.__newArray(wasmModule.exports.F32Array_ID, f32Points)
            : null);
          let pressurePtr = 0;
          
          if (hasPressureData && wasmModule.exports.__newArray) {
            pressurePtr = wasmModule.exports.__newArray(wasmModule.exports.F32Array_ID, f32Pressure);
            if (wasmModule.exports.__pin) pressurePtr = wasmModule.exports.__pin(pressurePtr);
          }
          
          if (inputPtr && wasmModule.exports.__pin) {
            inputPtr = wasmModule.exports.__pin(inputPtr);
          }

          let flatPaths: Float32Array;
          if (inputPtr) {
            const pathModeNum = pathMode === 'train' ? 1 : 0;
            // Use deterministic seed based on first point to keep jitter consistent across frames
            const seed = f32Points.length >= 2 
              ? Math.floor(f32Points[0] * 1000 + f32Points[1] * 7919)
              : 12345;
            
            const outPtr = wasmModule.exports.generateParallelPathsV2(
              inputPtr,
              f32Points.length,
              numPaths,
              gutter || 2,
              strokeWidth || 1,
              canvasWidth,
              canvasHeight,
              strokeRandomness || 50,
              seed,
              pathModeNum,
              pressurePtr,
              hasPressureData ? f32Pressure.length : 0
            );
            
            let pinnedPtr = outPtr;
            if (wasmModule.exports.__pin) {
              pinnedPtr = wasmModule.exports.__pin(outPtr);
            }
            
            if (wasmModule.exports.__getFloat32Array) {
              flatPaths = wasmModule.exports.__getFloat32Array(pinnedPtr);
            } else if (wasmModule.exports.__getArray) {
              const arr = wasmModule.exports.__getArray(pinnedPtr) as number[];
              flatPaths = new Float32Array(arr);
            } else {
              console.warn('[worker] No __getFloat32Array or __getArray available; falling back to JS');
              flatPaths = new Float32Array(generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1, strokeRandomness || 50, pressureData, pathMode));
            }
            
            if (wasmModule.exports.__pin && wasmModule.exports.__unpin) {
              if (inputPtr) wasmModule.exports.__unpin(inputPtr);
              if (pressurePtr) wasmModule.exports.__unpin(pressurePtr);
              wasmModule.exports.__unpin(pinnedPtr);
            }
          } else {
            console.warn('[worker] AssemblyScript loader helpers not available; falling back to JS');
            flatPaths = new Float32Array(generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1, strokeRandomness || 50, pressureData, pathMode));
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
          
          if (!paths || paths.length === 0) {
            console.warn('[worker] WASM returned no paths; using JS fallback');
            const flatFallback = generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1, strokeRandomness || 50, pressureData, pathMode);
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
          const t0 = performance.now();
          const flatPaths = generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, gutter || 2, strokeWidth || 1, strokeRandomness || 50, pressureData, pathMode || 'ribbon');
          const t1 = performance.now();
          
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