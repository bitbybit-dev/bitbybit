import type { CardFace } from "./cards-types";
import { CARD_FACE, CARDS, DIAMOND_TURN, ELLIPSIS, HALF_TURN } from "./cards.constants";
import type { SceneRgba, SceneTheme } from "./scene-style-types";

const inked = ({ dark }: SceneTheme, alpha: number): string => (dark ? `rgba(255,255,255,${String(alpha)})` : `rgba(20,24,30,${String(alpha)})`);

const plated = ([red, green, blue, alpha]: SceneRgba): string => `rgba(${[red, green, blue, alpha].join()})`;

function outline(canvas: CanvasRenderingContext2D, [width, height]: readonly [number, number], radius: number, inset: number = 0): void {
    canvas.beginPath();
    canvas.roundRect(inset, inset, width - 2 * inset, height - 2 * inset, Math.max(0, radius - inset));
}

function fitted(canvas: CanvasRenderingContext2D, text: string, width: number): string {
    if (canvas.measureText(text).width <= width) {
        return text;
    }
    const letters = [...text];
    while (letters.length > 0 && canvas.measureText(`${letters.join("")}${ELLIPSIS}`).width > width) {
        letters.pop();
    }
    return `${letters.join("").trimEnd()}${ELLIPSIS}`;
}

function drawPicture(canvas: CanvasRenderingContext2D, { option, picture, pictureSize, locked }: CardFace, width: number, height: number): void {
    canvas.globalAlpha = locked ? CARD_FACE.lockedAlpha : 1;
    if (picture) {
        const [own, high] = pictureSize;
        const contained = Math.min(width / own, height / high);
        const scale = Math.min(Math.max(width / own, height / high), contained * CARDS.zoom);
        canvas.drawImage(picture, (width - own * scale) / 2, (height - high * scale) / 2, own * scale, high * scale);
    } else if (option.color !== undefined) {
        canvas.fillStyle = option.color;
        canvas.fillRect(0, 0, width, height);
    }
    canvas.globalAlpha = 1;
}

function drawDiamond(canvas: CanvasRenderingContext2D, x: number, y: number, filled: boolean, { css }: SceneTheme): void {
    const { diamond } = CARD_FACE;
    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(DIAMOND_TURN);
    canvas.lineWidth = CARD_FACE.diamondLine;
    canvas.strokeStyle = css.accent;
    canvas.fillStyle = css.accent;
    canvas.strokeRect(-diamond, -diamond, 2 * diamond, 2 * diamond);
    if (filled) {
        canvas.fillRect(-diamond, -diamond, 2 * diamond, 2 * diamond);
    }
    canvas.restore();
}

function drawLock(canvas: CanvasRenderingContext2D, x: number, y: number, { css }: SceneTheme): void {
    const { diamond } = CARD_FACE;
    canvas.strokeStyle = css.ink;
    canvas.lineWidth = CARD_FACE.lockLine;
    canvas.beginPath();
    canvas.arc(x, y - diamond, diamond + 1, HALF_TURN, 0);
    canvas.stroke();
    canvas.beginPath();
    canvas.roundRect(x - 2 * diamond, y - diamond, 2 * 2 * diamond, 2 * diamond + 2, 1);
    canvas.stroke();
}

function drawQuietCard(canvas: CanvasRenderingContext2D, face: CardFace): void {
    const { option, chosen, locked, hot, small, size, theme } = face;
    const [width, height] = size;
    const radius = CARD_FACE.radius + CARD_FACE.roundRadius * theme.corners;
    const side = small ? CARD_FACE.sideSmall : CARD_FACE.side;
    const text = width - 2 * side;
    outline(canvas, [width, height], radius);
    canvas.fillStyle = plated(theme.dark ? [...CARD_FACE.dark, hot ? CARD_FACE.darkHot : CARD_FACE.darkPlate] : [...CARD_FACE.light, hot ? CARD_FACE.lightHot : CARD_FACE.lightPlate]);
    canvas.fill();
    canvas.save();
    canvas.clip();
    drawPicture(canvas, face, width, height - (small ? CARD_FACE.textSmall : CARD_FACE.text));
    if (chosen) {
        canvas.fillStyle = theme.css.accent;
        canvas.fillRect(0, height - CARD_FACE.chosenLine, width, CARD_FACE.chosenLine);
    }
    canvas.restore();
    canvas.textAlign = "left";
    canvas.textBaseline = "alphabetic";
    canvas.fillStyle = theme.css.ink;
    canvas.font = `${String(CARD_FACE.titleWeight)} ${String(small ? CARD_FACE.titleSmall : CARD_FACE.title)}px ${theme.font}`;
    canvas.fillText(fitted(canvas, option.title, text), side, height - (small ? CARD_FACE.titleUpSmall : CARD_FACE.titleUp));
    canvas.fillStyle = inked(theme, CARD_FACE.noteAlpha);
    canvas.font = `${String(CARD_FACE.noteWeight)} ${String(small ? CARD_FACE.noteSmall : CARD_FACE.note)}px ${theme.font}`;
    canvas.fillText(fitted(canvas, option.note ?? "", text), side, height - (small ? CARD_FACE.noteUpSmall : CARD_FACE.noteUp));
    if (option.set !== undefined) {
        drawDiamond(canvas, CARDS.diamondX, CARDS.diamondY, false, theme);
    }
    if (locked) {
        drawLock(canvas, width / 2, height * CARD_FACE.lockAt, theme);
    }
    outline(canvas, [width, height], radius, 1 / 2);
    canvas.strokeStyle = inked(theme, hot ? CARD_FACE.edgeHot : CARD_FACE.edge);
    canvas.lineWidth = 1;
    canvas.stroke();
}

function drawCheck(canvas: CanvasRenderingContext2D, x: number, y: number, scale: number, theme: SceneTheme): void {
    canvas.beginPath();
    canvas.arc(x, y, CARD_FACE.check * scale, 0, 2 * HALF_TURN);
    canvas.fillStyle = theme.css.accent;
    canvas.fill();
    canvas.strokeStyle = theme.css.paper;
    canvas.lineWidth = CARD_FACE.checkLine * scale;
    canvas.lineCap = "round";
    canvas.beginPath();
    CARD_FACE.checkMark.forEach(([across, down], index) => {
        if (index === 0) {
            canvas.moveTo(x + across * scale, y + down * scale);
        } else {
            canvas.lineTo(x + across * scale, y + down * scale);
        }
    });
    canvas.stroke();
}

function drawShine(canvas: CanvasRenderingContext2D, width: number, height: number): void {
    const shine = canvas.createLinearGradient(0, 0, width, height * CARD_FACE.shineReach);
    CARD_FACE.shine.forEach((color, index) => { shine.addColorStop(CARD_FACE.shineStops[index]!, color); });
    canvas.fillStyle = shine;
    canvas.fillRect(0, 0, width, height);
}

function drawBoldCard(canvas: CanvasRenderingContext2D, face: CardFace): void {
    const { option, chosen, locked, size, theme } = face;
    const [width, height] = size;
    const scale = width / CARD_FACE.boldWidth;
    const radius = (CARD_FACE.boldRadius + CARD_FACE.boldRound * theme.corners) * scale;
    canvas.save();
    canvas.shadowColor = chosen ? theme.css.accent : theme.dark ? CARD_FACE.darkShadow : CARD_FACE.lightShadow;
    canvas.shadowBlur = chosen ? CARD_FACE.chosenBlur : CARD_FACE.shadowBlur;
    canvas.shadowOffsetY = chosen ? 0 : CARD_FACE.shadowDrop;
    outline(canvas, [width, height], radius);
    const fill = canvas.createLinearGradient(0, 0, 0, height);
    (theme.dark ? CARD_FACE.darkFill : CARD_FACE.lightFill).forEach((color, stop) => { fill.addColorStop(stop, color); });
    canvas.fillStyle = fill;
    canvas.fill();
    canvas.restore();
    canvas.save();
    outline(canvas, [width, height], radius);
    canvas.clip();
    drawPicture(canvas, face, width, height - CARD_FACE.boldText * scale);
    drawShine(canvas, width, height);
    canvas.restore();
    const text = width - 2 * CARD_FACE.side * scale;
    canvas.textAlign = "center";
    canvas.textBaseline = "alphabetic";
    canvas.fillStyle = theme.css.ink;
    canvas.font = `${String(CARD_FACE.boldTitleWeight)} ${String(CARD_FACE.boldTitle * scale)}px ${theme.font}`;
    canvas.fillText(fitted(canvas, option.title, text), width / 2, height - CARD_FACE.boldTitleUp * scale);
    canvas.fillStyle = chosen ? theme.css.accent : inked(theme, CARD_FACE.boldNoteAlpha);
    canvas.font = `${String(CARD_FACE.titleWeight)} ${String(CARD_FACE.boldNote * scale)}px ${theme.font}`;
    canvas.fillText(fitted(canvas, option.note ?? "", text), width / 2, height - CARD_FACE.boldNoteUp * scale);
    if (option.set !== undefined) {
        drawDiamond(canvas, CARDS.diamondX, CARDS.diamondY, true, theme);
    }
    if (chosen) {
        drawCheck(canvas, width - CARD_FACE.checkAt * scale, CARD_FACE.checkAt * scale, scale, theme);
    }
    if (locked) {
        drawLock(canvas, width / 2, height * CARD_FACE.lockAt, theme);
    }
    outline(canvas, [width, height], radius, CARD_FACE.boldRadius / 2 / 2);
    canvas.strokeStyle = chosen ? theme.css.accent : theme.dark ? CARD_FACE.darkEdge : CARD_FACE.lightEdge;
    canvas.lineWidth = chosen ? CARD_FACE.chosenEdge : 1;
    canvas.stroke();
}

export function drawCard(canvas: CanvasRenderingContext2D, face: CardFace): void {
    canvas.save();
    canvas.translate(CARDS.margin, CARDS.margin);
    (face.theme.quiet ? drawQuietCard : drawBoldCard)(canvas, face);
    canvas.restore();
}
