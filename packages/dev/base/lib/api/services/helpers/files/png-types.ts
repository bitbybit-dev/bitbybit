export interface RasterImage {
    readonly width: number;
    readonly height: number;
    readonly pixels: Uint8Array;
}
