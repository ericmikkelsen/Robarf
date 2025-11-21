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
      const worldX = x * cellSize;
      const worldY = y * cellSize;
      
      let totalInfluenceX = 0;
      let totalInfluenceY = 0;
      let totalWeight = 0;
      
      // Calculate influence from all path points
      for (let i = 0; i < pathPoints.length; i += 2) {
        const pathX = pathPoints[i];
        const pathY = pathPoints[i + 1];
        
        const dx = worldX - pathX;
        const dy = worldY - pathY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > 0) {
          // Create perpendicular vector for flow direction
          const perpX = -dy;
          const perpY = dx;
          const perpLength = Math.sqrt(perpX * perpX + perpY * perpY);
          
          if (perpLength > 0) {
            const normalizedPerpX = perpX / perpLength;
            const normalizedPerpY = perpY / perpLength;
            
            // Weight decreases with distance
            const weight = 1.0 / (1.0 + distance * 0.01);
            totalWeight += weight;
            
            totalInfluenceX += normalizedPerpX * weight;
            totalInfluenceY += normalizedPerpY * weight;
          }
        }
      }
      
      if (totalWeight > 0) {
        totalInfluenceX /= totalWeight;
        totalInfluenceY /= totalWeight;
        
        // Normalize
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
    // Random starting position
    let x = Math.random() * (gridWidth * cellSize);
    let y = Math.random() * (gridHeight * cellSize);
    
    for (let step = 0; step < pathLength; step++) {
      paths.push(x, y);
      
      // Sample flow field at current position
      const gridX = Math.floor(x / cellSize);
      const gridY = Math.floor(y / cellSize);
      
      if (gridX >= 0 && gridX < gridWidth && gridY >= 0 && gridY < gridHeight) {
        const fieldIndex = (gridY * gridWidth + gridX) * 2;
        const flowX = flowField[fieldIndex];
        const flowY = flowField[fieldIndex + 1];
        
        // Move along flow direction
        x += flowX * cellSize * 0.5;
        y += flowY * cellSize * 0.5;
      } else {
        break; // Out of bounds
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