import { MaybeRef, nextTick, onBeforeUnmount, ref, toValue } from "vue";
import {
  AprilTagDualDetector,
  AprilTagDualDetectorConfig,
} from "../core/apriltag-dual-detector";
import type { DualTagDetection, Point } from "../core/dual-tag-processor";

export const useDualTag = () => {
  let dualTagDetector: AprilTagDualDetector | null;
  let animatedId: number | undefined;
  let lastProccessTime = 0;
  let isProcessing = false;
  let scanningActive = false;
  const PROCESS_INTERVAL = 30;

  const canvas = ref<HTMLCanvasElement>();
  const video = ref<HTMLVideoElement>();

  // ─── Config ───────────────────────────────────────────────────────────────
  const TRACK_LOST_FRAMES = 8; // faster cleanup
  const MAX_TRACK_DISTANCE = 150;

  interface TrackedDetection extends DualTagDetection {
    lostFrames: number;
    vx: number;
    vy: number; // velocity for prediction
  }

  const trackedDetections = new Map<number, TrackedDetection>();
  let lastRenderTime = 0; // for delta-time smoothing

  // ─── Helpers ──────────────────────────────────────────────────────────────
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  function dist2(a: Point, b: Point) {
    const dx = a.x - b.x,
      dy = a.y - b.y;
    return dx * dx + dy * dy; // skip sqrt — compare squared
  }

  // ─── Tracker  (call once per new detection batch from worker) ─────────────
  function updateTrackedDetections(detections: DualTagDetection[]): void {
    const seen = new Set<number>();

    for (const det of detections) {
      const t = trackedDetections.get(det.id);

      if (!t) {
        trackedDetections.set(det.id, {
          ...structuredClone(det),
          lostFrames: 0,
          vx: 0,
          vy: 0,
        });
      } else {
        if (dist2(t.center, det.center) > MAX_TRACK_DISTANCE ** 2) {
          // Hard snap on teleport, reset velocity
          Object.assign(t, structuredClone(det), {
            vx: 0,
            vy: 0,
            lostFrames: 0,
          });
        } else {
          // Store velocity (delta per detection cycle)
          t.vx = det.center.x - t.center.x;
          t.vy = det.center.y - t.center.y;
          // Snap target directly — smoothing happens in renderFrame via dt
          t.center.x = det.center.x;
          t.center.y = det.center.y;
          t.corners = det.corners; // take raw corners, render loop smooths them
          t.confidence = det.confidence;
          t.lostFrames = 0;
        }
      }
      seen.add(det.id);
    }

    for (const [id, t] of trackedDetections) {
      if (!seen.has(id) && ++t.lostFrames > TRACK_LOST_FRAMES)
        trackedDetections.delete(id);
    }
  }

  // ─── Smoothed display state (lives at 60fps) ──────────────────────────────
  interface DisplayState {
    center: Point;
    corners: Point[];
    confidence: number;
    lostFrames: number;
  }

  const displayStates = new Map<number, DisplayState>();

  // Called every rAF — interpolates display toward tracker target
  function tickDisplayStates(dt: number) {
    const t = Math.min(1, dt * 0.025); // ~25px/ms feel — tune this single value

    for (const [id, tracked] of trackedDetections) {
      let ds = displayStates.get(id);

      if (!ds) {
        displayStates.set(id, {
          center: { ...tracked.center },
          corners: tracked.corners.map((c) => ({ ...c })),
          confidence: tracked.confidence,
          lostFrames: tracked.lostFrames,
        });
        continue;
      }

      ds.lostFrames = tracked.lostFrames;
      ds.confidence = lerp(ds.confidence, tracked.confidence, t);
      ds.center.x = lerp(ds.center.x, tracked.center.x, t);
      ds.center.y = lerp(ds.center.y, tracked.center.y, t);
      ds.corners = ds.corners.map((c, i) => ({
        x: lerp(c.x, tracked.corners[i].x, t),
        y: lerp(c.y, tracked.corners[i].y, t),
      }));
    }

    // Remove display states for gone tracks
    for (const id of displayStates.keys()) {
      if (!trackedDetections.has(id)) displayStates.delete(id);
    }
  }

  // ─── Renderer (runs at 60fps) ─────────────────────────────────────────────
  function drawDualTags(
    detections: DualTagDetection[], // raw from worker — update tracker
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    now: number, // pass performance.now() from renderFrame
  ) {
    // 1. Feed new detections into tracker (cheap — just map updates)
    updateTrackedDetections(detections);

    // 2. Advance display states by real elapsed time
    const dt = now - lastRenderTime;
    lastRenderTime = now;
    tickDisplayStates(dt);

    // 3. Draw from smoothed display states
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const [id, ds] of displayStates) {
      const alpha = 1 - ds.lostFrames / TRACK_LOST_FRAMES;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#0edd0e";
      ctx.fillStyle = "#006400";
      ctx.lineWidth = 2;

      ctx.beginPath();
      ds.corners.forEach((c, i) =>
        i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y),
      );
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 0.5;
      ctx.fill();
      ctx.globalAlpha = alpha;

      for (const c of ds.corners) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(ds.center.x, ds.center.y, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = "bold 16px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0edd0e";
      ctx.fillText(`#${id}`, ds.center.x, ds.center.y - 13);
      ctx.fillText(ds.confidence.toFixed(2), ds.center.x, ds.center.y + 13);
    }

    ctx.globalAlpha = 1;
  }
  function clearCanvas(ctx: CanvasRenderingContext2D) {
    if (!canvas.value) {
      return;
    }

    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, canvas.value.width, canvas.value.height);
  }

  const detect = async () => {
    try {
      if (dualTagDetector === null) {
        throw new Error("Must create instace of DualTagDetector");
      }
      if (!canvas.value || !video.value) {
        throw new Error("Canvas or Video refs not provided");
      }
      isProcessing = true;
      await dualTagDetector.detect(
        canvas.value,
        video.value.videoWidth,
        video.value.videoHeight,
      );
    } catch (error) {
      console.error("Error in detect:", error);
    } finally {
      isProcessing = false;
    }
  };

  const stopScanner = () => {
    scanningActive = false;
    if (animatedId) {
      cancelAnimationFrame(animatedId);
      animatedId = undefined;
    }
  };

  const startScanner = async () => {
    try {
      if (dualTagDetector === null) {
        throw new Error("dualTagDetector is null");
      }
      stopScanner();
      if (dualTagDetector.isReady()) {
        scanningActive = true;
        const scan = async (currentTime: number) => {
          if (!scanningActive) return;
          if (
            currentTime - lastProccessTime >= PROCESS_INTERVAL &&
            !isProcessing
          ) {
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
    if (dualTagDetector !== null) {
      if (dualTagDetector.detectorManager !== null) {
        dualTagDetector.detectorManager.terminate();
      }
      dualTagDetector = null;
    }
  });

  const initDualDetector = async (
    canvasEl: MaybeRef<HTMLCanvasElement>,
    videoEl: MaybeRef<HTMLVideoElement>,
    config: AprilTagDualDetectorConfig,
  ) => {
    canvas.value = toValue(canvasEl);
    video.value = toValue(videoEl);
    nextTick(() => {
      console.log(canvas.value);
    });
    const DEFAULT_CONFIG: AprilTagDualDetectorConfig = {
      showSearchAreas: true,
      sizeRatioTolerance: 0.3,
      expectedSizeRatio: 0.97,
      minConfidence: 0.01,
    };
    dualTagDetector = new AprilTagDualDetector({
      ...DEFAULT_CONFIG,
      ...config,
    });
    await dualTagDetector.initialize();

    // Set canvas dimensions to match video when available
    if (video.value && canvas.value) {
      const updateCanvasSize = () => {
        if (video.value && canvas.value) {
          canvas.value.width = video.value.videoWidth;
          canvas.value.height = video.value.videoHeight;
        }
      };

      // Set initial size
      updateCanvasSize();

      // Update size when video metadata loads
      video.value.addEventListener("loadedmetadata", updateCanvasSize);
    }
  };

  return {
    initDualDetector,
    drawDualTags,
    clearCanvas,
    startScanner,
    stopScanner,
  };
};
