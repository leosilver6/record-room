// The typefaces printed on the sleeve backs (SIL Open Font License, from @fontsource), carried inside the build so the
// print looks the same on every device and never waits for the network.
import g5 from '@fontsource/eb-garamond/files/eb-garamond-latin-500-normal.woff2?inline';
import g7 from '@fontsource/eb-garamond/files/eb-garamond-latin-700-normal.woff2?inline';
import f5 from '@fontsource/libre-franklin/files/libre-franklin-latin-500-normal.woff2?inline';
import f7 from '@fontsource/libre-franklin/files/libre-franklin-latin-700-normal.woff2?inline';
import j5 from '@fontsource/jost/files/jost-latin-500-normal.woff2?inline';
import j7 from '@fontsource/jost/files/jost-latin-700-normal.woff2?inline';
const bytes = uri => Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
export const load = () => Promise.all([['Sleeve Garamond', 500, g5], ['Sleeve Garamond', 700, g7], ['Sleeve Franklin', 500, f5], ['Sleeve Franklin', 700, f7], ['Sleeve Jost', 500, j5], ['Sleeve Jost', 700, j7]]
  .map(([name, weight, uri]) => new FontFace(name, bytes(uri), {weight: String(weight)}).load().then(f => document.fonts.add(f))));
