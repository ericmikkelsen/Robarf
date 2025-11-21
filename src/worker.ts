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
    console.log('generateFlowField available:', typeof wasmModule.exports.generateFlowField);
    console.log('generateFlowPaths available:', typeof wasmModule.exports.generateFlowPaths);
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

function generateFlowPathsJS(
  pathPoints: number[],
  flowField: number[], 
  gridWidth: number, 
  gridHeight: number, 
  cellSize: number, 
  numPaths: number, 
  pathLength: number,
  flowProximity: number
): number[] {
  rng.setSeed(42); // Use consistent seed for reproducible results
  
  const result: number[] = [];
  const canvasWidth = gridWidth * cellSize;
  const canvasHeight = gridHeight * cellSize;
  const lineLength = cellSize * 12; // Fixed line length
  const stepSize = cellSize * 0.6;
  // New proximity logic: make low values hug the path very closely.
  // Previous formula produced offsets that were too large even at minimum.
  // Scale down aggressively; flowProximity now directly scales a tiny base distance.
  const offsetDistance = cellSize * 0.05 * flowProximity; // Much smaller base distance for tight adjacency
  
  // Generate multiple lines from points along the original path
  const numPointsOnPath = Math.floor(pathPoints.length / 2);
  const pathStep = Math.max(1, Math.floor(numPointsOnPath / numPaths));
  
  for (let i = 0; i < numPointsOnPath - 1; i += pathStep) {
    const idx = i * 2;
    if (idx + 3 >= pathPoints.length) break;
    
    const x1 = pathPoints[idx];
    const y1 = pathPoints[idx + 1];
    const x2 = pathPoints[idx + 2];
    const y2 = pathPoints[idx + 3];
    
    // Get direction of path segment
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segmentLength = Math.sqrt(dx * dx + dy * dy);
    
    if (segmentLength < 1) continue;
    
    // Normalize direction
    const dirX = dx / segmentLength;
    const dirY = dy / segmentLength;
    
    // Get perpendicular direction for offset
    const perpX = -dirY;
    const perpY = dirX;
    
    // Generate lines on both sides of the path
    for (let side of [-1, 1]) {
      // Reduced jitter multiplier to keep lines closer
      const jitter = 0.4 + 0.3 * rng.random();
      const offsetX = perpX * offsetDistance * side * jitter;
      const offsetY = perpY * offsetDistance * side * jitter;
      
      let x = x1 + offsetX;
      let y = y1 + offsetY;
      let traveled = 0;
      
      // Generate line flowing parallel to path
      while (traveled < lineLength) {
        result.push(x, y);
        
        // Move in the direction of the flow field (which should be parallel to path)
        const gridX = Math.floor(x / cellSize);
        const gridY = Math.floor(y / cellSize);
        
        if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
          const fieldIndex = (gridY * gridWidth + gridX) * 2;
          let flowX = flowField[fieldIndex] || dirX; // Fallback to path direction
          let flowY = flowField[fieldIndex + 1] || dirY;
          
          const flowMag = Math.sqrt(flowX * flowX + flowY * flowY);
          if (flowMag > 0.01) {
            flowX /= flowMag;
            flowY /= flowMag;
          } else {
            // Use path direction if no flow
            flowX = dirX;
            flowY = dirY;
          }
          
          x += flowX * stepSize;
          y += flowY * stepSize;
          traveled += stepSize;
        } else {
          break;
        }
        
        // Stop if out of bounds
        if (x < 0 || x > canvasWidth || y < 0 || y > canvasHeight) break;
      }
      
      // Add separator for next path (using a marker like -1, -1)
      result.push(-1, -1);
    }
  }
  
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
        
        if (false && wasmModule && wasmModule.exports.generateFlowField) {
          // Use WASM implementation (temporarily disabled for debugging)
          console.log('Using WASM for flow field generation');
          const pathArray = new Float64Array(pathPoints);
          const result = wasmModule.exports.generateFlowField(pathArray, gridWidth, gridHeight, cellSize);
          flowField = Array.from(result);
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
        const { flowField: field, gridWidth: gw, gridHeight: gh, cellSize: cs, numPaths, pathLength, pathPoints: originalPath, flowProximity } = data;
        let paths: number[][];
        
        if (false && wasmModule && wasmModule.exports.generateFlowPaths) {
          // Use WASM implementation (temporarily disabled for debugging)
          console.log('Using WASM for flow paths generation');
          const fieldArray = new Float64Array(field);
          const result = wasmModule.exports.generateFlowPaths(fieldArray, gw, gh, cs, numPaths, pathLength);
          
          console.log('WASM result length:', result.length);
          
          // Convert flat array to individual paths
          // Format: [x1, y1, x2, y2, ...] for each path (fixed length)
          paths = [];
          for (let pathIndex = 0; pathIndex < numPaths; pathIndex++) {
            const path: number[] = [];
            const startIdx = pathIndex * pathLength * 2;
            
            for (let step = 0; step < pathLength; step++) {
              const idx = startIdx + step * 2;
              if (idx + 1 < result.length) {
                const x = result[idx];
                const y = result[idx + 1];
                // Only add valid points
                if (x !== 0 || y !== 0) {
                  path.push(x, y);
                }
              }
            }
            
            if (path.length >= 4) { // At least 2 points
              paths.push(path);
            }
          }
          
          console.log('Generated paths count:', paths.length);
        } else {
          // Use JavaScript fallback
          console.log('Using JS fallback for flow paths generation');
          const flatPaths = generateFlowPathsJS(originalPath, field, gw, gh, cs, numPaths, pathLength, flowProximity || 2);
          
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