import { GlobalCDNProvider } from "@bitbybit-dev/base";
import type { Wood } from "../shelf/shelf-types";
import { make } from "./elements";

const SIZE = 128;
const PATCH = 420;
const GAMMA = 2.2;

export function woodSwatch({ texture, tint, colour }: Wood): HTMLCanvasElement {
    const canvas = make("canvas", { width: SIZE, height: SIZE, className: "swatch" });
    canvas.style.backgroundColor = colour;
    const picture = new Image();
    picture.crossOrigin = "anonymous";
    picture.addEventListener("load", () => {
        const pen = canvas.getContext("2d");
        if (!pen) {
            return;
        }
        pen.translate(SIZE, 0);
        pen.rotate(Math.PI / 2);
        pen.drawImage(picture, 0, 0, PATCH, PATCH, 0, 0, SIZE, SIZE);
        const image = pen.getImageData(0, 0, SIZE, SIZE);
        for (let index = 0; index < image.data.length; index++) {
            const channel = index % 4;
            if (channel < 3) {
                const light = ((image.data[index] ?? 0) / 255) ** GAMMA * (tint[channel] ?? 1);
                image.data[index] = Math.min(light, 1) ** (1 / GAMMA) * 255;
            }
        }
        pen.putImageData(image, 0, 0);
    });
    picture.src = `${GlobalCDNProvider.BITBYBIT_CDN_URL}/textures/materials/${texture}/v1/base-color.jpg`;
    return canvas;
}
