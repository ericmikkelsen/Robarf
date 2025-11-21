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
  
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const worldX = x * cellSize;
      const worldY = y * cellSize;
      
      let totalInfluence = new Vector2(0, 0);
      let totalWeight: f64 = 0;
      
      // Calculate influence from path segments (not just points)
      for (let i = 0; i < pathPoints.length - 2; i += 2) {
        const pathX1 = pathPoints[i];
        const pathY1 = pathPoints[i + 1];
        const pathX2 = pathPoints[i + 2];
        const pathY2 = pathPoints[i + 3];
        
        // Get direction vector of the path segment
        const segmentDx = pathX2 - pathX1;
        const segmentDy = pathY2 - pathY1;
        const segmentLength = Math.sqrt(segmentDx * segmentDx + segmentDy * segmentDy);
        
        if (segmentLength === 0) continue;
        
        // Normalize segment direction
        const segmentDirX = segmentDx / segmentLength;
        const segmentDirY = segmentDy / segmentLength;
        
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
        
        if (distance > 0) {
          // Weight decreases with distance (steeper falloff for more focused influence)
          const weight = 1.0 / (1.0 + distance * 0.02);
          totalWeight += weight;
          
          // Create flow direction that's mostly tangent to path with slight perpendicular component
          const perpX = -segmentDirY;
          const perpY = segmentDirX;
          
          // Determine which side of the path we're on for consistent flow
          const crossProduct = dx * segmentDirX + dy * segmentDirY;
          const side = crossProduct > 0 ? 1 : -1;
          
          // Mix tangent (80%) with perpendicular (20%) for more natural flow
          const flowX = segmentDirX * 0.8 + perpX * 0.2 * side;
          const flowY = segmentDirY * 0.8 + perpY * 0.2 * side;
          
          const flowVec = new Vector2(flowX, flowY);
          totalInfluence = Vector2.add(
            totalInfluence, 
            Vector2.multiply(flowVec, weight)
          );
        }
      }
      
      if (totalWeight > 0) {
        totalInfluence = Vector2.multiply(totalInfluence, 1.0 / totalWeight);
        totalInfluence = Vector2.normalize(totalInfluence);
      }
      
      const index = (y * gridWidth + x) * 2;
      result[index] = totalInfluence.x;
      result[index + 1] = totalInfluence.y;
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