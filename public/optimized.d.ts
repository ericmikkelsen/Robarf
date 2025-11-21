/** Exported memory */
export declare const memory: WebAssembly.Memory;
/**
 * assembly/index/generateFlowField
 * @param pathPoints `~lib/typedarray/Float64Array`
 * @param gridWidth `i32`
 * @param gridHeight `i32`
 * @param cellSize `f64`
 * @returns `~lib/typedarray/Float64Array`
 */
export declare function generateFlowField(pathPoints: Float64Array, gridWidth: number, gridHeight: number, cellSize: number): Float64Array;
/**
 * assembly/index/generateFlowPaths
 * @param flowField `~lib/typedarray/Float64Array`
 * @param gridWidth `i32`
 * @param gridHeight `i32`
 * @param cellSize `f64`
 * @param numPaths `i32`
 * @param pathLength `i32`
 * @returns `~lib/typedarray/Float64Array`
 */
export declare function generateFlowPaths(flowField: Float64Array, gridWidth: number, gridHeight: number, cellSize: number, numPaths: number, pathLength: number): Float64Array;
