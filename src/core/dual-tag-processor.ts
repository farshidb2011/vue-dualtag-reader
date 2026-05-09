export interface Point {
  x: number;
  y: number;
}

export interface SearchArea {
  polygon: Point[];
  idealPoint: Point;
  minDistance?: number;
  maxDistance?: number;
  searchLength?: number;
  searchWidth?: number;
}

export interface SearchAreaInfo {
  polygon: Point[];
  idealPoint: Point;
  tag41Id: number;
  matched: boolean;
}

export interface TagDetection {
  family: string;
  id: number;
  corners: Point[];
  center: Point;
  hamming?: number;
  decisionMargin?: number;
  confidence?: number;
  [key: string]: unknown;
}

export interface DualTagPair {
  tag41: TagDetection;
  tag52: TagDetection;
  confidence: number;
  searchArea: SearchArea;
}

export interface DualTagDetection extends TagDetection {
  family: 'dualTag';
  hammingDistance: number;
  decisionMargin: number;
  tag41: TagDetection;
  tag52: TagDetection;
  confidence: number;
  searchArea: SearchArea;
}

export interface VisualizationDetection {
  family: '_visualization';
  type: 'searchAreas';
  searchAreas: SearchAreaInfo[];
}

export interface DualTagProcessorConfig {
  baseSearchHeight?: number;
  aspectRatio?: number;
  verticalOffset?: number;
  sizeRatioTolerance?: number;
  expectedSizeRatio?: number;
  minConfidence?: number;
  showSearchAreas?: boolean;
  searchAreaColor?: string;
  searchBorderColor?: string;
  idealPointColor?: string;
}

type CanvasLike = HTMLCanvasElement | OffscreenCanvas | null | undefined;

export class DualTagProcessor {
  public readonly TAG_52H13_MAX_ID = 48714;
  public config: Required<DualTagProcessorConfig>;

  constructor() {
    this.config = {
      baseSearchHeight: 120,
      aspectRatio: 0.75,
      verticalOffset: 1.5,
      sizeRatioTolerance: 0.3,
      expectedSizeRatio: 0.97,
      minConfidence: 0.01,
      showSearchAreas: true,
      searchAreaColor: 'rgba(0, 255, 0, 0.2)',
      searchBorderColor: 'rgba(0, 255, 0, 0.8)',
      idealPointColor: 'rgba(255, 0, 0, 0.8)'
    };

    console.log('DualTagProcessor: Using orientation-based ROI search (looking ABOVE 41h12 tags)');
  }

  public processDetections(
    detections: TagDetection[] | null | undefined,
    canvas?: CanvasLike,
  ): Array<TagDetection | DualTagDetection | VisualizationDetection> {
    if (!detections || detections.length === 0) {
      return detections ?? [];
    }

    const tags41h12 = detections.filter(tag => tag.family === 'tagStandard41h12');
    const tags52h13 = detections.filter(tag => tag.family === 'tagStandard52h13');

    if (tags41h12.length === 0 || tags52h13.length === 0) {
      return detections;
    }

    const validPairs = this.findValidPairs(tags41h12, tags52h13);
    const usedTagIds = new Set<string>();

    validPairs.forEach(pair => {
      usedTagIds.add(`tagStandard41h12_${pair.tag41.id}`);
      usedTagIds.add(`tagStandard52h13_${pair.tag52.id}`);
    });

    const nonPairedTags = detections.filter(tag =>
      tag.family !== 'tagStandard41h12' &&
      tag.family !== 'tagStandard52h13' ||
      !usedTagIds.has(`${tag.family}_${tag.id}`)
    );

    const processedDetections: Array<TagDetection | DualTagDetection | VisualizationDetection> = [
      ...nonPairedTags
    ];

    validPairs.forEach(pair => {
      processedDetections.push({
        family: 'dualTag',
        id: this.decodePair(pair.tag41.id, pair.tag52.id) ?? 0,
        corners: this.calculateCombinedCorners(pair.tag41, pair.tag52),
        center: this.calculateMidpoint(pair.tag41.center, pair.tag52.center),
        hammingDistance: Math.max(pair.tag41.hamming ?? 0, pair.tag52.hamming ?? 0),
        decisionMargin: Math.min(pair.tag41.decisionMargin ?? 0, pair.tag52.decisionMargin ?? 0),
        tag41: pair.tag41,
        tag52: pair.tag52,
        confidence: pair.confidence,
        searchArea: pair.searchArea
      });
    });

    if (this.config.showSearchAreas && canvas && typeof canvas.getContext === 'function') {
      const searchAreas: SearchAreaInfo[] = tags41h12.map(tag41 => {
        const size41 = this.calculateTagSize(tag41);
        const orientationInfo = this.getTagOrientation(tag41);
        const searchArea = this.calculateSearchArea(tag41, orientationInfo, size41);

        return {
          polygon: searchArea.polygon,
          idealPoint: searchArea.idealPoint,
          tag41Id: tag41.id,
          matched: usedTagIds.has(`tagStandard41h12_${tag41.id}`)
        };
      });

      if (searchAreas.length > 0) {
        processedDetections.push({
          family: '_visualization',
          type: 'searchAreas',
          searchAreas
        });
      }
    }

    return processedDetections;
  }

  public findValidPairs(tags41h12: TagDetection[], tags52h13: TagDetection[]): DualTagPair[] {
    const validPairs: DualTagPair[] = [];
    const usedTag52Ids = new Set<number>();

    for (const tag41 of tags41h12) {
      const size41 = this.calculateTagSize(tag41);
      const orientationInfo = this.getTagOrientation(tag41);
      const searchArea = this.calculateSearchArea(tag41, orientationInfo, size41);

      let bestMatch: DualTagPair | null = null;
      let bestDistance = Infinity;

      for (const tag52 of tags52h13) {
        if (usedTag52Ids.has(tag52.id)) {
          continue;
        }

        if (!this.isPointInPolygon(tag52.center, searchArea.polygon)) {
          continue;
        }

        const size52 = this.calculateTagSize(tag52);
        const sizeRatio = size41 / size52;
        const expectedRatio = this.config.expectedSizeRatio;
        const ratioDeviation = Math.abs(sizeRatio - expectedRatio) / expectedRatio;

        if (ratioDeviation > this.config.sizeRatioTolerance) {
          continue;
        }

        const distance = this.calculateDistance(tag52.center, searchArea.idealPoint);

        if (distance < bestDistance) {
          bestDistance = distance;
          bestMatch = {
            tag41,
            tag52,
            confidence: 0.7,
            searchArea
          };
        }
      }

      if (bestMatch) {
        validPairs.push(bestMatch);
        usedTag52Ids.add(bestMatch.tag52.id);
      }
    }

    return validPairs;
  }

  public calculateSearchArea(tag: TagDetection, orientation: { upVector: Point; rightVector: Point }, tagSize: number): SearchArea {
    const { upVector } = orientation;
    const corners = tag.corners;
    const topEdgeLength = this.calculateDistance(corners[0], corners[1]);
    const leftEdgeLength = this.calculateDistance(corners[0], corners[3]);
    const rightEdgeLength = this.calculateDistance(corners[1], corners[2]);
    const sideEdgeLength = (leftEdgeLength + rightEdgeLength) / 2;
    const searchLength = sideEdgeLength * 2.5;

    const topCenter = {
      x: (corners[0].x + corners[1].x) / 2,
      y: (corners[0].y + corners[1].y) / 2
    };

    const nearLeft = { x: corners[0].x, y: corners[0].y };
    const nearRight = { x: corners[1].x, y: corners[1].y };
    const farLeft = {
      x: nearLeft.x + upVector.x * searchLength,
      y: nearLeft.y + upVector.y * searchLength
    };
    const farRight = {
      x: nearRight.x + upVector.x * searchLength,
      y: nearRight.y + upVector.y * searchLength
    };

    return {
      polygon: [nearLeft, nearRight, farRight, farLeft],
      idealPoint: {
        x: topCenter.x + upVector.x * (searchLength / 2),
        y: topCenter.y + upVector.y * (searchLength / 2)
      },
      minDistance: 0,
      maxDistance: searchLength
    };
  }

  public getTagOrientation(tag: TagDetection): { rightVector: Point; upVector: Point } {
    const corners = tag.corners;
    const topEdgeX = corners[1].x - corners[0].x;
    const topEdgeY = corners[1].y - corners[0].y;
    const leftEdgeX = corners[3].x - corners[0].x;
    const leftEdgeY = corners[3].y - corners[0].y;
    const topEdgeLength = Math.sqrt(topEdgeX * topEdgeX + topEdgeY * topEdgeY);
    const leftEdgeLength = Math.sqrt(leftEdgeX * leftEdgeX + leftEdgeY * leftEdgeY);

    return {
      rightVector: {
        x: topEdgeX / topEdgeLength,
        y: topEdgeY / topEdgeLength
      },
      upVector: {
        x: -leftEdgeX / leftEdgeLength,
        y: -leftEdgeY / leftEdgeLength
      }
    };
  }

  public isPointInPolygon(point: Point, polygon: Point[]): boolean {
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

  public decodePair(tag41Id: number, tag52Id: number): number | null {
    if (tag52Id < 0 || tag52Id >= this.TAG_52H13_MAX_ID) {
      return null;
    }
    return (tag41Id * this.TAG_52H13_MAX_ID) + tag52Id;
  }

  public calculateTagSize(tag: TagDetection): number {
    const corners = tag.corners;
    const width = this.calculateDistance(corners[0], corners[1]);
    const height = this.calculateDistance(corners[0], corners[3]);
    return (width + height) / 2;
  }

  public calculateDistance(p1: Point, p2: Point): number {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  public calculateMidpoint(p1: Point, p2: Point): Point {
    return {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2
    };
  }

  public calculateCombinedCorners(tag41: TagDetection, tag52: TagDetection): Point[] {
    const allPoints = [...tag41.corners, ...tag52.corners];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const point of allPoints) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }

    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY }
    ];
  }

  public drawSearchAreas(canvas: HTMLCanvasElement, searchAreas: SearchAreaInfo[]): void {
    if (!canvas || !canvas.getContext) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    searchAreas.forEach(area => {
      ctx.fillStyle = this.config.searchAreaColor;
      ctx.strokeStyle = this.config.searchBorderColor;
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(area.polygon[0].x, area.polygon[0].y);
      for (let i = 1; i < area.polygon.length; i++) {
        ctx.lineTo(area.polygon[i].x, area.polygon[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = this.config.idealPointColor;
      ctx.beginPath();
      ctx.arc(area.idealPoint.x, area.idealPoint.y, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'white';
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 1;
      ctx.font = '12px Arial';
      ctx.textAlign = 'center';

      const text = `Tag41: ${area.tag41Id} ${area.matched ? '(Matched)' : ''}`;
      const textX = (area.polygon[2].x + area.polygon[3].x) / 2;
      const textY = (area.polygon[2].y + area.polygon[3].y) / 2;

      ctx.strokeText(text, textX, textY);
      ctx.fillText(text, textX, textY);
    });
  }
}
