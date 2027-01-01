import { interpolated } from "../geometry/scalars";
import { hexChannels } from "./color-forms";

const CHANNELS = 4;
const FULL_CHANNEL = 255;
const WHITE = [FULL_CHANNEL, FULL_CHANNEL, FULL_CHANNEL] as const;

export function rampPixels(colors: readonly string[], width: number): Uint8Array {
    const stops = colors.map(color => hexChannels(color) ?? WHITE);
    const pixels = new Uint8Array(width * CHANNELS).fill(FULL_CHANNEL);
    for (let pixel = 0; pixel < width; pixel++) {
        const along = pixel / Math.max(1, width - 1) * Math.max(0, stops.length - 1);
        const from = stops[Math.floor(along)] ?? WHITE;
        const to = stops[Math.ceil(along)] ?? from;
        from.forEach((channel, at) => {
            pixels[pixel * CHANNELS + at] = Math.round(interpolated(channel, to[at] ?? channel, along - Math.floor(along)));
        });
    }
    return pixels;
}
