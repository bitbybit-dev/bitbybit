import { interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { LabelDraw, LabelEntry, LabelKind, LabelPicture, LabelText, LineOfText, MeasuredText } from "./scene-label-types";
import { ENTRY, FALLBACK_LETTER, GRIP, PLATE, READOUT, SIZE, SOLIDER_IN_LIGHT, TAG, UNIT_GAP } from "./scene-label.constants";
import { alphaInLight } from "./scene-light-mixing";
import { roundedRect } from "./scene-rounded-rect";
import type { SceneRgba, SceneTheme } from "./scene-style-types";
import { CHANNEL_TOP } from "./scene-style.constants";

const DEGREES = "°";

let probe: CanvasRenderingContext2D | null | undefined;

function measured(text: string, size: number, weight: number, family: string): MeasuredText {
    const font = `${String(weight)} ${String(size)}px ${family}`;
    if (text === "") {
        return { text, font, width: 0 };
    }
    probe ??= document.createElement("canvas").getContext("2d");
    if (!probe) {
        return { text, font, width: text.length * size * FALLBACK_LETTER };
    }
    probe.font = font;
    return { text, font, width: probe.measureText(text).width };
}

const joinedDegrees = ({ main, unit }: LabelText): [main: string, unit: string] => (unit === DEGREES ? [`${main}${DEGREES}`, ""] : [main, unit ?? ""]);

const widthOf = (main: MeasuredText, unit: MeasuredText): number => main.width + (unit.text === "" ? 0 : unit.width + UNIT_GAP);

function plate(canvas: CanvasRenderingContext2D, width: number, height: number, radius: number, inset: number = 0): void {
    roundedRect(canvas, inset, inset, width - 2 * inset, height - 2 * inset, radius - inset);
}

function plateColor({ mixesLight }: SceneTheme, [red, green, blue, alpha]: SceneRgba): string {
    const seen = mixesLight ? interpolated(alphaInLight(alpha, Math.max(red, green, blue) / CHANNEL_TOP), 1, SOLIDER_IN_LIGHT) : alpha;
    return `rgba(${[red, green, blue, seen].join()})`;
}

function writeLine(canvas: CanvasRenderingContext2D, line: LineOfText, color: string): void {
    canvas.textBaseline = "middle";
    canvas.textAlign = "left";
    canvas.fillStyle = color;
    canvas.font = line.main.font;
    canvas.fillText(line.main.text, line.x, line.y);
    if (line.unit.text !== "") {
        canvas.font = line.unit.font;
        canvas.globalAlpha = line.unitAlpha;
        canvas.fillText(line.unit.text, line.x + line.main.width + UNIT_GAP, line.y + line.unitDrop);
        canvas.globalAlpha = 1;
    }
}

function writeCentered(canvas: CanvasRenderingContext2D, text: MeasuredText, x: number, y: number, color: string, alpha: number): void {
    canvas.textBaseline = "middle";
    canvas.textAlign = "center";
    canvas.font = text.font;
    canvas.fillStyle = color;
    canvas.globalAlpha = alpha;
    canvas.fillText(text.text, x, y);
    canvas.globalAlpha = 1;
}

function readoutPicture(theme: SceneTheme, label: LabelText): LabelPicture {
    const [text, unitText] = joinedDegrees(label);
    const isNumber = READOUT.number.test(text);
    const main = measured(text, isNumber ? READOUT.numberSize : READOUT.textSize, isNumber ? READOUT.numberWeight : READOUT.textWeight, theme.font);
    const unit = measured(unitText, READOUT.unitSize, READOUT.numberWeight, theme.font);
    const note = measured((label.note ?? "").toLocaleUpperCase(), READOUT.noteSize, READOUT.textWeight, theme.font);
    const noted = note.text !== "";
    const line = isNumber ? READOUT.numberLine : READOUT.textLine;
    const width = Math.ceil(Math.max(widthOf(main, unit), note.width + note.text.length * READOUT.noteSpacing) + READOUT.padding);
    const height = line + (noted ? READOUT.noteLine : 0);
    return {
        width, height, draw: (canvas): void => {
            plate(canvas, width, height, READOUT.squareRadius + theme.corners * READOUT.roundRadius);
            canvas.fillStyle = plateColor(theme, theme.dark ? READOUT.darkPlate : READOUT.lightPlate);
            canvas.fill();
            canvas.save();
            canvas.clip();
            canvas.fillStyle = label.lit ? theme.css.accent : theme.css.ink;
            canvas.globalAlpha = label.lit ? 1 : READOUT.underlineAlpha;
            canvas.fillRect(0, height - READOUT.underline, width, READOUT.underline);
            canvas.restore();
            const y = line / 2 + (noted ? READOUT.lift : 0);
            writeLine(canvas, { main, unit, x: (width - widthOf(main, unit)) / 2, y, unitDrop: READOUT.unitDrop, unitAlpha: READOUT.unitAlpha }, theme.css.ink);
            if (noted) {
                canvas.letterSpacing = `${String(READOUT.noteSpacing)}px`;
                writeCentered(canvas, note, width / 2 + READOUT.noteSpacing / 2, line + READOUT.noteDrop, theme.css.ink, READOUT.noteAlpha);
            }
        },
    };
}

function gripArrows(theme: SceneTheme, width: number): LabelDraw {
    return (canvas) => {
        const y = GRIP.line / 2;
        canvas.strokeStyle = theme.css.accent;
        canvas.lineWidth = GRIP.arrowWidth;
        canvas.lineCap = "round";
        canvas.lineJoin = "round";
        for (const side of [-1, 1]) {
            const x = width / 2 + side * (width / 2 - GRIP.arrowInset);
            canvas.beginPath();
            canvas.moveTo(x - side * GRIP.arrowReach, y - GRIP.arrowHeight);
            canvas.lineTo(x + side * GRIP.arrowReach, y);
            canvas.lineTo(x - side * GRIP.arrowReach, y + GRIP.arrowHeight);
            canvas.stroke();
        }
    };
}

function platePicture(theme: SceneTheme, label: LabelText, grip: boolean): LabelPicture {
    const shape = grip ? GRIP : PLATE;
    const main = measured(label.main, shape.size, PLATE.weight, theme.font);
    const unit = measured(label.unit ?? "", PLATE.unitSize, READOUT.textWeight, theme.font);
    const note = measured(label.note ?? "", PLATE.noteSize, READOUT.textWeight, theme.font);
    const noted = note.text !== "";
    const width = Math.ceil(Math.max(widthOf(main, unit), note.width) + 2 * shape.padding);
    const height = shape.line + (noted ? PLATE.noteLine : 0);
    const radius = Math.min(PLATE.radius, height / 2);
    const arrows = grip ? gripArrows(theme, width) : undefined;
    return {
        width, height, draw: (canvas): void => {
            canvas.save();
            canvas.shadowColor = PLATE.shadow;
            canvas.shadowBlur = PLATE.shadowBlur;
            canvas.shadowOffsetY = PLATE.shadowDrop;
            plate(canvas, width, height, radius);
            canvas.fillStyle = plateColor(theme, theme.dark ? PLATE.darkPlate : PLATE.lightPlate);
            canvas.fill();
            canvas.restore();
            const edge = canvas.createLinearGradient(0, 0, 0, height);
            (theme.dark ? PLATE.darkEdge : PLATE.lightEdge).forEach((color, stop) => { edge.addColorStop(stop, color); });
            plate(canvas, width, height, radius, 1 / 2);
            canvas.strokeStyle = label.lit ? theme.css.accent : edge;
            canvas.lineWidth = label.lit ? PLATE.litEdge : 1;
            canvas.stroke();
            const y = shape.line / 2 + (noted ? PLATE.lift : PLATE.drop);
            writeLine(canvas, { main, unit, x: (width - widthOf(main, unit)) / 2, y, unitDrop: PLATE.unitDrop, unitAlpha: PLATE.unitAlpha }, theme.css.ink);
            if (noted) {
                writeCentered(canvas, note, width / 2, shape.line + PLATE.noteDrop, theme.css.accent, 1);
            }
            arrows?.(canvas);
        },
    };
}

function tagPicture(theme: SceneTheme, label: LabelText): LabelPicture {
    const main = measured(label.main, TAG.size, TAG.weight, theme.font);
    const width = Math.ceil(main.width + 2 * TAG.padding);
    const quiet = theme.dark ? TAG.darkQuietPlate : TAG.lightQuietPlate;
    const strong = theme.dark ? TAG.darkPlate : TAG.lightPlate;
    const faint = theme.dark ? TAG.darkText : TAG.lightText;
    return {
        width, height: TAG.line, draw: (canvas): void => {
            plate(canvas, width, TAG.line, TAG.squareRadius + theme.corners * TAG.roundRadius);
            canvas.fillStyle = plateColor(theme, theme.quiet ? quiet : strong);
            canvas.fill();
            writeCentered(canvas, main, width / 2, TAG.line / 2 + TAG.drop, label.lit ? theme.css.ink : faint, 1);
        },
    };
}

function sizePicture(theme: SceneTheme, label: LabelText): LabelPicture {
    const [text, unitText] = joinedDegrees(label);
    const main = measured(text, SIZE.size, theme.quiet ? SIZE.quietWeight : SIZE.weight, theme.font);
    const unit = measured(unitText, SIZE.unitSize, SIZE.quietWeight, theme.font);
    const note = measured(label.note ?? "", READOUT.noteSize, READOUT.textWeight, theme.font);
    const noted = note.text !== "";
    const width = Math.ceil(Math.max(widthOf(main, unit), note.width) + 2 * SIZE.padding);
    const height = SIZE.line + (noted ? SIZE.noteLine : 0);
    return {
        width, height, draw: (canvas): void => {
            plate(canvas, width, height, READOUT.squareRadius + theme.corners * SIZE.padding);
            canvas.fillStyle = plateColor(theme, theme.dark ? SIZE.darkPlate : SIZE.lightPlate);
            canvas.fill();
            const color = label.lit ? theme.css.accent : theme.css.ink;
            writeLine(canvas, { main, unit, x: (width - widthOf(main, unit)) / 2, y: SIZE.line / 2, unitDrop: SIZE.unitDrop, unitAlpha: SIZE.unitAlpha }, color);
            if (noted) {
                writeCentered(canvas, note, width / 2, SIZE.line + SIZE.noteLine / 2 - SIZE.noteDrop, theme.css.ink, READOUT.noteAlpha);
            }
        },
    };
}

export function entryPicture(theme: SceneTheme, entry: LabelEntry): LabelPicture {
    const size = theme.quiet ? ENTRY.quietSize : ENTRY.size;
    const weight = theme.quiet ? ENTRY.quietWeight : ENTRY.weight;
    const text = measured(entry.text, size, weight, theme.font);
    const unit = measured(entry.unit, ENTRY.unitSize, READOUT.numberWeight, theme.font);
    const range = measured(entry.range, ENTRY.rangeSize, ENTRY.rangeWeight, theme.font);
    const before = measured(entry.text.slice(0, entry.from), size, weight, theme.font).width;
    const until = measured(entry.text.slice(0, entry.to), size, weight, theme.font).width;
    const written = text.width + (unit.text === "" ? 0 : unit.width + ENTRY.unitGap);
    const width = Math.ceil(Math.max(written, range.width, ENTRY.leastWidth) + ENTRY.padding);
    const color = entry.refused ? theme.css.warning : theme.css.accent;
    return {
        width, height: ENTRY.height, draw: (canvas): void => {
            const x = (width - written) / 2;
            plate(canvas, width, ENTRY.height, READOUT.squareRadius + theme.corners * READOUT.roundRadius);
            canvas.fillStyle = plateColor(theme, theme.dark ? ENTRY.darkPlate : ENTRY.lightPlate);
            canvas.fill();
            canvas.strokeStyle = color;
            canvas.lineWidth = ENTRY.edge;
            canvas.stroke();
            canvas.fillStyle = color;
            if (entry.to > entry.from) {
                canvas.globalAlpha = ENTRY.selectionAlpha;
                canvas.fillRect(x + before - 1, ENTRY.y - size * ENTRY.selectionHeight / 2, until - before + 2, size * ENTRY.selectionHeight);
                canvas.globalAlpha = 1;
            } else if (entry.caret) {
                canvas.fillRect(x + before + ENTRY.caretGap, ENTRY.y - size * ENTRY.caretHeight / 2, ENTRY.caretWidth, size * ENTRY.caretHeight);
            }
            canvas.textBaseline = "middle";
            canvas.textAlign = "left";
            canvas.fillStyle = theme.css.ink;
            canvas.font = text.font;
            canvas.fillText(entry.text, x, ENTRY.y);
            canvas.font = unit.font;
            canvas.globalAlpha = ENTRY.unitAlpha;
            canvas.fillText(entry.unit, x + text.width + ENTRY.unitGap, ENTRY.y + ENTRY.unitDrop);
            writeCentered(canvas, range, width / 2, ENTRY.rangeY, entry.refused ? color : theme.css.ink, entry.refused ? 1 : ENTRY.rangeAlpha);
        },
    };
}

export function labelPicture(theme: SceneTheme, kind: LabelKind, label: LabelText): LabelPicture {
    if (kind === "tag") {
        return tagPicture(theme, label);
    }
    if (kind === "size") {
        return sizePicture(theme, label);
    }
    return theme.quiet && kind === "plate" ? readoutPicture(theme, label) : platePicture(theme, label, kind === "grip");
}
