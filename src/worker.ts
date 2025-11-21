// Web Worker for computational tasks
import { instantiate } from '@assemblyscript/loader';

let wasmModule: any = null;

// Load WASM module
async function loadWasm() {
  try {
    const response = await fetch('/optimized.wasm');
    const bytes = await response.arrayBuffer();
    wasmModule = await instantiate(bytes);
    console.log('WASM module loaded successfully');
  } catch (error) {
    console.warn('WASM module not available, falling back to JS implementation:', error);
  }
}

// JavaScript fallback implementations
function generateFlowFieldJS(pathPoints: number[], gridWidth: number, gridHeight: number, cellSize: number): number[] {
  const result: number[] = [];
  
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const worldX = x * cellSize + cellSize / 2;
      const worldY = y * cellSize + cellSize / 2;
      
      let totalInfluenceX = 0;
      let totalInfluenceY = 0;
      let totalWeight = 0;
      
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
        
        if (segmentLength === 0) continue;
        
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
        
        if (distance < cellSize * 4) { // Influence radius
          // Weight decreases with distance from the path
          const weight = Math.exp(-distance / (cellSize * 2)); // Smooth exponential falloff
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
      
      result.push(totalInfluenceX);
      result.push(totalInfluenceY);
    }
  }
  
  return result;
}

function generateFlowPathsJS(
  flowField: number[], 
  gridWidth: number, 
  gridHeight: number, 
  cellSize: number, 
  numPaths: number, 
  pathLength: number
): number[] {
  const paths: number[] = [];
  
  for (let pathIndex = 0; pathIndex < numPaths; pathIndex++) {
    // Start particles near areas with flow (not completely random)
    let x, y;
    let attempts = 0;
    do {
      x = Math.random() * (gridWidth * cellSize);
      y = Math.random() * (gridHeight * cellSize);
      
      // Check if this position has meaningful flow
      const gridX = Math.floor(x / cellSize);
      const gridY = Math.floor(y / cellSize);
      
      if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
        const fieldIndex = (gridY * gridWidth + gridX) * 2;
        const flowX = flowField[fieldIndex];
        const flowY = flowField[fieldIndex + 1];
        const flowMagnitude = Math.sqrt(flowX * flowX + flowY * flowY);
        
        // Accept this position if it has decent flow or we've tried too many times
        if (flowMagnitude > 0.1 || attempts > 50) {
          break;
        }
      }
      attempts++;
    } while (attempts < 100);
    
    // Add some velocity for smoother movement
    let velocityX = 0;
    let velocityY = 0;
    const damping = 0.95; // Smooth out sudden direction changes
    const maxSpeed = cellSize * 0.8; // Maximum step size
    
    for (let step = 0; step < pathLength; step++) {
      paths.push(x, y);
      
      // Sample flow field at current position
      const gridX = Math.floor(x / cellSize);
      const gridY = Math.floor(y / cellSize);
      
      if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
        const fieldIndex = (gridY * gridWidth + gridX) * 2;
        const flowX = flowField[fieldIndex];
        const flowY = flowField[fieldIndex + 1];
        
        // Only continue if there's meaningful flow
        const flowMagnitude = Math.sqrt(flowX * flowX + flowY * flowY);
        if (flowMagnitude < 0.01) {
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
        break; // Out of bounds
      }
      
      // Stop if we've moved outside the canvas
      if (x < 0 || x > gridWidth * cellSize || y < 0 || y > gridHeight * cellSize) {
        break;
      }
    }
  }
  
  return paths;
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
        
        if (wasmModule && wasmModule.exports.generateFlowField) {
          // Use WASM implementation
          const pathArray = new Float64Array(pathPoints);
          const result = wasmModule.exports.generateFlowField(pathArray, gridWidth, gridHeight, cellSize);
          flowField = Array.from(result);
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
        const { flowField: field, gridWidth: gw, gridHeight: gh, cellSize: cs, numPaths, pathLength } = data;
        let paths: number[];
        
        if (wasmModule && wasmModule.exports.generateFlowPaths) {
          // Use WASM implementation
          const fieldArray = new Float64Array(field);
          const result = wasmModule.exports.generateFlowPaths(fieldArray, gw, gh, cs, numPaths, pathLength);
          paths = Array.from(result);
        } else {
          // Use JavaScript fallback
          paths = generateFlowPathsJS(field, gw, gh, cs, numPaths, pathLength);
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