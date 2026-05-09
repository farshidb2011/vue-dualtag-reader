/// <reference types="../../node_modules/.pnpm/@vue+language-core@3.2.8/node_modules/@vue/language-core/types/template-helpers.d.ts" />
/// <reference types="../../node_modules/.pnpm/@vue+language-core@3.2.8/node_modules/@vue/language-core/types/props-fallback.d.ts" />
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { AprilTagDualDetector } from '@laptop/libs/apriltag-dual-detector';
import useCamera from '@/composables/camera';
import { useHelper } from '@/composables/helper';
import { ActionType } from '@laptop/libs/enums';
import { Dialog } from 'primevue';
import { useScannerStore } from '@/apps/laptop/store/scanner';
import { storeToRefs } from 'pinia';
import { useRouter } from 'vue-router';
import { useToastify } from '@/composables/toastify';
import { isAxiosError } from 'axios';
/**
 * @type {AprilTagDualDetector}
 * This is the main detector instance that will handle dual tag detection.
 */
let dualTagDetector;
let animatedId;
let lastProccessTime = 0;
let isProcessing = false;
let scanningActive = false;
const PROCESS_INTERVAL = 30;
const emit = defineEmits(['onSelectId']);
const router = useRouter();
const scannerStore = useScannerStore();
const helper = useHelper();
const toastify = useToastify();
const { init, start, stop, capture, isSupportTorch, torchToggle, torchOn, torchOff, record, pause, resume, container, video, canvas, image, torch, recording, videoBlob, isPause } = useCamera();
const { aprilTagSelected, aprilTags } = storeToRefs(scannerStore);
const isReady = ref(false);
const detected = ref(null);
const visibleDialog = ref(false);
onMounted(async () => {
    dualTagDetector = new AprilTagDualDetector({
        showSearchAreas: true,
        sizeRatioTolerance: 0.3,
        expectedSizeRatio: 0.97,
        minConfidence: 0.01,
        onInitialized: () => {
        },
        onDetection: (detected) => {
            if (detected && Array.isArray(detected) && detected.length > 0) {
                pause();
                stopScanner();
                for (const detection of detected) {
                    drawDualTag(detection);
                }
                visibleDialog.value = true;
            }
        },
        onError: (error) => {
            toastify.error("Error in Dual Tag Detection", error.message || "An error occurred during dual tag detection.");
        },
        onDualTagFound: (dualTag) => {
        }
    });
    await dualTagDetector.initialize();
    if (await helper.docIsReady()) {
        isReady.value = await init();
    }
});
function drawDualTag(detection) {
    const corners = detection.corners;
    const ctx = canvas.value.getContext('2d');
    // Draw corners and edges
    ctx.save();
    ctx.strokeStyle = '#006400';
    ctx.fillStyle = '#006400';
    ctx.lineWidth = 3;
    // Draw edges
    ctx.beginPath();
    for (let i = 0; i < corners.length; i++) {
        const corner = corners[i];
        if (i === 0) {
            ctx.moveTo(corner.x, corner.y);
        }
        else {
            ctx.lineTo(corner.x, corner.y);
        }
    }
    ctx.closePath();
    ctx.stroke();
    // Draw corners
    corners.forEach(corner => {
        ctx.beginPath();
        ctx.arc(corner.x, corner.y, 4, 0, 2 * Math.PI);
        ctx.fill();
    });
    // Draw center point
    ctx.beginPath();
    ctx.arc(detection.center.x, detection.center.y, 6, 0, 2 * Math.PI);
    ctx.fill();
    // Draw ID and confidence
    ctx.fillStyle = '#006400';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = `Dual Tag ${detection.id}`;
    const confidenceText = `(${detection.confidence.toFixed(3)})`;
    ctx.fillText(text, detection.center.x, detection.center.y - 10);
    ctx.fillText(confidenceText, detection.center.x, detection.center.y + 10);
    ctx.restore();
}
watch(isReady, async () => {
    await start(ActionType.SCANNER);
    startScanner();
});
const detect = async () => {
    try {
        isProcessing = true;
        detected.value = await dualTagDetector.detect(canvas.value, video.value.videoWidth, video.value.videoHeight);
    }
    catch (error) {
        console.error("Error in detect:", error);
        detected.value = null;
    }
    finally {
        isProcessing = false;
    }
};
const stopScanner = () => {
    scanningActive = false;
    if (animatedId) {
        cancelAnimationFrame(animatedId);
        animatedId = null;
    }
};
const startScanner = async () => {
    try {
        detected.value = null;
        stopScanner();
        if (dualTagDetector.isReady()) {
            scanningActive = true;
            const scan = async (currentTime) => {
                if (!scanningActive)
                    return;
                if (currentTime - lastProccessTime >= PROCESS_INTERVAL && !isProcessing) {
                    lastProccessTime = currentTime;
                    await detect();
                }
                if (scanningActive) {
                    animatedId = requestAnimationFrame(scan);
                }
            };
            animatedId = requestAnimationFrame(scan);
        }
    }
    catch (error) {
        stopScanner();
        console.error("Error in startScanner:", error);
    }
};
onBeforeUnmount(() => {
    stopScanner();
    stop();
    dualTagDetector.detectorManager.terminate();
    dualTagDetector = null;
});
const confirmDetected = () => {
    aprilTags.value = detected.value;
    visibleDialog.value = false;
    stop();
    router.push({ name: 'laptop-home' });
};
const rejectDetected = () => {
    detected.value = null;
    aprilTagSelected.value = null;
    visibleDialog.value = false;
    resume();
    setTimeout(() => {
        startScanner();
    }, 1000);
};
const __VLS_ctx = {
    ...{},
    ...{},
    ...{},
    ...{},
    ...{},
};
let __VLS_components;
let __VLS_intrinsics;
let __VLS_directives;
__VLS_asFunctionalElement1(__VLS_intrinsics.div, __VLS_intrinsics.div)({
    ...{ class: "fixed w-[100vw] h-[100vh] overflow-hidden" },
});
/** @type {__VLS_StyleScopedClasses['fixed']} */ ;
/** @type {__VLS_StyleScopedClasses['w-[100vw]']} */ ;
/** @type {__VLS_StyleScopedClasses['h-[100vh]']} */ ;
/** @type {__VLS_StyleScopedClasses['overflow-hidden']} */ ;
__VLS_asFunctionalElement1(__VLS_intrinsics.video, __VLS_intrinsics.video)({
    ref: "video",
    ...{ class: "w-full rounded-xl" },
    hidden: true,
    autoplay: true,
});
/** @type {__VLS_StyleScopedClasses['w-full']} */ ;
/** @type {__VLS_StyleScopedClasses['rounded-xl']} */ ;
__VLS_asFunctionalElement1(__VLS_intrinsics.canvas, __VLS_intrinsics.canvas)({
    ref: "canvas",
    ...{ class: "fixed top-0 left-0 w-[100vw] h-[100vh] object-contain bg-black" },
});
/** @type {__VLS_StyleScopedClasses['fixed']} */ ;
/** @type {__VLS_StyleScopedClasses['top-0']} */ ;
/** @type {__VLS_StyleScopedClasses['left-0']} */ ;
/** @type {__VLS_StyleScopedClasses['w-[100vw]']} */ ;
/** @type {__VLS_StyleScopedClasses['h-[100vh]']} */ ;
/** @type {__VLS_StyleScopedClasses['object-contain']} */ ;
/** @type {__VLS_StyleScopedClasses['bg-black']} */ ;
__VLS_asFunctionalElement1(__VLS_intrinsics.div, __VLS_intrinsics.div)({
    ...{ class: "fixed top-0 left-0 w-[100vw] h-[100vh] flex flex-col justify-center items-center font-semibold text-yellow-500 text-4xl" },
    ...{ class: ({ 'bg-white/50': __VLS_ctx.isPause }) },
});
/** @type {__VLS_StyleScopedClasses['fixed']} */ ;
/** @type {__VLS_StyleScopedClasses['top-0']} */ ;
/** @type {__VLS_StyleScopedClasses['left-0']} */ ;
/** @type {__VLS_StyleScopedClasses['w-[100vw]']} */ ;
/** @type {__VLS_StyleScopedClasses['h-[100vh]']} */ ;
/** @type {__VLS_StyleScopedClasses['flex']} */ ;
/** @type {__VLS_StyleScopedClasses['flex-col']} */ ;
/** @type {__VLS_StyleScopedClasses['justify-center']} */ ;
/** @type {__VLS_StyleScopedClasses['items-center']} */ ;
/** @type {__VLS_StyleScopedClasses['font-semibold']} */ ;
/** @type {__VLS_StyleScopedClasses['text-yellow-500']} */ ;
/** @type {__VLS_StyleScopedClasses['text-4xl']} */ ;
/** @type {__VLS_StyleScopedClasses['bg-white/50']} */ ;
__VLS_asFunctionalElement1(__VLS_intrinsics.div, __VLS_intrinsics.div)({
    ...{ class: "h-[200px]" },
});
/** @type {__VLS_StyleScopedClasses['h-[200px]']} */ ;
if (!__VLS_ctx.isPause) {
    __VLS_asFunctionalElement1(__VLS_intrinsics.p, __VLS_intrinsics.p)({
        ...{ class: "animate-pulse" },
    });
    /** @type {__VLS_StyleScopedClasses['animate-pulse']} */ ;
}
let __VLS_0;
/** @ts-ignore @type { | typeof __VLS_components.Dialog | typeof __VLS_components.Dialog} */
Dialog;
// @ts-ignore
const __VLS_1 = __VLS_asFunctionalComponent1(__VLS_0, new __VLS_0({
    ...{ class: "w-[400px]" },
    header: "Tag IDs",
    closable: (false),
    closeOnEscape: (false),
    visible: (__VLS_ctx.visibleDialog),
    'pt:content:class': "min-h-[100px]",
    modal: true,
}));
const __VLS_2 = __VLS_1({
    ...{ class: "w-[400px]" },
    header: "Tag IDs",
    closable: (false),
    closeOnEscape: (false),
    visible: (__VLS_ctx.visibleDialog),
    'pt:content:class': "min-h-[100px]",
    modal: true,
}, ...__VLS_functionalComponentArgsRest(__VLS_1));
/** @type {__VLS_StyleScopedClasses['w-[400px]']} */ ;
const { default: __VLS_5 } = __VLS_3.slots;
__VLS_asFunctionalElement1(__VLS_intrinsics.div, __VLS_intrinsics.div)({
    ...{ class: "flex flex-col items-center justify-center gap-2" },
});
/** @type {__VLS_StyleScopedClasses['flex']} */ ;
/** @type {__VLS_StyleScopedClasses['flex-col']} */ ;
/** @type {__VLS_StyleScopedClasses['items-center']} */ ;
/** @type {__VLS_StyleScopedClasses['justify-center']} */ ;
/** @type {__VLS_StyleScopedClasses['gap-2']} */ ;
for (const [tag] of __VLS_vFor((__VLS_ctx.detected))) {
    __VLS_asFunctionalElement1(__VLS_intrinsics.p, __VLS_intrinsics.p)({
        ...{ onClick: (...[$event]) => {
                __VLS_ctx.aprilTagSelected = tag;
                // @ts-ignore
                [isPause, isPause, visibleDialog, detected, aprilTagSelected,];
            } },
        ...{ class: "font-semibold border border-gray-300 rounded-2xl p-4 w-full hover:bg-primary/50 cursor-pointer" },
        key: (tag.id),
        ...{ class: ({ 'bg-primary/50': __VLS_ctx.aprilTagSelected && __VLS_ctx.aprilTagSelected.id === tag.id }) },
    });
    /** @type {__VLS_StyleScopedClasses['font-semibold']} */ ;
    /** @type {__VLS_StyleScopedClasses['border']} */ ;
    /** @type {__VLS_StyleScopedClasses['border-gray-300']} */ ;
    /** @type {__VLS_StyleScopedClasses['rounded-2xl']} */ ;
    /** @type {__VLS_StyleScopedClasses['p-4']} */ ;
    /** @type {__VLS_StyleScopedClasses['w-full']} */ ;
    /** @type {__VLS_StyleScopedClasses['hover:bg-primary/50']} */ ;
    /** @type {__VLS_StyleScopedClasses['cursor-pointer']} */ ;
    /** @type {__VLS_StyleScopedClasses['bg-primary/50']} */ ;
    __VLS_asFunctionalElement1(__VLS_intrinsics.span, __VLS_intrinsics.span)({
        ...{ class: "font-bold text-lg text-primary" },
    });
    /** @type {__VLS_StyleScopedClasses['font-bold']} */ ;
    /** @type {__VLS_StyleScopedClasses['text-lg']} */ ;
    /** @type {__VLS_StyleScopedClasses['text-primary']} */ ;
    (tag.id);
    // @ts-ignore
    [aprilTagSelected, aprilTagSelected,];
}
{
    const { footer: __VLS_6 } = __VLS_3.slots;
    let __VLS_7;
    /** @ts-ignore @type { | typeof __VLS_components.Button} */
    Button;
    // @ts-ignore
    const __VLS_8 = __VLS_asFunctionalComponent1(__VLS_7, new __VLS_7({
        ...{ 'onClick': {} },
        label: "Cancel",
        severity: "secondary",
        outlined: true,
    }));
    const __VLS_9 = __VLS_8({
        ...{ 'onClick': {} },
        label: "Cancel",
        severity: "secondary",
        outlined: true,
    }, ...__VLS_functionalComponentArgsRest(__VLS_8));
    let __VLS_12;
    const __VLS_13 = ({ click: {} },
        { onClick: (__VLS_ctx.rejectDetected) });
    var __VLS_10;
    var __VLS_11;
    let __VLS_14;
    /** @ts-ignore @type { | typeof __VLS_components.Button} */
    Button;
    // @ts-ignore
    const __VLS_15 = __VLS_asFunctionalComponent1(__VLS_14, new __VLS_14({
        ...{ 'onClick': {} },
        disabled: (!__VLS_ctx.aprilTagSelected),
        label: "Confirm",
    }));
    const __VLS_16 = __VLS_15({
        ...{ 'onClick': {} },
        disabled: (!__VLS_ctx.aprilTagSelected),
        label: "Confirm",
    }, ...__VLS_functionalComponentArgsRest(__VLS_15));
    let __VLS_19;
    const __VLS_20 = ({ click: {} },
        { onClick: (__VLS_ctx.confirmDetected) });
    var __VLS_17;
    var __VLS_18;
    // @ts-ignore
    [aprilTagSelected, rejectDetected, confirmDetected,];
}
// @ts-ignore
[];
var __VLS_3;
// @ts-ignore
[];
const __VLS_export = (await import('vue')).defineComponent({
    emits: {},
});
export default {};
//# sourceMappingURL=AprilTagDetector.vue.js.map