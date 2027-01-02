import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";

export function roundedRect(canvas: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
    const corner = clamped(radius, 0, Math.max(0, Math.min(width, height) / 2));
    const [right, bottom] = [x + width, y + height];
    canvas.beginPath();
    canvas.moveTo(x + corner, y);
    canvas.arcTo(right, y, right, bottom, corner);
    canvas.arcTo(right, bottom, x, bottom, corner);
    canvas.arcTo(x, bottom, x, y, corner);
    canvas.arcTo(x, y, right, y, corner);
    canvas.closePath();
}
