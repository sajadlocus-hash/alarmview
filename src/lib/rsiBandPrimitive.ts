import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';

interface BandCoords {
  topY: number;
  bottomY: number;
}

/**
 * TradingView-accurate RSI middle channel band (30..70 soft purple background)
 * rendered natively on the Lightweight Charts Pane 1 canvas behind grid/lines/curve.
 */
export class RsiBandPrimitive implements ISeriesPrimitive<Time> {
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _upper: number;
  private _lower: number;
  private _fillColor: string;
  private _coords: BandCoords | null = null;
  private readonly _paneViews: readonly IPrimitivePaneView[];

  constructor(
    upper = 70,
    lower = 30,
    fillColor = 'rgba(126, 87, 194, 0.10)',
  ) {
    this._upper = upper;
    this._lower = lower;
    this._fillColor = fillColor;

    const getCoords = () => this._coords;
    const getFill = () => this._fillColor;

    const renderer: IPrimitivePaneRenderer = {
      draw(target) {
        const coords = getCoords();
        if (!coords) return;
        target.useBitmapCoordinateSpace((scope) => {
          const ctx = scope.context;
          const y1 = Math.round(coords.topY * scope.verticalPixelRatio);
          const y2 = Math.round(coords.bottomY * scope.verticalPixelRatio);
          const rectTop = Math.min(y1, y2);
          const rectH = Math.abs(y2 - y1);
          if (rectH <= 0) return;
          ctx.save();
          ctx.fillStyle = getFill();
          ctx.fillRect(0, rectTop, scope.bitmapSize.width, rectH);
          ctx.restore();
        });
      },
    };

    const paneView: IPrimitivePaneView = {
      zOrder(): PrimitivePaneViewZOrder {
        return 'bottom';
      },
      renderer() {
        return renderer;
      },
    };

    this._paneViews = [paneView];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._series = param.series;
    this.updateAllViews();
  }

  detached(): void {
    this._series = null;
    this._coords = null;
  }

  updateAllViews(): void {
    if (!this._series) {
      this._coords = null;
      return;
    }
    const yUpper = this._series.priceToCoordinate(this._upper);
    const yLower = this._series.priceToCoordinate(this._lower);
    if (
      yUpper === null ||
      yLower === null ||
      !Number.isFinite(yUpper) ||
      !Number.isFinite(yLower)
    ) {
      this._coords = null;
      return;
    }
    this._coords = {
      topY: Number(yUpper),
      bottomY: Number(yLower),
    };
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViews;
  }

  setOptions(upper: number, lower: number, fillColor: string): void {
    this._upper = upper;
    this._lower = lower;
    this._fillColor = fillColor;
    this.updateAllViews();
  }
}
