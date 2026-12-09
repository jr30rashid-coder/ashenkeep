// jszip schedules its stream work through the `immediate` package, which picks
// `setImmediate` → `MessageChannel` → `postMessage`. Some WebViews (and test
// DOMs) lack a working port-based scheduler, which makes zip reads hang
// forever with no error. Providing a timer-based shim keeps inflation reliable
// everywhere; it costs one macrotask per chunk.
if (typeof window !== 'undefined' && typeof window.setImmediate !== 'function') {
  window.setImmediate = (fn, ...args) => setTimeout(fn, 0, ...args)
  window.clearImmediate = (id) => clearTimeout(id)
}
export {}
