# vue-dualtag-reader

Vue 3 library for detecting **dual AprilTags** in the browser using WebAssembly. A dual tag is a paired marker made of `tagStandard41h12` (base) and `tagStandard52h13` (top), validated by spatial layout and size ratio, then encoded into a single composite ID.

## Requirements

- Vue 3.5+
- Modern browser with Web Worker and WebAssembly support
- HTTPS (or localhost) for camera access in live-scan mode

## Installation

```bash
pnpm add vue-dualtag-reader
# or
npm install vue-dualtag-reader
```

### Install from a local build (before publishing)

```bash
# inside this repo: builds lib-dist/ and creates vue-dualtag-reader-<version>.tgz
pnpm pack          # or: npm pack

# inside the other project
pnpm add /path/to/vue-dualtag-reader-1.2.0.tgz
```

The tarball contains only `lib-dist/`, `README.md`, `LICENSE` and `package.json` (no playground or sources). The WASM binary and worker are bundled inside the library, so no extra files need to be served.

## Getting the detected code

Every detection is a `DualTagDetection`. Its `id` is the single composite code of the dual tag (`tag41Id × 48714 + tag52Id`). If nothing was found, `dualTags` is an empty array.

```ts
import { useDualTag, AprilTagDualDetector } from 'vue-dualtag-reader';

const { scanImage } = useDualTag();

const { dualTags, error } = await scanImage(file); // File, Blob, URL, <img>, canvas or ImageData
if (error) throw new Error(error);

const code = dualTags[0]?.id;          // composite code, e.g. 97428 (undefined if no tag found)

if (code !== undefined) {
  const { tag41Id, tag52Id } = AprilTagDualDetector.decodeDualTagId(code);
}
```

For live camera scanning the same objects arrive in the `onDetection` / `onDualTagFound` callbacks (see below).

> Call `useDualTag()` inside a component's `setup` (or `<script setup>`) so the detector is released automatically on unmount. Outside a component, call `destroyDetector()` yourself when done.

## Quick start

### Scan a single image

```ts
import { useDualTag } from 'vue-dualtag-reader';

const { scanImage } = useDualTag();

const result = await scanImage(file);
console.log(result.dualTags);       // DualTagDetection[]
console.log(result.processingTime); // ms
```

### Scan multiple images

The WASM detector is initialized once and reused across all images.

```ts
import { useDualTag } from 'vue-dualtag-reader';

const { initDetector, scanImages } = useDualTag();

await initDetector(); // optional — pre-warm WASM before scanning
const results = await scanImages([file1, file2, file3]);

for (const { index, dualTags, error } of results) {
  if (error) {
    console.error(`Image ${index} failed:`, error);
    continue;
  }
  console.log(`Image ${index}:`, dualTags);
}
```

### Live camera scanning

Pair with any camera library (e.g. `vue3cam-lib`) that provides `<video>` and `<canvas>` refs.

```vue
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useCamera } from 'vue3cam-lib';
import { useDualTag } from 'vue-dualtag-reader';

const { video, canvas, init, start } = useCamera();
const { initDualDetector, startScanner, stopScanner, drawDualTags, clearCanvas } = useDualTag();

const overlay = ref<HTMLCanvasElement | null>(null);

onMounted(async () => {
  const ctx = overlay.value!.getContext('2d')!;

  await init();
  await start();

  await initDualDetector(canvas, video, {
    onDetection: (detected) => {
      clearCanvas(ctx);
      if (detected.length > 0) {
        drawDualTags(detected, ctx, canvas.value!, performance.now());
      }
    },
    onError: (error) => console.error(error),
  });

  startScanner();
});
</script>

<template>
  <div style="position: relative; width: 640px; height: 480px">
    <canvas ref="canvas" width="640" height="480" />
    <canvas ref="overlay" width="640" height="480" style="position: absolute; inset: 0; pointer-events: none" />
    <video ref="video" autoplay playsinline muted hidden />
  </div>
</template>
```

## `useDualTag` API

| Method / Ref | Description |
|---|---|
| `initDetector(config?)` | Pre-initialize the WASM worker (no camera required) |
| `initDualDetector(canvas, video, config?)` | Initialize for live camera scanning |
| `scanImage(source, config?)` | Scan one image, returns `ImageScanResult` |
| `scanImages(sources, config?)` | Scan multiple images sequentially |
| `startScanner()` | Start continuous camera frame scanning |
| `stopScanner()` | Stop the camera scan loop |
| `drawDualTags(detections, ctx, canvas, now)` | Draw smoothed detection overlays |
| `clearCanvas(ctx)` | Clear the overlay canvas |
| `destroyDetector()` | Terminate the worker and reset state |
| `isReady` | `Ref<boolean>` — detector is ready |
| `isInitializing` | `Ref<boolean>` — WASM is loading |

### Supported image sources

`scanImage` and `scanImages` accept:

- `File`
- `Blob`
- `HTMLImageElement`
- `HTMLCanvasElement`
- `ImageData`
- URL `string`

### Configuration

```ts
await initDetector({
  sizeRatioTolerance: 0.3,
  expectedSizeRatio: 0.97,
  minConfidence: 0.01,
  showSearchAreas: true,
  quadDecimate: 1.0,
  refineEdges: true,
  onDetection: (detections) => { /* ... */ },
  onDualTagFound: (dualTags) => { /* ... */ },
  onError: (error) => { /* ... */ },
});
```

## Lower-level API

Use `AprilTagDualDetector` directly when you don't need the Vue composable.

```ts
import { AprilTagDualDetector } from 'vue-dualtag-reader';

const detector = new AprilTagDualDetector({ minConfidence: 0.01 });
await detector.initialize();

const dualTags = await detector.detect(canvasElement);
// or
const result = await detector.processFrame(canvasElement);

detector.cleanup();
```

### Decode a dual tag ID

```ts
import { AprilTagDualDetector } from 'vue-dualtag-reader';

const { tag41Id, tag52Id } = AprilTagDualDetector.decodeDualTagId(12345);
const dualTagId = AprilTagDualDetector.encodeDualTagId(tag41Id, tag52Id);
```

## Types

```ts
import type {
  DualTagDetection,
  DualTagImageSource,
  ImageScanResult,
  AprilTagDualDetectorConfig,
  DetectorStatus,
} from 'vue-dualtag-reader';
```

### `DualTagDetection`

| Field | Type | Description |
|---|---|---|
| `id` | `number` | Encoded dual tag ID |
| `family` | `'dualTag'` | Detection family |
| `center` | `Point` | Midpoint between the two tags |
| `corners` | `Point[]` | Bounding corners of the pair |
| `confidence` | `number` | Match confidence |
| `tag41` | `TagDetection` | Base tag (`tagStandard41h12`) |
| `tag52` | `TagDetection` | Top tag (`tagStandard52h13`) |

### `ImageScanResult`

| Field | Type | Description |
|---|---|---|
| `source` | `DualTagImageSource` | Input image |
| `dualTags` | `DualTagDetection[]` | Detected tags |
| `processingTime` | `number` | Detection time in ms |
| `error` | `string?` | Error message if scan failed |
| `index` | `number?` | Index when returned from `scanImages` |

## How it works

1. A Web Worker loads the AprilTag WASM module off the main thread.
2. Each frame is converted to grayscale and passed to the detector.
3. `tagStandard41h12` and `tagStandard52h13` tags are detected independently.
4. `DualTagProcessor` pairs them using orientation-based search regions, size ratio, and spatial rules (52h13 must sit above 41h12).
5. Matched pairs are encoded as a single `dualTag` ID: `tag41Id × 48714 + tag52Id`.

The composable reuses a single detector instance across `initDetector`, `scanImage`, `scanImages`, and `initDualDetector` so WASM initialization cost is paid only once.

## Development

```bash
git clone https://github.com/farshidb/vue-dualtag-reader.git
cd vue-dualtag-reader
pnpm install
pnpm run dev          # playground on https://localhost:5173
pnpm run build-lib    # build npm package to lib-dist/
```

## License

MIT
