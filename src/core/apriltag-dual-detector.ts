import { AprilTagDetectorManager } from './detector-manager';
import { DualTagProcessor, DualTagDetection, SearchArea, Point, TagDetection, VisualizationDetection } from './dual-tag-processor';

export interface AprilTagDualDetectorConfig {
  quadDecimate?: number;
  quadSigma?: number;
  refineEdges?: boolean;
  decodeSharpening?: number;
  hammingDistance?: number;
  sizeRatioTolerance?: number;
  expectedSizeRatio?: number;
  minConfidence?: number;
  showSearchAreas?: boolean;
  baseSearchHeight?: number;
  aspectRatio?: number;
  verticalOffset?: number;
  searchAreaColor?: string;
  searchBorderColor?: string;
  idealPointColor?: string;
  dualTagColor?: string;
  onInitialized?: () => void;
  onDetection?: (detections: DualTagDetection[]) => void;
  onError?: (error: Error | string) => void;
  onDualTagFound?: (dualTags: DualTagDetection[]) => void;
  onSearchAreaCalculated?: (searchAreas: SearchArea[]) => void;
}

export interface DetectionStats {
  totalDetections: number;
  dualTagsFound: number;
  averageProcessingTime: number;
  lastProcessingTime: number;
}

export interface FrameProcessingResult {
  dualTags: DualTagDetection[];
  processingTime: number;
  timestamp: number;
  frameStats: {
    totalDualTags: number;
    validPairs: number;
  };
}

export interface DualTagValidationResult {
  valid: boolean;
  reason?: string;
  sizeRatio?: number;
  deviation?: number;
  distance?: number;
  confidence?: number;
}

type ImageSource = ImageData | HTMLCanvasElement | HTMLVideoElement;

type ImageSourceWithDimensions = HTMLCanvasElement | HTMLVideoElement;

export class AprilTagDualDetector {
  public detectorManager: AprilTagDetectorManager | null;
  public dualTagProcessor: DualTagProcessor | null;
  public initialized: boolean;
  public config: AprilTagDualDetectorConfig;
  public lastDetections: DualTagDetection[];
  public detectionStats: DetectionStats;

  public readonly TAG_52H13_MAX_ID = 48714;
  public readonly TAG_FAMILIES = {
    TAG41H12: 'tagStandard41h12',
    TAG52H13: 'tagStandard52h13',
    DUAL_TAG: 'dualTag'
  } as const;

  constructor(config: AprilTagDualDetectorConfig = {}) {
    this.detectorManager = null;
    this.dualTagProcessor = null;
    this.initialized = false;
    this.config = {
      quadDecimate: 1.0,
      quadSigma: 0.0,
      refineEdges: true,
      decodeSharpening: 0.25,
      hammingDistance: 0,
      sizeRatioTolerance: 0.3,
      expectedSizeRatio: 0.97,
      minConfidence: 0.01,
      showSearchAreas: false,
      baseSearchHeight: 120,
      aspectRatio: 0.75,
      verticalOffset: 1.5,
      searchAreaColor: 'rgba(0, 255, 0, 0.2)',
      searchBorderColor: 'rgba(0, 255, 0, 0.8)',
      idealPointColor: 'rgba(255, 0, 0, 0.8)',
      dualTagColor: '#006400',
      onInitialized: undefined,
      onDetection: undefined,
      onError: undefined,
      onDualTagFound: undefined,
      onSearchAreaCalculated: undefined,
      ...config
    };
    this.lastDetections = [];
    this.detectionStats = {
      totalDetections: 0,
      dualTagsFound: 0,
      averageProcessingTime: 0,
      lastProcessingTime: 0
    };
  }

  public async initialize(): Promise<void> {
    if (this.initialized) {
      console.log('Dual tag detector already initialized');
      return;
    }

    try {
      this.dualTagProcessor = new DualTagProcessor();

      if (this.config.sizeRatioTolerance !== undefined) {
        this.dualTagProcessor.config.sizeRatioTolerance = this.config.sizeRatioTolerance;
      }
      if (this.config.expectedSizeRatio !== undefined) {
        this.dualTagProcessor.config.expectedSizeRatio = this.config.expectedSizeRatio;
      }
      if (this.config.minConfidence !== undefined) {
        this.dualTagProcessor.config.minConfidence = this.config.minConfidence;
      }
      if (this.config.showSearchAreas !== undefined) {
        this.dualTagProcessor.config.showSearchAreas = this.config.showSearchAreas;
      }

      this.detectorManager = new AprilTagDetectorManager();
      await this.detectorManager.initialize({
        onInitialized: () => {
          this.initialized = true;
          console.log('AprilTag dual detector initialized');
          this.config.onInitialized?.();
        },
        onDetectionResult: (detections) => {
          this._handleDetections(detections);
        },
        onError: (error) => {
          console.error('AprilTag detection error:', error);
          this.config.onError?.(typeof error === 'string' ? error : error instanceof Error ? error : new Error(String(error)));
        }
      });

      await this._setupDualTagDetector();
    } catch (error) {
      console.error('Failed to initialize dual tag detector:', error);
      return Promise.reject(error);
    }
  }

  private async _setupDualTagDetector(): Promise<void> {
    if (!this.detectorManager) {
      throw new Error('Detector manager is not initialized');
    }

    await this.detectorManager.setupDetector(this.TAG_FAMILIES.TAG41H12, {
      quadDecimate: this.config.quadDecimate,
      quadSigma: this.config.quadSigma,
      refineEdges: this.config.refineEdges,
      decodeSharpening: this.config.decodeSharpening
    });

    await this.detectorManager.addFamily(this.TAG_FAMILIES.TAG52H13, this.config.hammingDistance);
    this.detectorManager.activeFamilies = [this.TAG_FAMILIES.DUAL_TAG];
    console.log('Dual tag detector setup complete');
  }

  private _handleDetections(detections: unknown[]): void {
    const startTime = performance.now();

    if (!detections || detections.length === 0) {
      this.lastDetections = [];
      this.config.onDetection?.([]);
      return;
    }

    const filteredDetections = (detections as Array<{ family: string }> ).filter(det => {
      if (det.family === '_visualization') {
        return true;
      }
      return det.family === this.TAG_FAMILIES.TAG41H12 || det.family === this.TAG_FAMILIES.TAG52H13;
    });

    const processedDetections = this.dualTagProcessor?.processDetections(filteredDetections as any, null) ?? [];
    const finalDetections = processedDetections.filter((det): det is DualTagDetection | VisualizationDetection => {
      return det.family === '_visualization' || det.family === this.TAG_FAMILIES.DUAL_TAG;
    });

    const dualTags = finalDetections.filter(det => det.family === this.TAG_FAMILIES.DUAL_TAG) as DualTagDetection[];

    this.detectionStats.totalDetections++;
    this.detectionStats.dualTagsFound += dualTags.length;
    this.detectionStats.lastProcessingTime = performance.now() - startTime;
    this.detectionStats.averageProcessingTime =
      (this.detectionStats.averageProcessingTime * (this.detectionStats.totalDetections - 1) +
        this.detectionStats.lastProcessingTime) / this.detectionStats.totalDetections;

    this.lastDetections = dualTags;

    if (dualTags.length > 0) {
      this.config.onDualTagFound?.(dualTags);
    }
    this.config.onDetection?.(dualTags);
  }

  public async detect(imageSource: ImageSource, width?: number, height?: number): Promise<DualTagDetection[]> {
    if (!this.initialized || !this.detectorManager) {
      throw new Error('Detector not initialized. Call initialize() first.');
    }

    let imageData: ImageData;
    let imageWidth: number;
    let imageHeight: number;

    if (imageSource instanceof ImageData) {
      imageData = imageSource;
      imageWidth = imageData.width;
      imageHeight = imageData.height;
    } else if (imageSource instanceof HTMLCanvasElement) {
      const ctx = imageSource.getContext('2d');
      if (!ctx) {
        throw new Error("Can't get context from canvas 2D");
      }
      imageWidth = imageSource.width;
      imageHeight = imageSource.height;
      imageData = ctx.getImageData(0, 0, imageWidth, imageHeight);
    } else if (imageSource instanceof HTMLVideoElement) {
      const canvas = document.createElement('canvas');
      imageWidth = width || imageSource.videoWidth;
      imageHeight = height || imageSource.videoHeight;
      canvas.width = imageWidth;
      canvas.height = imageHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error("Can't get context from temporary video canvas");
      }
      ctx.drawImage(imageSource, 0, 0, imageWidth, imageHeight);
      imageData = ctx.getImageData(0, 0, imageWidth, imageHeight);
    } else {
      throw new Error('Unsupported image source type');
    }

    await this.detectorManager.detect(imageData, imageWidth, imageHeight);
    return this.lastDetections;
  }

  public getLastDetections(): DualTagDetection[] {
    return this.lastDetections;
  }

  public updateParameters(params: Partial<AprilTagDualDetectorConfig>): void {
    Object.assign(this.config, params);

    if (this.detectorManager && this.detectorManager.initialized) {
      this.detectorManager.setParameters({
        quadDecimate: this.config.quadDecimate,
        quadSigma: this.config.quadSigma,
        refineEdges: this.config.refineEdges,
        decodeSharpening: this.config.decodeSharpening
      });
    }

    if (this.dualTagProcessor) {
      if (params.sizeRatioTolerance !== undefined) {
        this.dualTagProcessor.config.sizeRatioTolerance = params.sizeRatioTolerance;
      }
      if (params.expectedSizeRatio !== undefined) {
        this.dualTagProcessor.config.expectedSizeRatio = params.expectedSizeRatio;
      }
      if (params.minConfidence !== undefined) {
        this.dualTagProcessor.config.minConfidence = params.minConfidence;
      }
      if (params.showSearchAreas !== undefined) {
        this.dualTagProcessor.config.showSearchAreas = params.showSearchAreas;
      }
    }
  }

  public async processFrame(imageSource: ImageSource, width?: number, height?: number): Promise<FrameProcessingResult> {
    const startTime = performance.now();

    try {
      const dualTags = await this.detect(imageSource, width, height);
      const processingTime = performance.now() - startTime;

      return {
        dualTags,
        processingTime,
        timestamp: Date.now(),
        frameStats: {
          totalDualTags: dualTags.length,
          validPairs: dualTags.filter(tag => tag.confidence > (this.config.minConfidence ?? 0)).length
        }
      };
    } catch (error) {
      this.config.onError?.(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  public validateDualTagPair(tag41: TagDetection | null, tag52: TagDetection | null): DualTagValidationResult {
    if (!tag41 || !tag52) {
      return { valid: false, reason: 'Missing tag data' };
    }

    if (tag41.family !== this.TAG_FAMILIES.TAG41H12) {
      return { valid: false, reason: 'Invalid tag41 family' };
    }

    if (tag52.family !== this.TAG_FAMILIES.TAG52H13) {
      return { valid: false, reason: 'Invalid tag52 family' };
    }

    const size41 = this._calculateTagSize(tag41);
    const size52 = this._calculateTagSize(tag52);
    const sizeRatio = size41 / size52;
    const expectedRatio = this.config.expectedSizeRatio ?? 1;
    const ratioDeviation = Math.abs(sizeRatio - expectedRatio) / expectedRatio;

    if (ratioDeviation > (this.config.sizeRatioTolerance ?? 0)) {
      return {
        valid: false,
        reason: 'Size ratio out of tolerance',
        sizeRatio,
        deviation: ratioDeviation
      };
    }

    const spatialValid = this._validateSpatialRelationship(tag41, tag52);
    if (!spatialValid.valid) {
      return spatialValid;
    }

    return {
      valid: true,
      sizeRatio,
      distance: spatialValid.distance,
      confidence: Math.min(tag41.decisionMargin ?? 0, tag52.decisionMargin ?? 0)
    };
  }

  private _calculateTagSize(tag: TagDetection): number {
    const corners = tag.corners;
    const width = this._calculateDistance(corners[0], corners[1]);
    const height = this._calculateDistance(corners[0], corners[3]);
    return (width + height) / 2;
  }

  private _calculateDistance(p1: Point, p2: Point): number {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private _validateSpatialRelationship(tag41: TagDetection, tag52: TagDetection): { valid: boolean; reason?: string; distance: number } {
    const distance = this._calculateDistance(tag41.center, tag52.center);
    if (tag52.center.y >= tag41.center.y) {
      return {
        valid: false,
        reason: 'Tag52 not positioned above Tag41',
        distance
      };
    }
    return { valid: true, distance };
  }

  public getDetectionStats(): DetectionStats & { successRate: number } {
    return {
      ...this.detectionStats,
      successRate: this.detectionStats.totalDetections > 0
        ? (this.detectionStats.dualTagsFound / this.detectionStats.totalDetections) * 100
        : 0
    };
  }

  public resetStats(): void {
    this.detectionStats = {
      totalDetections: 0,
      dualTagsFound: 0,
      averageProcessingTime: 0,
      lastProcessingTime: 0
    };
  }

  public getConfiguration(): AprilTagDualDetectorConfig {
    return { ...this.config };
  }

  public updateConfiguration(newConfig: Partial<AprilTagDualDetectorConfig>): void {
    Object.assign(this.config, newConfig);

    if (this.dualTagProcessor) {
      if (newConfig.sizeRatioTolerance !== undefined) {
        this.dualTagProcessor.config.sizeRatioTolerance = newConfig.sizeRatioTolerance;
      }
      if (newConfig.expectedSizeRatio !== undefined) {
        this.dualTagProcessor.config.expectedSizeRatio = newConfig.expectedSizeRatio;
      }
      if (newConfig.minConfidence !== undefined) {
        this.dualTagProcessor.config.minConfidence = newConfig.minConfidence;
      }
      if (newConfig.showSearchAreas !== undefined) {
        this.dualTagProcessor.config.showSearchAreas = newConfig.showSearchAreas;
      }
    }
  }

  public isReady(): boolean {
    return this.initialized && this.detectorManager?.initialized === true;
  }

  public getSupportedFamilies(): string[] {
    return [this.TAG_FAMILIES.TAG41H12, this.TAG_FAMILIES.TAG52H13];
  }

  public cleanup(): void {
    if (this.detectorManager) {
      this.detectorManager.cleanup();
    }
    this.initialized = false;
    this.lastDetections = [];
    this.resetStats();
    console.log('Dual tag detector cleaned up');
  }

  public static decodeDualTagId(dualTagId: number): { tag41Id: number; tag52Id: number } {
    const TAG_52H13_MAX_ID = 48714;
    const tag41Id = Math.floor(dualTagId / TAG_52H13_MAX_ID);
    const tag52Id = dualTagId % TAG_52H13_MAX_ID;
    return { tag41Id, tag52Id };
  }

  public static encodeDualTagId(tag41Id: number, tag52Id: number): number {
    const TAG_52H13_MAX_ID = 48714;
    if (tag52Id < 0 || tag52Id >= TAG_52H13_MAX_ID) {
      throw new Error(`Invalid tag52Id: ${tag52Id}. Must be between 0 and ${TAG_52H13_MAX_ID - 1}`);
    }
    return (tag41Id * TAG_52H13_MAX_ID) + tag52Id;
  }

  public static validateTagIds(tag41Id: number, tag52Id: number): { valid: boolean; errors: string[] } {
    const TAG_52H13_MAX_ID = 48714;
    const TAG_41H12_MAX_ID = 2015;
    const errors: string[] = [];

    if (!Number.isInteger(tag41Id) || tag41Id < 0) {
      errors.push('tag41Id must be a non-negative integer');
    } else if (tag41Id > TAG_41H12_MAX_ID) {
      errors.push(`tag41Id ${tag41Id} exceeds maximum value of ${TAG_41H12_MAX_ID}`);
    }

    if (!Number.isInteger(tag52Id) || tag52Id < 0) {
      errors.push('tag52Id must be a non-negative integer');
    } else if (tag52Id >= TAG_52H13_MAX_ID) {
      errors.push(`tag52Id ${tag52Id} must be less than ${TAG_52H13_MAX_ID}`);
    }

    return { valid: errors.length === 0, errors };
  }

  public static calculateSearchArea(tag41: DualTagDetection, config: { lengthFactor?: number } = {}): SearchArea {
    const lengthFactor = config.lengthFactor ?? 2.5;
    const corners = tag41.corners;
    const topEdgeX = corners[1].x - corners[0].x;
    const topEdgeY = corners[1].y - corners[0].y;
    const leftEdgeX = corners[3].x - corners[0].x;
    const leftEdgeY = corners[3].y - corners[0].y;
    const topEdgeLength = Math.sqrt(topEdgeX * topEdgeX + topEdgeY * topEdgeY);
    const rightVector = { x: topEdgeX / topEdgeLength, y: topEdgeY / topEdgeLength };
    const leftEdgeLength = Math.sqrt(leftEdgeX * leftEdgeX + leftEdgeY * leftEdgeY);
    const upVector = { x: -leftEdgeX / leftEdgeLength, y: -leftEdgeY / leftEdgeLength };
    const searchWidth = topEdgeLength;
    const searchLength = leftEdgeLength * lengthFactor;
    const topCenter = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
    const nearLeft = { x: corners[0].x, y: corners[0].y };
    const nearRight = { x: corners[1].x, y: corners[1].y };
    const farLeft = { x: nearLeft.x + upVector.x * searchLength, y: nearLeft.y + upVector.y * searchLength };
    const farRight = { x: nearRight.x + upVector.x * searchLength, y: nearRight.y + upVector.y * searchLength };
    return {
      polygon: [nearLeft, nearRight, farRight, farLeft],
      idealPoint: {
        x: topCenter.x + upVector.x * (searchLength / 2),
        y: topCenter.y + upVector.y * (searchLength / 2)
      },
      searchLength,
      searchWidth
    };
  }

  public static isPointInPolygon(point: Point, polygon: Point[]): boolean {
    const x = point.x;
    const y = point.y;
    let inside = false;

    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x;
      const yi = polygon[i].y;
      const xj = polygon[j].x;
      const yj = polygon[j].y;
      const intersect = ((yi > y) !== (yj > y)) &&
        (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }

    return inside;
  }

  public static getLibraryInfo() {
    return {
      name: 'AprilTag Dual Detector',
      version: '1.0.0',
      description: 'JavaScript library for detecting dual AprilTags using WebAssembly',
      supportedFamilies: ['tagStandard41h12', 'tagStandard52h13'],
      features: [
        'Orientation-based ROI search',
        'Size ratio validation',
        'Spatial validation',
        'ID encoding/decoding',
        'Search area visualization',
        'Performance statistics'
      ]
    };
  }
}
