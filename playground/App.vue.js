/// <reference types="../node_modules/.pnpm/@vue+language-core@3.2.8/node_modules/@vue/language-core/types/template-helpers.d.ts" />
/// <reference types="../node_modules/.pnpm/@vue+language-core@3.2.8/node_modules/@vue/language-core/types/props-fallback.d.ts" />
import { onMounted } from 'vue';
import { useCamera } from 'vue3cam-lib';
import { useDualTag } from '@/composiables/dualtag';
const { video, canvas, ...camera } = useCamera();
const { drawDualTag, initDualDetector, startScanner, stopScanner } = useDualTag();
// const video = ref<HTMLVideoElement | null>(null);
// const canvas = ref<HTMLCanvasElement | null>(null);
onMounted(async () => {
    await camera.init();
    await camera.start();
    await initDualDetector(video.value, canvas.value, {
        onInitialized: () => { },
        onDetection: (detected) => {
            if (detected && Array.isArray(detected) && detected.length > 0) {
                camera.pause();
                stopScanner();
                for (const detection of detected) {
                    drawDualTag(detection);
                }
            }
        },
        onError: (error) => {
            throw error;
        },
        onDualTagFound: (dualTag) => { },
    });
    startScanner();
});
const __VLS_ctx = {};
let __VLS_components;
let __VLS_intrinsics;
let __VLS_directives;
__VLS_asFunctionalElement1(__VLS_intrinsics.video, __VLS_intrinsics.video)({
    ref: "video",
    autoplay: true,
    hidden: true,
});
__VLS_asFunctionalElement1(__VLS_intrinsics.canvas, __VLS_intrinsics.canvas)({
    ref: "canvas",
});
const __VLS_export = (await import('vue')).defineComponent({});
export default {};
//# sourceMappingURL=App.vue.js.map