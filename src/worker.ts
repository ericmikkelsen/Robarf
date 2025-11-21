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
  
  // Initialize with zero flow
  for (let i = 0; i < gridWidth * gridHeight * 2; i++) {
    result.push(0);
  }
  
  // Convert drawn path into flow directions
  for (let i = 0; i < pathPoints.length - 2; i += 2) {
    const x1 = pathPoints[i];
    const y1 = pathPoints[i + 1];
    const x2 = pathPoints[i + 2];
    const y2 = pathPoints[i + 3];
    
    // Calculate direction vector from this segment
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.sqrt(dx * dx + dy * dy);
    
    if (length === 0) continue;
    
    // Normalize direction
    const dirX = dx / length;
    const dirY = dy / length;
    
    // Influence radius around this path segment
    const influenceRadius = cellSize * 3;
    
    // Apply this direction to nearby grid cells
    const minGridX = Math.max(0, Math.floor((Math.min(x1, x2) - influenceRadius) / cellSize));
    const maxGridX = Math.min(gridWidth - 1, Math.floor((Math.max(x1, x2) + influenceRadius) / cellSize));
    const minGridY = Math.max(0, Math.floor((Math.min(y1, y2) - influenceRadius) / cellSize));
    const maxGridY = Math.min(gridHeight - 1, Math.floor((Math.max(y1, y2) + influenceRadius) / cellSize));
    
    for (let gy = minGridY; gy <= maxGridY; gy++) {
      for (let gx = minGridX; gx <= maxGridX; gx++) {
        const gridWorldX = gx * cellSize + cellSize / 2;
        const gridWorldY = gy * cellSize + cellSize / 2;
        
        // Find distance from grid point to the line segment
        const t = Math.max(0, Math.min(1, 
          ((gridWorldX - x1) * dx + (gridWorldY - y1) * dy) / (length * length)
        ));
        
        const closestX = x1 + t * dx;
        const closestY = y1 + t * dy;
        const distanceToLine = Math.sqrt(
          Math.pow(gridWorldX - closestX, 2) + Math.pow(gridWorldY - closestY, 2)
        );
        
        if (distanceToLine <= influenceRadius) {
          // Weight decreases with distance from the drawn line
          const weight = 1.0 - (distanceToLine / influenceRadius);
          const smoothWeight = weight * weight * (3 - 2 * weight); // Smooth falloff
          
          const index = (gy * gridWidth + gx) * 2;
          
          // Blend with existing direction (allows multiple strokes to combine)
          const existingX = result[index];
          const existingY = result[index + 1];
          
          // Add new direction with weight
          const newX = existingX + dirX * smoothWeight;
          const newY = existingY + dirY * smoothWeight;
          const newLength = Math.sqrt(newX * newX + newY * newY);
          
          // Normalize and store
          if (newLength > 0) {
            result[index] = newX / newLength;
            result[index + 1] = newY / newLength;
          }
        }
      }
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
    // Random starting position
    let x = Math.random() * (gridWidth * cellSize);
    let y = Math.random() * (gridHeight * cellSize);
    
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