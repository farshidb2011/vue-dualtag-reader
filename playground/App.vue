<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useCamera } from 'vue3cam-lib';
import { useDualTag } from '@/composiables/dualtag';

const { video, canvas, ...camera } = useCamera();
const { drawDualTags, initDualDetector, startScanner, stopScanner, clearCanvas } = useDualTag();

const overlay = ref<HTMLCanvasElement | null>(null);
let overlayContext: CanvasRenderingContext2D | null = null;

onMounted(async () => {
    if (overlay.value) {
        overlayContext = overlay.value.getContext('2d');
    }
    await camera.init();
    await camera.start();
    await initDualDetector(canvas, video, {
        onInitialized: () => { },
        onDetection: (detected) => {
            if (overlayContext) {
                clearCanvas(overlayContext);
            }
            if (detected && Array.isArray(detected) && detected.length > 0) {
                if (overlayContext) {
                    const now = performance.now();
                    drawDualTags(detected, overlayContext, canvas.value!, now);
                }
            }
        },
        onError: (error) => {
            throw error;
        },
        onDualTagFound: (dualTag) => { },
    });
    startScanner();
})

</script>

<template>
    <div style="
    position: relative;
    width: 640px;
    height: 480px;
    overflow: hidden;
  ">
        <canvas id="videoCanvas" ref="canvas" width="640" height="480" style="
      position: absolute;
      inset: 0;
      z-index: 1;
    "></canvas>

        <canvas id="overlayCanvas" ref="overlay" width="640" height="480" style="
      position: absolute;
      inset: 0;
      z-index: 2;
      pointer-events: none;
    "></canvas>
    </div>

    <video id="video" ref="video" autoplay playsinline muted style="display:none"></video>
</template>

<style scoped>
.parent {
    position: relative;
    width: 640px;
    height: 480px;
}

.original {
    position: absolute;
    top: 0;
    left: 0;
    width: 640px;
    height: 480px;
    z-index: -1;
}

.child {
    position: absolute;
    top: 0;
    left: 0;
    width: 640px;
    height: 480px;
    z-index: 2;
    /* Allow clicks to pass through */
}
</style>