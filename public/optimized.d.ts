/** Exported memory */
export declare const memory: WebAssembly.Memory;
/** assembly/index/F32Array_ID */
export declare const F32Array_ID: {
  /** @type `i32` */
  get value(): number
};
/** assembly/index/F64Array_ID */
export declare const F64Array_ID: {
  /** @type `i32` */
  get value(): number
};
/**
 * assembly/index/generateParallelPathsV2
 * @param pointsPtr `usize`
 * @param pointsLen `i32`
 * @param numPaths `i32`
 * @param gutter `f32`
 * @param strokeWidth `f32`
 * @param canvasWidth `f32`
 * @param canvasHeight `f32`
 * @param strokeRandomness `f32`
 * @param seed `u32`
 * @param pathMode `i32`
 * @param pressurePtr `usize`
 * @param pressureLen `i32`
 * @returns `usize`
 */
export declare function generateParallelPathsV2(pointsPtr: number, pointsLen: number, numPaths: number, gutter: number, strokeWidth: number, canvasWidth: number, canvasHeight: number, strokeRandomness: number, seed: number, pathMode: number, pressurePtr: number, pressureLen: number): number;
/**
 * assembly/index/generateParallelPaths
 * @param pointsPtr `usize`
 * @param pointsLen `i32`
 * @param numPaths `i32`
 * @param gutter `f32`
 * @param strokeWidth `f32`
 * @param canvasWidth `f32`
 * @param canvasHeight `f32`
 * @returns `usize`
 */
export declare function generateParallelPaths(pointsPtr: number, pointsLen: number, numPaths: number, gutter: number, strokeWidth: number, canvasWidth: number, canvasHeight: number): number;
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
/**
 * assembly/index/resampleAndSmooth
 * @param pointsPtr `usize`
 * @param pointsLen `i32`
 * @param targetCount `i32`
 * @param smoothWindow `i32`
 * @returns `usize`
 */
export declare function resampleAndSmooth(pointsPtr: number, pointsLen: number, targetCount: number, smoothWindow: number): number;
