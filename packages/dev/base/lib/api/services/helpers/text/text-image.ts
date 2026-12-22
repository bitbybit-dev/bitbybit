import { InputError } from "../../../kernel-calls";
import { simplex } from "../../../models/simplex";
import type { VectorFont } from "../../../models/simplex";
import { trueTypeAdvance, trueTypeGlyph, trueTypeGlyphIndex } from "../files/truetype";
import type { TrueTypeFont } from "../files/truetype-types";
import type { RasterImage } from "../files/png-types";
import { WorkBudget } from "../files/work-budget";
import { strokeFontInk, strokeGlyph } from "./stroke-font";
import { accumulateEdge, accumulationOf, fillCoverage, outlinePolygon, pixelsOf, strokeCoverage } from "./text-image-raster";
import { TEXT_IMAGE_LEAST_WORK, TEXT_IMAGE_WORK_PER_PIXEL } from "./text-image.constants";
import type { PlacedGlyph, RasterPoint, RasterSize, TextFace, TextImageSpec, TextPlacement } from "./text-image-types";

const LINE_BREAKS = /\r\n?/g;

function linesOf(text: string): number[][] {
    return text.replace(LINE_BREAKS, "\n").split("\n").map(line => Array.from(line, character => character.codePointAt(0)!));
}

function outlineFace(font: TrueTypeFont, spend: (units: number) => void): TextFace {
    return {
        descent: Math.max(0, -font.descender / font.capHeight),
        strokeWidth: 0,
        advance: code => trueTypeAdvance(font, trueTypeGlyphIndex(font, code)) / font.capHeight,
        top: code => trueTypeGlyph(font, trueTypeGlyphIndex(font, code)).contours.reduce((top, contour) => {
            spend(contour.length);
            return contour.reduce((highest, point) => Math.max(highest, point.y), top);
        }, 0) / font.capHeight,
    };
}

function strokeFace(font: VectorFont, strokeWidth: number): TextFace {
    return {
        descent: Math.max(0, -strokeFontInk(font).lowest),
        strokeWidth,
        advance: code => strokeGlyph(font, code).advance / font.height,
        top: code => strokeGlyph(font, code).strokes.reduce((top, stroke) => stroke.reduce((highest, point) => Math.max(highest, point[1]), top), 0) / font.height,
    };
}

function spent(work: WorkBudget, units: number, size: RasterSize): void {
    if (!work.spend(units)) {
        throw new InputError(`\`text\` needs more drawing than an image of ${size.width} by ${size.height} pixels allows; give it fewer or smaller letters.`, "text");
    }
}

function fittedScale(spec: TextImageSpec, block: RasterSize): number {
    const padding = spec.padding * Math.min(spec.width, spec.height);
    const width = spec.width - 2 * padding;
    const height = spec.height - 2 * padding;
    if (width <= 0 || height <= 0 || block.height <= 0) {
        return 0;
    }
    return block.width > 0 ? Math.min(width / block.width, height / block.height) : height / block.height;
}

function alignedStart(spec: TextImageSpec, content: number, line: number): number {
    if (spec.align === "center") {
        return (content - line) / 2;
    }
    return spec.align === "right" ? content - line : 0;
}

function placementOf(spec: TextImageSpec, face: TextFace): TextPlacement {
    const lines = linesOf(spec.text);
    const widths = lines.map(codes => codes.reduce((sum, code) => sum + face.advance(code), 0) + spec.letterSpacing * Math.max(0, codes.length - 1));
    const content = Math.max(0, ...widths);
    const firstTop = [...new Set(lines[0])].reduce((top, code) => Math.max(top, face.top(code)), 1);
    const block = { width: content + face.strokeWidth, height: firstTop + (lines.length - 1) * spec.lineSpacing + face.descent + face.strokeWidth };
    const scale = spec.letterHeight ?? fittedScale(spec, block);
    if (!(scale > 0)) {
        return { glyphs: [], scale: 0 };
    }
    const left = (spec.width - block.width * scale) / 2;
    const top = (spec.height - block.height * scale) / 2;
    const inset = face.strokeWidth / 2;
    const glyphs: PlacedGlyph[] = [];
    lines.forEach((codes, line) => {
        const baseline = top + (inset + firstTop + line * spec.lineSpacing) * scale;
        let x = inset + alignedStart(spec, content, widths[line]!);
        for (const code of codes) {
            glyphs.push({ code, x: left + x * scale, baseline });
            x += face.advance(code) + spec.letterSpacing;
        }
    });
    return { glyphs, scale };
}

function drawOutlines(font: TrueTypeFont, placement: TextPlacement, coverage: Float32Array, size: RasterSize, work: WorkBudget): void {
    const unit = placement.scale / font.capHeight;
    const accumulation = accumulationOf(size);
    for (const glyph of placement.glyphs) {
        for (const contour of trueTypeGlyph(font, trueTypeGlyphIndex(font, glyph.code)).contours) {
            spent(work, contour.length, size);
            let previous: RasterPoint | undefined;
            for (const point of outlinePolygon(contour, (placed): RasterPoint => [glyph.x + placed.x * unit, glyph.baseline - placed.y * unit])) {
                if (previous !== undefined) {
                    spent(work, 1 + accumulateEdge(accumulation, size, [previous, point]), size);
                }
                previous = point;
            }
        }
    }
    fillCoverage(accumulation, size, coverage);
}

function drawStrokes(face: TextFace, placement: TextPlacement, coverage: Float32Array, size: RasterSize, work: WorkBudget): void {
    const unit = placement.scale / simplex.height;
    const halfWidth = (face.strokeWidth * placement.scale) / 2;
    for (const glyph of placement.glyphs) {
        for (const stroke of strokeGlyph(simplex, glyph.code).strokes) {
            const points = stroke.map(([x, y]): RasterPoint => [glyph.x + x * unit, glyph.baseline - y * unit]);
            if (points.length === 1) {
                spent(work, strokeCoverage(coverage, size, [points[0]!, points[0]!], halfWidth), size);
            }
            for (let index = 1; index < points.length; index++) {
                spent(work, strokeCoverage(coverage, size, [points[index - 1]!, points[index]!], halfWidth), size);
            }
        }
    }
}

export function textImage(spec: TextImageSpec): RasterImage {
    const size = { width: spec.width, height: spec.height };
    const coverage = new Float32Array(spec.width * spec.height);
    const work = new WorkBudget(TEXT_IMAGE_LEAST_WORK + TEXT_IMAGE_WORK_PER_PIXEL * spec.width * spec.height);
    const face = spec.font === undefined ? strokeFace(simplex, spec.strokeWidth) : outlineFace(spec.font, units => spent(work, units, size));
    const placement = placementOf(spec, face);
    if (placement.scale > 0) {
        if (spec.font === undefined) {
            drawStrokes(face, placement, coverage, size, work);
        } else {
            drawOutlines(spec.font, placement, coverage, size, work);
        }
    }
    return { width: spec.width, height: spec.height, pixels: pixelsOf(coverage, spec) };
}
