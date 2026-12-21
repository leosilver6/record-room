// Test and debugging tools (window.__rr helpers, the frame rate readout, canvas counts) load only here:
// in development (npm run dev), with ?debug in the address, or with ?bake=export for the lighting bake.
// Everyone else gets the room without them.
export const DEBUG = import.meta.env.DEV || /[?&](debug|bake=export)(=|&|$)/.test(location.search);
