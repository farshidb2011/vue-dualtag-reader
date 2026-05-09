<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { AprilTagDualDetector } from '@laptop/libs/apriltag-dual-detector'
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
const {
    init, start, stop, capture, isSupportTorch, torchToggle, torchOn, torchOff, record, pause, resume,
    container, video, canvas, image, torch, recording, videoBlob, isPause
} = useCamera();

const {
    aprilTagSelected,
    aprilTags
} = storeToRefs(scannerStore);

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
})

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
        } else {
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
    await start(ActionType.SCANNER)
    startScanner();
});

const detect = async () => {
    try {
        isProcessing = true;
        detected.value = await dualTagDetector.detect(canvas.value, video.value.videoWidth, video.value.videoHeight);
    } catch (error) {
        console.error("Error in detect:", error);
        detected.value = null;
    } finally {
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
                if (!scanningActive) return;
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
    } catch (error) {
        stopScanner();
        console.error("Error in startScanner:", error);
    }
};





onBeforeUnmount(() => {
    stopScanner();
    stop();
    dualTagDetector.detectorManager.terminate();
    dualTagDetector = null;

})


const confirmDetected = () => {
    aprilTags.value = detected.value;
    visibleDialog.value = false;
    stop();
    router.push({ name: 'laptop-home' })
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
</script>

<template>
    <div class="fixed w-[100vw] h-[100vh] overflow-hidden">
        <video ref="video" class="w-full rounded-xl" hidden autoplay></video>
        <canvas ref="canvas" class="fixed top-0 left-0 w-[100vw] h-[100vh] object-contain bg-black"></canvas>
        <div class="fixed top-0 left-0 w-[100vw] h-[100vh] flex flex-col justify-center items-center font-semibold text-yellow-500 text-4xl"
            :class="{ 'bg-white/50': isPause }">
            <div class="h-[200px]"></div>
            <p class="animate-pulse" v-if="!isPause">Tag Scaning...</p>
        </div>
    </div>
    <Dialog class="w-[400px]" header="Tag IDs" :closable="false" :close-on-escape="false"
        v-model:visible="visibleDialog" pt:content:class="min-h-[100px]" modal>
        <div class="flex flex-col items-center justify-center gap-2">
            <p class="font-semibold border border-gray-300 rounded-2xl p-4 w-full hover:bg-primary/50 cursor-pointer"
                v-for="tag in detected" :key="tag.id" @click="aprilTagSelected = tag"
                :class="{ 'bg-primary/50': aprilTagSelected && aprilTagSelected.id === tag.id }">
                Tag ID : <span class="font-bold text-lg text-primary">{{ tag.id }}</span>
            </p>
        </div>
        <template #footer>
            <Button label="Cancel" severity="secondary" outlined @click="rejectDetected" />
            <Button :disabled="!aprilTagSelected" label="Confirm" @click="confirmDetected" />
        </template>
    </Dialog>
</template>

<style scoped></style>