// Flow field computation functions
export class Vector2 {
  constructor(public x: f64 = 0, public y: f64 = 0) {}
  
  static add(a: Vector2, b: Vector2): Vector2 {
    return new Vector2(a.x + b.x, a.y + b.y);
  }
  
  static multiply(v: Vector2, scalar: f64): Vector2 {
    return new Vector2(v.x * scalar, v.y * scalar);
  }
  
  static normalize(v: Vector2): Vector2 {
    const length = Math.sqrt(v.x * v.x + v.y * v.y);
    if (length === 0) return new Vector2(0, 0);
    return new Vector2(v.x / length, v.y / length);
  }
  
  length(): f64 {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }
}

// Generate flow field based on input path
export function generateFlowField(
  pathPoints: Float64Array, 
  gridWidth: i32, 
  gridHeight: i32, 
  cellSize: f64
): Float64Array {
  const result = new Float64Array(gridWidth * gridHeight * 2);
  
  // Initialize with zero flow
  for (let i = 0; i < gridWidth * gridHeight * 2; i++) {
    result[i] = 0;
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
    const minGridX = Math.max(0, Math.floor((Math.min(x1, x2) - influenceRadius) / cellSize)) as i32;
    const maxGridX = Math.min(gridWidth - 1, Math.floor((Math.max(x1, x2) + influenceRadius) / cellSize)) as i32;
    const minGridY = Math.max(0, Math.floor((Math.min(y1, y2) - influenceRadius) / cellSize)) as i32;
    const maxGridY = Math.min(gridHeight - 1, Math.floor((Math.max(y1, y2) + influenceRadius) / cellSize)) as i32;
    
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

// Generate flowing paths based on flow field
export function generateFlowPaths(
  flowField: Float64Array,
  gridWidth: i32,
  gridHeight: i32,
  cellSize: f64,
  numPaths: i32,
  pathLength: i32
): Float64Array {
  const paths: Float64Array = new Float64Array(numPaths * pathLength * 2);
  
  for (let pathIndex = 0; pathIndex < numPaths; pathIndex++) {
    // Random starting position
    let x: f64 = Math.random() * (gridWidth * cellSize);
    let y: f64 = Math.random() * (gridHeight * cellSize);
    
    for (let step = 0; step < pathLength; step++) {
      const resultIndex = (pathIndex * pathLength + step) * 2;
      paths[resultIndex] = x;
      paths[resultIndex + 1] = y;
      
      // Sample flow field at current position
      const gridX = Math.floor(x / cellSize) as i32;
      const gridY = Math.floor(y / cellSize) as i32;
      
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