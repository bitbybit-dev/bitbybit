import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { CardHome, CardTable, CardTableAsk } from "./cards-types";
import { CARDS } from "./cards.constants";
import type { PageBand } from "./scene-element-types";

function cardOf(width: number, count: number, quiet: boolean, small: boolean): Base.Vector2 {
    if (!small) {
        return [...(quiet ? CARDS.quietCard : CARDS.boldCard)];
    }
    if (!quiet) {
        return [...CARDS.boldSmall];
    }
    const fit = clamped(Math.floor((width - 2 * CARDS.fitSide) / Math.max(1, count)) - CARDS.fitGap, CARDS.fitLeast, CARDS.fitMost);
    return [fit, fit + CARDS.fitText];
}

export function cardTableOf({ layout: asked, count, size: [width, height], theme: { quiet, playfulness }, lift = 0 }: CardTableAsk): CardTable {
    const small = width < CARDS.small;
    const layout = asked ?? (playfulness > CARDS.playful ? "fan" : "row");
    const card = cardOf(width, count, quiet, small);
    const [across] = card;
    const middle = (count - 1) / 2;
    if (layout === "ring") {
        const radius = Math.min(width / 2 - across * CARDS.ringEdge, across * CARDS.ringRadius);
        return { layout, count, width, height, small, card, gap: radius * CARDS.ringStep, first: count > 1 ? -Infinity : 0, last: count > 1 ? Infinity : 0, fanning: 0, lift };
    }
    const fan = layout === "fan";
    const room = width - across - 2 * (small ? CARDS.sideSmall : CARDS.side);
    const wished = across * (fan ? CARDS.fanGap : 1 + CARDS.rowGap);
    const least = fan ? across * CARDS.fanLeast : across + CARDS.fitGap;
    const gap = clamped(room / Math.max(1, count - 1), Math.min(least, wished), wished);
    const beyond = Math.max(0, middle - room / 2 / gap);
    const fanning = fan ? clamped((playfulness - CARDS.fanFrom) / (1 - CARDS.fanFrom), CARDS.fanFrom, 1) : 0;
    return { layout, count, width, height, small, card, gap, first: middle - beyond, last: middle + beyond, fanning, lift };
}

export const cardScrolls = ({ first, last }: CardTable): boolean => last > first;

export function cardAwayOf({ layout, count }: CardTable, index: number, scroll: number): number {
    const away = index - scroll;
    return layout === "ring" ? away - count * Math.ceil(away / count - 1 / 2) : away;
}

export const cardRoomBelow = ({ small, lift }: CardTable): number => (small ? CARDS.bottomSmall : CARDS.bottom) + lift;

const restingY = (table: CardTable): number => table.height - table.card[1] / 2 - cardRoomBelow(table);

export function cardBandOf(table: CardTable): PageBand {
    const { width, height, count, gap, card: [across, up] } = table;
    const half = Math.min(width, (count - 1) * gap + across) / 2;
    const bottom = height - cardRoomBelow(table);
    return { left: width / 2 - half, right: width / 2 + half, top: bottom - up, bottom, most: height * CARDS.liftMost };
}

function ringHomeOf(table: CardTable, away: number): CardHome {
    const angle = away * CARDS.ringStep;
    const bent = clamped(angle, -CARDS.ringMost, CARDS.ringMost);
    const near = Math.cos(bent);
    return {
        x: table.width / 2 + Math.sin(bent) * table.gap / CARDS.ringStep, y: restingY(table) - (1 - near) * CARDS.ringRise, turn: 0, yaw: bent * CARDS.ringYaw, size: interpolated(CARDS.ringSmall, 1, near),
        alpha: smoothstep((CARDS.ringMost - Math.abs(angle)) / CARDS.ringFade), order: -Math.abs(away),
    };
}

export function cardEndOf(table: CardTable, scroll: number): CardHome {
    return table.layout === "ring" ? ringHomeOf(table, Math.min(CARDS.ringMost / CARDS.ringStep, Math.floor(table.count / 2))) : cardHomeOf(table, table.count - 1, scroll, -1);
}

export function cardHomeOf(table: CardTable, index: number, scroll: number, hot: number): CardHome {
    const { layout, width, small, card: [across], gap, fanning } = table;
    const away = cardAwayOf(table, index, scroll);
    if (layout === "ring") {
        return ringHomeOf(table, away);
    }
    const spread = hot >= 0 && gap < across * CARDS.spreadUnder ? Math.sign(index - hot) * across * (small ? CARDS.spreadSmall : CARDS.spread) : 0;
    const bent = clamped(away, -CARDS.fanMost, CARDS.fanMost);
    const at = width / 2 + away * gap + spread;
    return { x: at, y: restingY(table) + bent ** 2 * CARDS.fanDrop * fanning, turn: -bent * CARDS.fanTurn * fanning, yaw: 0, size: 1, alpha: at > -across && at < width + across ? 1 : 0, order: index / Math.max(1, table.count) };
}
