import type { Base } from "@bitbybit-dev/base";
import { clamped, fractionOf, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { CardSlot } from "./card-slot";
import { cardAwayOf, cardBandOf, cardEndOf, cardHomeOf, cardRoomBelow, cardScrolls, cardTableOf } from "./cards-layout";
import { drawCard } from "./cards-painter";
import { CardTie, drawAim, drawRunner, tiePath } from "./cards-tie";
import type { CardFlight, CardHold, CardHome, CardPlace, CardTable } from "./cards-types";
import { CARDS, SLIDING } from "./cards.constants";
import { drawWave } from "./control-knob";
import { ControlBase } from "./scene-control-base";
import type { SceneCameraPose } from "./scene-host-types";
import type { SceneCardsOptions } from "./scene-kinds-types";
import type { SceneLabel } from "./scene-label";
import { pointOrNone } from "./scene-number-info";
import { PAGE_COVER } from "./scene-page-cover.constants";
import { ScenePictures } from "./scene-pictures";
import { SceneSpring } from "./scene-spring";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { ScreenPoint } from "./scene-view-types";
import type { SceneValue, SceneValueInfo, SceneValueOption } from "./scene-values-types";

const NONE = -1;
const NO_OPTIONS: readonly SceneValueOption[] = [];

export class CardsControl extends ControlBase {
    private readonly why: SceneLabel;
    private readonly pictures: ScenePictures;
    private readonly tie = new CardTie();
    private readonly scroll = new SceneSpring(0, SLIDING);
    private slots: CardSlot[] = [];
    private info: SceneValueInfo | undefined;
    private value: SceneValue = "";
    private table: CardTable | undefined;
    private lift = 0;
    private askedAt: Base.Vector2 = [0, 0];
    private origin: Base.Point3 | undefined;
    private dealt = false;
    private life = 0;
    private hot = NONE;
    private pointer: Base.Vector2 = [0, 0];
    private hold: CardHold | undefined;
    private flight: CardFlight | undefined;
    private wave = 1;

    constructor(tools: StageTools, private readonly options: SceneCardsOptions) {
        super(tools, options.id ?? options.value, [options.value]);
        this.why = tools.label("plate");
        this.pictures = new ScenePictures(() => { tools.stir(); });
    }

    get usable(): boolean {
        return this.live() && !this.info?.disabled;
    }

    override get roomBelow(): number {
        const table = this.tableOverPage();
        return table.card[1] + cardRoomBelow(table) + CARDS.roomAbove;
    }

    override get closeSpot(): Base.Vector2 | undefined {
        const { table } = this;
        if (!table || table.count === 0) {
            return undefined;
        }
        const { card: [across, up], small, width } = table;
        const { x, y } = cardEndOf(table, this.scroll.value);
        const aside = x + across / 2 + (small ? CARDS.closeAsideSmall : CARDS.closeAside);
        return [Math.min(width - CARDS.closeAside, aside), y - up / 2 - (small ? CARDS.closeAboveSmall : CARDS.closeAbove)];
    }

    refresh(): void {
        const { tools, options } = this;
        const info = tools.describe(options.value);
        this.info = info?.options ? info : undefined;
        if (!this.info) {
            return;
        }
        this.value = this.gate.held(options.value) ?? this.info.value;
        const place = typeof options.place === "function" ? options.place() : options.place;
        this.origin = place ? pointOrNone(place) : tools.touched(this.group) ?? this.origin;
        this.table = this.hasMoved(tools.view.pose) ? this.tableOverPage() : this.tableNow();
        if (this.items.length !== this.slots.length) {
            this.letGo();
            this.slots.forEach((slot) => { slot.forget(); });
            this.slots = this.items.map(() => new CardSlot());
            this.dealt = false;
        }
    }

    live(): boolean {
        return this.out && this.dealt;
    }

    near(x: number, y: number): number {
        const { table } = this;
        if (!table || this.over(x, y) !== NONE) {
            return table ? 0 : Infinity;
        }
        const homes = this.homes(table).filter(({ alpha }) => alpha > CARDS.gone);
        const [across, up] = table.card;
        const beside = Math.min(...homes.map((home) => Math.abs(x - home.x) - across / 2));
        const above = Math.min(...homes.map((home) => home.y - up / 2 - y));
        return beside < CARDS.betweenDistance && above < CARDS.betweenDistance ? CARDS.betweenDistance : Infinity;
    }

    hover(x: number, y: number): SceneCursor {
        const before = this.hot;
        this.pointer = [x, y];
        this.hot = this.over(x, y);
        if (this.hot === NONE) {
            return "";
        }
        if (this.hot !== before) {
            this.tools.sound.play("hover");
        }
        return this.lockOf(this.hot) ? "not-allowed" : "pointer";
    }

    leave(): void {
        this.hot = NONE;
    }

    press(x: number, y: number): boolean {
        const index = this.over(x, y);
        const slot = this.slots[index];
        if (!slot) {
            return false;
        }
        this.letGo();
        this.hot = index;
        if (this.info?.disabled) {
            this.refuse(index, this.info);
            return true;
        }
        this.hold = { index, from: [x, y], aside: [slot.x.value - x, slot.above - y], scrolled: this.scroll.value, mode: "press", flick: 0, lastX: x };
        this.tools.buzz(CARDS.tapBuzz);
        return true;
    }

    drag(x: number, y: number): void {
        const { hold, table } = this;
        const slot = hold && this.slots[hold.index];
        if (!hold || !slot || !table) {
            return;
        }
        const [startX, startY] = hold.from;
        if (hold.mode === "press" && distance2([x, y], hold.from) > CARDS.dragStart) {
            hold.mode = cardScrolls(table) && Math.abs(x - startX) > Math.abs(y - startY) ? "scroll" : "throw";
        }
        if (hold.mode === "scroll") {
            hold.flick = x - hold.lastX;
            hold.lastX = x;
            this.scroll.jump(clamped(hold.scrolled - (x - startX) / table.gap, table.first, table.last));
        } else if (hold.mode === "throw") {
            slot.x.target = x + hold.aside[0];
            slot.y.target = y + hold.aside[1];
            slot.turn.target = clamped((slot.x.value - slot.x.target) * CARDS.dragTurn, -CARDS.dragTurnMost, CARDS.dragTurnMost);
            hold.lastX = x;
            this.pointer = [x, y];
        }
    }

    release(): void {
        const { hold, table, tools } = this;
        this.hold = undefined;
        if (!hold || !table) {
            return;
        }
        if (tools.coarse) {
            this.hot = NONE;
        }
        if (hold.mode === "scroll") {
            this.scroll.target = clamped(this.scroll.value - hold.flick * CARDS.flickReach / table.gap, table.first, table.last);
        } else if (hold.mode === "press" || this.isThrown(hold)) {
            this.choose(hold.index);
        }
        tools.stir();
    }

    cancel(): void {
        this.hold = undefined;
        this.tools.stir();
    }

    draw(seconds: number): void {
        const { tools } = this;
        if (this.out && !this.dealt && this.table) {
            this.table = this.tableOverPage();
            this.deal(this.table);
        } else if (!this.out && this.dealt) {
            this.dealt = false;
            this.leave();
            this.letGo();
        }
        this.mood.step(seconds, { present: this.out, open: this.out, hot: this.hot !== NONE, held: this.hold !== undefined });
        const { table } = this;
        if (!table || (!this.out && this.slots.every(({ fade }) => fade <= CARDS.gone))) {
            this.clear();
            return;
        }
        this.life += seconds;
        this.slide(seconds, table);
        const target = this.origin && tools.view.project(this.origin);
        const homes = this.homes(table);
        this.slots.forEach((slot, index) => { this.drawSlot(slot, index, table, homes[index]!, target, seconds); });
        this.drawAround(table, target, seconds);
        if (!this.slots.every((slot) => slot.still) || this.hold || this.flight || this.life < 1) {
            tools.stir();
        }
        if (this.flight && this.flight.share >= 1) {
            this.letGo();
        }
    }

    hide(): void {
        this.letGo();
        this.why.hide();
        this.slots.forEach((slot) => { slot.image?.hide(); });
    }

    override dispose(): void {
        this.letGo();
        this.clear();
        this.why.dispose();
        super.dispose();
    }

    private get out(): boolean {
        return this.present && this.info !== undefined && this.items.length > 0;
    }

    private get items(): readonly SceneValueOption[] {
        return this.info?.options ?? NO_OPTIONS;
    }

    private get chosen(): number {
        return this.items.findIndex(({ value }) => value === this.value);
    }

    private tableNow(): CardTable {
        const { view: { pose }, theme } = this.tools;
        const count = this.tools.describe(this.options.value)?.options?.length ?? 0;
        return cardTableOf({ layout: this.options.layout, count, size: [pose.width, pose.height], theme, lift: this.lift });
    }

    private hasMoved({ width, height }: SceneCameraPose): boolean {
        const { table } = this;
        const resized = table !== undefined && (table.width !== width || table.height !== height);
        return resized || (this.dealt && this.out && !this.hold && distance2(this.askedAt, this.tools.pageSpot()) >= PAGE_COVER.room);
    }

    private tableOverPage(): CardTable {
        this.askedAt = this.tools.pageSpot();
        this.lift = 0;
        this.lift = this.tools.liftOverPage(cardBandOf(this.tableNow()));
        return this.tableNow();
    }

    private homes(table: CardTable): CardHome[] {
        return this.slots.map((_, index) => cardHomeOf(table, index, this.scroll.value, this.hot));
    }

    private over(x: number, y: number): number {
        const { table, slots } = this;
        if (!table || !this.dealt) {
            return NONE;
        }
        const homes = this.homes(table);
        const order = slots.map((_, index) => index).sort((first, second) => (first === this.hot ? -1 : second === this.hot ? 1 : homes[second]!.order - homes[first]!.order));
        return order.find((index) => homes[index]!.alpha > 1 / 2 && slots[index]!.covers(x, y, table.card)) ?? NONE;
    }

    private lockOf(index: number): SceneValueOption | SceneValueInfo | undefined {
        const option = this.items[index];
        return this.info?.disabled ? this.info : option?.disabled ? option : undefined;
    }

    private isThrown({ mode, from }: CardHold): boolean {
        const [x, y] = this.pointer;
        const at = this.origin && this.tools.view.project(this.origin);
        const arrived = at?.ahead === true && distance2([at.x, at.y], [x, y]) < CARDS.throwNear;
        return mode === "throw" && (from[1] - y > CARDS.throwUp || arrived);
    }

    private choose(index: number): void {
        const { tools } = this;
        const slot = this.slots[index]!;
        const lock = this.lockOf(index);
        if (lock) {
            this.refuse(index, lock);
            return;
        }
        if (index === this.chosen) {
            return;
        }
        this.flight = { index, value: this.items[index]!.value, from: [slot.x.value, slot.above], share: 0 };
        if (this.table?.layout === "ring") {
            this.scroll.target += cardAwayOf(this.table, index, this.scroll.target);
        }
        if (tools.calm || !this.origin) {
            this.letGo();
        } else {
            tools.sound.play("throw");
        }
    }

    private refuse(index: number, { hint = "" }: SceneValueOption | SceneValueInfo): void {
        this.slots[index]!.shake = this.tools.calm ? CARDS.shakeStill : 0;
        this.hot = index;
        this.mood.refuse(hint);
    }

    private letGo(): void {
        const { flight } = this;
        this.hold = undefined;
        this.flight = undefined;
        if (flight) {
            this.land(flight.value);
        }
    }

    private land(value: SceneValueOption["value"]): void {
        const { tools, options } = this;
        const info = tools.describe(options.value);
        const option = info?.options?.find((each) => each.value === value);
        const lock = info?.disabled ? info : option?.disabled ? option : undefined;
        if (!option || lock) {
            this.mood.refuse(lock?.hint ?? "");
            return;
        }
        this.value = value;
        this.wave = 0;
        tools.sound.play("snap");
        tools.buzz(CARDS.landBuzz);
        this.settle({ [options.value]: value });
    }

    private deal(table: CardTable): void {
        const { tools } = this;
        const { playfulness } = tools.theme;
        const flying = playfulness > CARDS.playful && !tools.calm ? playfulness : 0;
        this.dealt = true;
        this.life = 0;
        this.scroll.jump(clamped(Math.max(0, this.chosen), table.first, table.last));
        const from = this.origin && tools.view.project(this.origin);
        const homes = this.homes(table);
        this.slots.forEach((slot, index) => {
            const home = homes[index]!;
            slot.x.jump(interpolated(home.x, from?.x ?? home.x, flying));
            slot.y.jump(interpolated(home.y + CARDS.dealDrop, from?.y ?? home.y, flying));
            slot.size.jump(interpolated(CARDS.dealStill, CARDS.dealSmall, flying));
            slot.turn.jump((index % 2 === 0 ? -1 : 1) * CARDS.dealTurn * flying);
            slot.wait = CARDS.dealWait + (home.alpha > 0 ? Math.max(0, home.x) / table.width * Math.min(table.count, table.width / table.gap) * CARDS.dealGap : 0);
            slot.fade = 0;
        });
    }

    private clear(): void {
        this.pictures.clear();
        this.why.hide();
        this.slots.forEach((slot) => { slot.forget(); });
    }

    private slide(seconds: number, table: CardTable): void {
        const { scroll, tools, pointer, hold } = this;
        if (!tools.coarse && !hold && this.hot !== NONE && table.layout !== "ring") {
            const [x] = pointer;
            const way = x < CARDS.edgeRoom ? -1 : x > table.width - CARDS.edgeRoom ? 1 : 0;
            scroll.target += way * CARDS.edgeSpeed * seconds;
        }
        scroll.target = clamped(scroll.target, table.first, table.last);
        scroll.step(seconds, 0);
        if (!scroll.resting) {
            tools.stir();
        }
    }

    private aimSlot(slot: CardSlot, home: CardHome, { card, height, small }: CardTable, hot: boolean, held: boolean, seconds: number): void {
        const { tools, pointer } = this;
        const { playfulness } = tools.theme;
        const [across, up] = card;
        if (!this.out) {
            slot.y.target = height + up;
            slot.size.target = CARDS.leaveSize;
            slot.fade = Math.max(0, slot.fade - seconds * CARDS.fadeOut);
        } else if (slot.wait <= 0 && !held) {
            slot.x.target = home.x;
            slot.y.target = home.y;
            slot.turn.target = hot ? 0 : home.turn;
            slot.size.target = home.size * (hot ? interpolated(CARDS.hotSize, small ? CARDS.hotSizeSmall : CARDS.hotSizeBold, playfulness) : 1);
            if (slot.fade === 0) {
                tools.sound.play("deal", home.x / tools.view.pose.width);
            }
            slot.fade = Math.min(1, slot.fade + seconds * CARDS.fadeIn);
        }
        const tilts = hot && !tools.coarse && !tools.calm && playfulness > CARDS.playful;
        const tilted = (away: number, size: number, most: number): number => (tilts ? clamped(away / size, -CARDS.tiltMost, CARDS.tiltMost) * most : 0);
        slot.lift.target = hot && !held ? interpolated(CARDS.hotLift, small ? CARDS.hotLiftSmall : CARDS.hotLiftBold, playfulness) : 0;
        slot.yaw.target = home.yaw + tilted(pointer[0] - slot.x.value, across, CARDS.tilt);
        slot.pitch.target = tilted(pointer[1] - slot.above, up, CARDS.tiltUp);
        slot.step(seconds, playfulness);
    }

    private placeNow(slot: CardSlot, index: number, table: CardTable, home: CardHome, target: ScreenPoint | undefined, order: number, seconds: number): CardPlace {
        const { flight, tools } = this;
        const shaking = slot.shake < CARDS.shakeTime ? Math.sin(slot.shake * CARDS.shakeSpeed) * CARDS.shakeReach * (1 - slot.shake / CARDS.shakeTime) : 0;
        const standing: CardPlace = { x: slot.x.value + shaking, y: slot.above, size: slot.size.value, turn: slot.turn.value, spin: 0, alpha: home.alpha * slot.fade, order };
        if (flight?.index !== index || !target) {
            return standing;
        }
        const quiet = tools.theme.playfulness <= CARDS.playful;
        flight.share = Math.min(1, flight.share + seconds / (quiet ? CARDS.flightQuiet : CARDS.flight));
        if (flight.share >= 1) {
            if (!quiet) {
                slot.x.jump(home.x);
                slot.y.jump(table.height + table.card[1] / 2);
                slot.fade = 0;
                this.hot = NONE;
            }
            return { ...standing, alpha: quiet ? standing.alpha : 0 };
        }
        const [x, y] = flight.from;
        if (quiet) {
            drawRunner(tools, tiePath(tools.view, [x, y - table.card[1] / 2], target), smoothstep(flight.share));
            return { ...standing, x, y };
        }
        const share = flight.share ** 2 * (1 + (1 - flight.share));
        return {
            x: interpolated(x, target.x, share), y: interpolated(y, target.y, share) - Math.sin(Math.PI * share) * CARDS.arc, size: interpolated(CARDS.flightSize, CARDS.flightSmall, smoothstep(share)),
            turn: slot.turn.value, spin: share * 2 * Math.PI, alpha: 1 - smoothstep((share - CARDS.flightFade) / (1 - CARDS.flightFade)), order: CARDS.topOrder,
        };
    }

    private drawSlot(slot: CardSlot, index: number, table: CardTable, home: CardHome, target: ScreenPoint | undefined, seconds: number): void {
        const { tools } = this;
        const hot = this.hot === index;
        const held = this.hold?.index === index && this.hold.mode === "throw";
        this.aimSlot(slot, home, table, hot, held, seconds);
        const place = this.placeNow(slot, index, table, home, target, CARDS.order + (held ? CARDS.topOrder : hot ? CARDS.hotOrder : home.order), seconds);
        if (place.alpha <= CARDS.gone) {
            slot.forget();
            return;
        }
        this.paint(slot, index, table);
        slot.place(tools.view, table.card, place);
        this.drawShimmer(slot, index, table);
    }

    private paint(slot: CardSlot, index: number, { card, small }: CardTable): void {
        const { tools } = this;
        const option = this.items[index];
        if (!option) {
            return;
        }
        const picture = option.image === undefined ? undefined : this.pictures.get(option.image);
        const chosen = this.chosen === index;
        const locked = this.lockOf(index) !== undefined;
        const hot = tools.theme.quiet && this.hot === index;
        const print = [tools.print, card.join(), chosen, locked, hot, picture !== undefined, option.title, option.note, option.image, option.color, option.set].join("|");
        if (print === slot.print) {
            return;
        }
        slot.print = print;
        slot.image ??= tools.image();
        const [across, up] = card;
        slot.image.paint(across + 2 * CARDS.margin, up + 2 * CARDS.margin, (canvas) => {
            drawCard(canvas, { option, picture, pictureSize: [picture?.naturalWidth ?? 1, picture?.naturalHeight ?? 1], chosen, locked, hot, small, size: card, theme: tools.theme });
        });
    }

    private drawShimmer(slot: CardSlot, index: number, { card }: CardTable): void {
        const { tools } = this;
        const set = this.items[index]?.set;
        if (set === undefined || this.chosen === index || this.flight || slot.fade < CARDS.solid || !tools.matches(set, this.options.value)) {
            return;
        }
        const share = tools.lively ? (1 + Math.sin(tools.time * CARDS.shimmerSpeed)) / 2 : 1 / 2;
        const at = tools.view.inFront(slot.x.value - card[0] / 2 + CARDS.diamondX, slot.above - card[1] / 2 + CARDS.diamondY);
        tools.overlay.ring(at, CARDS.shimmer + CARDS.shimmerGrowth * share, CARDS.shimmerLine, tools.theme.accent, CARDS.shimmerAlpha * (1 - share));
        if (tools.lively) {
            tools.stir();
        }
    }

    private drawAround(table: CardTable, target: ScreenPoint | undefined, seconds: number): void {
        const { tools, hold, flight, origin, mood } = this;
        const { theme } = tools;
        const index = hold && hold.mode !== "scroll" ? hold.index : flight?.index ?? this.hot;
        const wanted = theme.quiet && this.out && index !== NONE && this.life > CARDS.tieAfter && !mood.refusing;
        const slot = this.slots[index === NONE ? this.tie.last : index];
        this.tie.last = index === NONE ? this.tie.last : index;
        if (slot && target?.ahead) {
            this.tie.draw(tools, [slot.x.value, slot.above - table.card[1] / 2 * slot.size.value], target, wanted, seconds);
        }
        if (origin && !theme.quiet && (hold?.mode === "throw" || flight)) {
            drawAim(tools, origin, tools.lively ? fractionOf(tools.time * CARDS.aimSpeed) : 1 / 2);
        }
        if (origin && this.wave < 1) {
            this.wave = Math.min(1, this.wave + seconds / CARDS.waveTime);
            drawWave(tools, origin, this.wave, 1);
            tools.stir();
        }
        this.drawWhy(table);
    }

    private drawWhy({ card, width, small }: CardTable): void {
        const { why, tools, mood } = this;
        const slot = this.slots[this.hot];
        if (!mood.refusal || !slot) {
            why.hide();
            return;
        }
        why.write(tools.theme, tools.print, { main: mood.refusal });
        const x = clamped(slot.x.value, Math.min(CARDS.whySide, width / 2), Math.max(width - CARDS.whySide, width / 2));
        why.draw(tools.view.inFront(x, slot.above), { x: 0, y: card[1] / 2 + (small ? CARDS.whyRoomSmall : CARDS.whyRoom), alpha: 1, scale: 1, order: CARDS.whyOrder });
    }
}
