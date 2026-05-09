import type { TagDetection } from './dual-tag-processor';

export type PendingRequestType = 'initialize' | 'setup' | 'addFamily' | 'setParameters' | 'detect' | 'cleanup';

export interface PendingRequest {
  type: PendingRequestType;
  resolve: (value?: any) => void;
  reject: (reason?: any) => void;
}

export interface AprilTagDetectorCallbacks {
  onInitialized?: () => void;
  onDetectionResult?: (detections: TagDetection[], processingTime: number) => void;
  onError?: (error: string | Error) => void;
}

export interface SetupParams {
  quadDecimate?: number;
  quadSigma?: number;
  refineEdges?: boolean;
  decodeSharpening?: number;
}

interface WorkerMessage {
  type: string;
  detections?: TagDetection[];
  processingTime?: number;
  message?: string;
  error?: unknown;
}

export interface DetectorStatus {
  initialized: boolean;
  initializing: boolean;
  busy: boolean;
  lastDetectionTime: number;
  processingTime: number;
}

const WORKER_SCRIPT_URL = new URL('../scripts/detector-worker.js', import.meta.url);

export class AprilTagDetectorManager {
  public worker: Worker | null;
  public initialized: boolean;
  public initializing: boolean;
  public pendingRequests: PendingRequest[];
  public callbacks: AprilTagDetectorCallbacks;
  public lastDetectionTime: number;
  public processingTime: number;
  public workerBusy: boolean;
  public activeFamilies: string[];

  constructor() {
    this.worker = null;
    this.initialized = false;
    this.initializing = false;
    this.pendingRequests = [];
    this.callbacks = {};
    this.lastDetectionTime = 0;
    this.processingTime = 0;
    this.workerBusy = false;
    this.activeFamilies = [];
  }

  public async initialize(callbacks: AprilTagDetectorCallbacks = {}): Promise<void> {
    if (this.initialized) {
      return Promise.resolve();
    }

    if (this.initializing) {
      return new Promise((resolve, reject) => {
        this.pendingRequests.push({ type: 'initialize', resolve, reject });
      });
    }

    this.initializing = true;
    this.callbacks = {
      ...this.callbacks,
      ...callbacks
    };

    return new Promise((resolve, reject) => {
      try {
        console.log('Creating worker...');
        this.worker = new Worker(WORKER_SCRIPT_URL, { type: 'classic' });
        console.log('Worker created successfully');

        this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
          this._handleWorkerMessage(event);
        };

        this.worker.onerror = (error: ErrorEvent) => {
          this.initializing = false;
          const errorMsg = `Worker error: ${error.message || 'unknown error'} at ${error.filename}:${error.lineno}`;
          console.error(errorMsg, error);
          this.callbacks.onError?.(new Error(errorMsg));
          reject(new Error(errorMsg));
        };

        this.pendingRequests.push({ type: 'initialize', resolve, reject });
      } catch (error) {
        this.initializing = false;
        console.error('Failed to initialize detector worker:', error);
        reject(error);
      }
    });
  }

  private _handleWorkerMessage(event: MessageEvent<WorkerMessage>): void {
    const message = event.data;

    switch (message.type) {
      case 'initialized':
        this._handleInitialized();
        break;

      case 'setup-complete':
        this._resolveRequest('setup', message);
        break;

      case 'family-added':
        this._resolveRequest('addFamily', message);
        break;

      case 'parameters-set':
        this._resolveRequest('setParameters', message);
        break;

      case 'detection-result':
        this.workerBusy = false;
        this.processingTime = message.processingTime ?? 0;
        this._resolveRequest('detect', message);
        if (message.detections && this.callbacks.onDetectionResult) {
          this.callbacks.onDetectionResult(message.detections, this.processingTime);
        }
        break;

      case 'cleanup-complete':
        this._resolveRequest('cleanup', message);
        break;

      case 'busy':
        console.log('Detector worker is busy, skipping this detection');
        this.workerBusy = true;
        this._resolveRequest('detect', { detections: [] });
        break;

      case 'error':
        console.error(`Worker error: ${message.message}`, message.error);
        if (this.callbacks.onError) {
          this.callbacks.onError(message.message ?? 'Unknown worker error');
        }
        this._rejectRequest(null, new Error(message.message ?? 'Worker error'));
        break;

      default:
        console.warn('Unknown message from worker:', message);
        break;
    }
  }

  private _handleInitialized(): void {
    this.initialized = true;
    this.initializing = false;
    console.log('AprilTag detector worker initialized');
    this.callbacks.onInitialized?.();
    this._resolveRequest('initialize');
  }

  private _resolveRequest(type: PendingRequestType, data?: unknown): void {
    const index = this.pendingRequests.findIndex(req => req.type === type);
    if (index !== -1) {
      const request = this.pendingRequests.splice(index, 1)[0];
      request.resolve(data);
    }
  }

  private _rejectRequest(type: PendingRequestType | null, error: Error): void {
    const requests = type
      ? this.pendingRequests.filter(req => req.type === type)
      : [...this.pendingRequests];

    for (const request of requests) {
      const index = this.pendingRequests.indexOf(request);
      if (index !== -1) {
        this.pendingRequests.splice(index, 1);
        request.reject(error);
      }
    }
  }

  public setupDetector(family = 'tag36h11', params: SetupParams | null = null): Promise<void> {
    if (!this.initialized || !this.worker) {
      return Promise.reject(new Error('Detector not initialized. Call initialize() first.'));
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.push({ type: 'setup', resolve, reject });
      this.worker!.postMessage({ type: 'setup', family, params });
    });
  }

  public addFamily(family: string, hammingDist = 0): Promise<void> {
    if (!this.initialized || !this.worker) {
      return Promise.reject(new Error('Detector not initialized. Call initialize() first.'));
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.push({ type: 'addFamily', resolve, reject });
      this.worker!.postMessage({ type: 'addFamily', family, hammingDist });
    });
  }

  public setParameters(params: SetupParams = {}): Promise<void> {
    if (!this.initialized || !this.worker) {
      return Promise.reject(new Error('Detector not initialized. Call initialize() first.'));
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.push({ type: 'setParameters', resolve, reject });
      this.worker!.postMessage({ type: 'setParameters', params });
    });
  }

  public detect(imageData: ImageData | Uint8Array | Uint8ClampedArray, width: number, height: number): Promise<TagDetection[]> {
    if (!this.initialized || !this.worker) {
      console.warn('Detect called when detector is not fully initialized');
      return Promise.resolve([]);
    }

    if (this.workerBusy) {
      return Promise.resolve([]);
    }

    this.workerBusy = true;
    this.lastDetectionTime = performance.now();

    return new Promise((resolve, reject) => {
      try {
        if (!this.initialized || !this.worker) {
          this.workerBusy = false;
          resolve([]);
          return;
        }

        this.pendingRequests.push({ type: 'detect', resolve, reject });

        let bufferCopy: ArrayBuffer;
        if (imageData instanceof ImageData) {
          bufferCopy = (imageData.data.buffer as ArrayBuffer).slice(0);
        } else if (imageData instanceof Uint8Array || imageData instanceof Uint8ClampedArray) {
          bufferCopy = (imageData.buffer as ArrayBuffer).slice(0);
        } else {
          this.workerBusy = false;
          reject(new Error('Invalid imageData type. Expected ImageData, Uint8Array, or Uint8ClampedArray.'));
          return;
        }

        this.worker!.postMessage({ type: 'detect', imageData: bufferCopy, width, height }, [bufferCopy]);
      } catch (error) {
        console.error('Unexpected error in detect:', error);
        this.workerBusy = false;
        resolve([]);
      }
    });
  }

  public cleanup(): Promise<void> {
    if (!this.initialized || !this.worker) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.push({ type: 'cleanup', resolve, reject });
      this.worker!.postMessage({ type: 'cleanup' });
      this.initialized = false;
      this.initializing = false;
      this.workerBusy = false;
    });
  }

  public cleanupDetector(): Promise<void> {
    if (!this.initialized || !this.worker) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const wrappedResolve = () => {
        this.initialized = false;
        this.workerBusy = false;
        resolve();
      };

      this.pendingRequests.push({ type: 'cleanup', resolve: wrappedResolve, reject });
      this.worker!.postMessage({ type: 'cleanup' });
    });
  }

  public getStatus(): DetectorStatus {
    return {
      initialized: this.initialized,
      initializing: this.initializing,
      busy: this.workerBusy,
      lastDetectionTime: this.lastDetectionTime,
      processingTime: this.processingTime
    };
  }

  public terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.initialized = false;
    this.initializing = false;
    this.workerBusy = false;
    this.pendingRequests = [];
  }
}
