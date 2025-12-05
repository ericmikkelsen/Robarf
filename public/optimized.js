async function instantiate(module, imports = {}) {
  const adaptedImports = {
    env: Object.setPrototypeOf({
      abort(message, fileName, lineNumber, columnNumber) {
        // ~lib/builtins/abort(~lib/string/String | null?, ~lib/string/String | null?, u32?, u32?) => void
        message = __liftString(message >>> 0);
        fileName = __liftString(fileName >>> 0);
        lineNumber = lineNumber >>> 0;
        columnNumber = columnNumber >>> 0;
        (() => {
          // @external.js
          throw Error(`${message} in ${fileName}:${lineNumber}:${columnNumber}`);
        })();
      },
      seed() {
        // ~lib/builtins/seed() => f64
        return (() => {
          // @external.js
          return Date.now() * Math.random();
        })();
      },
    }, Object.assign(Object.create(globalThis), imports.env || {})),
  };
  const { exports } = await WebAssembly.instantiate(module, adaptedImports);
  const memory = exports.memory || imports.env.memory;
  const adaptedExports = Object.setPrototypeOf({
    generateParallelPathsV2(pointsPtr, pointsLen, numPaths, gutter, strokeWidth, canvasWidth, canvasHeight, strokeRandomness, seed, pathMode, pressurePtr, pressureLen) {
      // assembly/index/generateParallelPathsV2(usize, i32, i32, f32, f32, f32, f32, f32, u32, i32, usize, i32) => usize
      return exports.generateParallelPathsV2(pointsPtr, pointsLen, numPaths, gutter, strokeWidth, canvasWidth, canvasHeight, strokeRandomness, seed, pathMode, pressurePtr, pressureLen) >>> 0;
    },
    generateParallelPaths(pointsPtr, pointsLen, numPaths, gutter, strokeWidth, canvasWidth, canvasHeight) {
      // assembly/index/generateParallelPaths(usize, i32, i32, f32, f32, f32, f32) => usize
      return exports.generateParallelPaths(pointsPtr, pointsLen, numPaths, gutter, strokeWidth, canvasWidth, canvasHeight) >>> 0;
    },
    generateFlowField(pathPoints, gridWidth, gridHeight, cellSize) {
      // assembly/index/generateFlowField(~lib/typedarray/Float64Array, i32, i32, f64) => ~lib/typedarray/Float64Array
      pathPoints = __lowerTypedArray(Float64Array, 5, 3, pathPoints) || __notnull();
      return __liftTypedArray(Float64Array, exports.generateFlowField(pathPoints, gridWidth, gridHeight, cellSize) >>> 0);
    },
    generateFlowPaths(flowField, gridWidth, gridHeight, cellSize, numPaths, pathLength) {
      // assembly/index/generateFlowPaths(~lib/typedarray/Float64Array, i32, i32, f64, i32, i32) => ~lib/typedarray/Float64Array
      flowField = __lowerTypedArray(Float64Array, 5, 3, flowField) || __notnull();
      return __liftTypedArray(Float64Array, exports.generateFlowPaths(flowField, gridWidth, gridHeight, cellSize, numPaths, pathLength) >>> 0);
    },
    resampleAndSmooth(pointsPtr, pointsLen, targetCount, smoothWindow) {
      // assembly/index/resampleAndSmooth(usize, i32, i32, i32) => usize
      return exports.resampleAndSmooth(pointsPtr, pointsLen, targetCount, smoothWindow) >>> 0;
    },
  }, exports);
  function __liftString(pointer) {
    if (!pointer) return null;
    const
      end = pointer + new Uint32Array(memory.buffer)[pointer - 4 >>> 2] >>> 1,
      memoryU16 = new Uint16Array(memory.buffer);
    let
      start = pointer >>> 1,
      string = "";
    while (end - start > 1024) string += String.fromCharCode(...memoryU16.subarray(start, start += 1024));
    return string + String.fromCharCode(...memoryU16.subarray(start, end));
  }
  function __liftTypedArray(constructor, pointer) {
    if (!pointer) return null;
    return new constructor(
      memory.buffer,
      __getU32(pointer + 4),
      __dataview.getUint32(pointer + 8, true) / constructor.BYTES_PER_ELEMENT
    ).slice();
  }
  function __lowerTypedArray(constructor, id, align, values) {
    if (values == null) return 0;
    const
      length = values.length,
      buffer = exports.__pin(exports.__new(length << align, 1)) >>> 0,
      header = exports.__new(12, id) >>> 0;
    __setU32(header + 0, buffer);
    __dataview.setUint32(header + 4, buffer, true);
    __dataview.setUint32(header + 8, length << align, true);
    new constructor(memory.buffer, buffer, length).set(values);
    exports.__unpin(buffer);
    return header;
  }
  function __notnull() {
    throw TypeError("value must not be null");
  }
  let __dataview = new DataView(memory.buffer);
  function __setU32(pointer, value) {
    try {
      __dataview.setUint32(pointer, value, true);
    } catch {
      __dataview = new DataView(memory.buffer);
      __dataview.setUint32(pointer, value, true);
    }
  }
  function __getU32(pointer) {
    try {
      return __dataview.getUint32(pointer, true);
    } catch {
      __dataview = new DataView(memory.buffer);
      return __dataview.getUint32(pointer, true);
    }
  }
  return adaptedExports;
}
export const {
  memory,
  F32Array_ID,
  F64Array_ID,
  generateParallelPathsV2,
  generateParallelPaths,
  generateFlowField,
  generateFlowPaths,
  resampleAndSmooth,
} = await (async url => instantiate(
  await (async () => {
    const isNodeOrBun = typeof process != "undefined" && process.versions != null && (process.versions.node != null || process.versions.bun != null);
    if (isNodeOrBun) { return globalThis.WebAssembly.compile(await (await import("node:fs/promises")).readFile(url)); }
    else { return await globalThis.WebAssembly.compileStreaming(globalThis.fetch(url)); }
  })(), {
  }
))(new URL("optimized.wasm", import.meta.url));
