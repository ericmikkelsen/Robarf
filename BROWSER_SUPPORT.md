# Browser Support

## Requirements

Robarf uses modern web features and requires:

- **ES Modules** with top-level await
- **WebAssembly** with streaming compilation
- **Web Workers** with ES module format
- **Pointer Events** for drawing
- **SVG** with CSS transitions

## Minimum Versions

| Browser | Minimum Version | Top-Level Await | Notes |
|---------|-----------------|-----------------|-------|
| Safari | 15.0 (Sept 2021) | ✅ | Earlier versions will fail to load WASM module |
| Chrome | 89 (March 2021) | ✅ | Full support |
| Firefox | 89 (June 2021) | ✅ | Full support |
| Edge | 89 (March 2021) | ✅ | Full support |

## Known Safari Issues

### Safari 14 and Earlier
- **No top-level await**: The AssemblyScript-generated WASM loader uses top-level await, which is not supported
- **Workaround**: The app gracefully falls back to JavaScript implementation if WASM fails to load
- **Recommendation**: Update to Safari 15+ for best performance

### All Safari Versions
- Pointer event handling works correctly
- SVG rendering and transitions work correctly
- Web Worker ES modules work correctly

## Debugging

If the app doesn't load in Safari:

1. **Check Safari version**: Safari > About Safari
2. **Open Web Inspector**: Develop > Show Web Console
3. **Look for errors**:
   - "Top-level await is not available" → Update Safari
   - "Failed to fetch WASM" → Check network/CORS
   - "Worker initialization failed" → JS fallback should activate

## Testing

Test on multiple browsers:
```bash
# Dev server
npm run dev

# Open in:
# - Safari Technology Preview (latest features)
# - Safari 15+ (production minimum)
# - Chrome/Firefox (reference implementation)
```
