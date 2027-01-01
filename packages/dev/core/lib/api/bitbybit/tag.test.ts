import { describe, it, expect, beforeEach } from "vitest";
import { Tag } from "./tag";
import { ContextBase } from "../context";
import * as Inputs from "../inputs";

const TEXT = "Corner A";
const POSITION: Inputs.Base.Point3 = [1, 2, 3];
const COLOUR = "#336699";
const SIZE = 14;
const CANVAS_ZONE_CLASS = "canvasZone";
const SECOND_TEXT = "Corner B";
const THIRD_TEXT = "Corner C";

const aTag = (text = TEXT): Inputs.Tag.TagDto =>
    new Inputs.Tag.TagDto(text, POSITION, COLOUR, SIZE, true);

describe("Tag", () => {
    let tag: Tag;
    let context: ContextBase;

    beforeEach(() => {
        document.body.innerHTML = `<div class="${CANVAS_ZONE_CLASS}"></div>`;
        context = new ContextBase();
        tag = new Tag(context);
    });

    describe("create", () => {
        it("should carry the described properties onto a new tag", () => {
            // Arrange
            const inputs = aTag();

            // Act
            const created = tag.create(inputs);

            // Assert
            expect(created.text).toBe(TEXT);
            expect(created.position).toEqual(POSITION);
            expect(created.colour).toBe(COLOUR);
            expect(created.size).toBe(SIZE);
            expect(created.adaptDepth).toBe(true);
        });

        it("should have a plate behind its text only when it is asked for one", () => {
            // Act
            const created = [tag.create({ text: TEXT, background: COLOUR }), tag.create({ text: TEXT })];

            // Assert
            expect(created.map(({ background }) => background)).toEqual([COLOUR, undefined]);
        });

        it("should return a new object rather than the one it was given", () => {
            // Arrange
            const inputs = aTag();

            // Act
            const created = tag.create(inputs);
            created.text = SECOND_TEXT;

            // Assert
            expect(inputs.text).toBe(TEXT);
        });

        it("should not carry an identity across, since only drawing assigns one", () => {
            // Arrange
            const inputs = aTag();
            inputs.id = "an-id-from-somewhere-else";

            // Act
            const created = tag.create(inputs);

            // Assert
            expect(created.id).toBeUndefined();
        });
    });

    describe("drawTag", () => {
        it("should put a span in the canvas zone and record the tag", () => {
            // Arrange
            const inputs = new Inputs.Tag.DrawTagDto(aTag());

            // Act
            const drawn = tag.drawTag(inputs);

            // Assert
            expect(context.tagBag).toHaveLength(1);
            expect(drawn.needsUpdate).toBe(true);
            const span = document.querySelector(`.${CANVAS_ZONE_CLASS} span`);
            expect(span?.textContent).toBe(TEXT);
            expect(span?.id).toBe(drawn.id);
        });

        it("should give each drawn tag its own identity", () => {
            // Act
            const first = tag.drawTag(new Inputs.Tag.DrawTagDto(aTag()));
            const second = tag.drawTag(new Inputs.Tag.DrawTagDto(aTag(SECOND_TEXT)));

            // Assert
            expect(second.id).not.toBe(first.id);
            expect(context.tagBag).toHaveLength(2);
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(2);
        });

        it("should update the recorded tag in place rather than add another", () => {
            // Arrange
            const first = tag.drawTag(new Inputs.Tag.DrawTagDto(aTag()));
            const replacement = aTag(SECOND_TEXT);
            const inputs = new Inputs.Tag.DrawTagDto(replacement, true, first);

            // Act
            tag.drawTag(inputs);

            // Assert
            expect(context.tagBag).toHaveLength(1);
            expect(context.tagBag[0]!.text).toBe(SECOND_TEXT);
            expect(context.tagBag[0]!.needsUpdate).toBe(true);
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(1);
        });

        it("should give back the changed tag with its identity, so that it can be changed again", () => {
            // Arrange
            const first = tag.drawTag({ tag: aTag() });
            const second = tag.drawTag({ tag: aTag(SECOND_TEXT), updatable: true, tagVariable: first });

            // Act
            const third = tag.drawTag({ tag: aTag(THIRD_TEXT), updatable: true, tagVariable: second });

            // Assert
            expect(third.id).toBe(first.id);
            expect(context.tagBag.map(({ text }) => text)).toEqual([THIRD_TEXT]);
        });

        it("should lose the plate behind its text when it is changed to one without", () => {
            // Arrange
            const plated = tag.drawTag({ tag: { ...aTag(), background: COLOUR } });

            // Act
            tag.drawTag({ tag: aTag(SECOND_TEXT), updatable: true, tagVariable: plated });

            // Assert
            expect(context.tagBag.map(({ text, background }) => [text, background])).toEqual([[SECOND_TEXT, undefined]]);
        });

        it("should draw a tag anew when the earlier one has been taken away", () => {
            // Arrange
            const first = tag.drawTag({ tag: aTag() });
            context.tagBag = [];

            // Act
            const second = tag.drawTag({ tag: aTag(SECOND_TEXT), updatable: true, tagVariable: first });

            // Assert
            expect(context.tagBag).toEqual([second]);
            expect(second.id).not.toBe(first.id);
        });
    });

    describe("drawTags", () => {
        it("should draw one span per tag and record them all", () => {
            // Arrange
            const inputs = new Inputs.Tag.DrawTagsDto([aTag(), aTag(SECOND_TEXT)]);

            // Act
            const drawn = tag.drawTags(inputs);

            // Assert
            expect(drawn).toHaveLength(2);
            expect(context.tagBag).toHaveLength(2);
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(2);
            expect(drawn.map((t) => t.text)).toEqual([TEXT, SECOND_TEXT]);
        });

        it("should update the recorded tags in place when handed the variable it drew before", () => {
            // Arrange
            const drawn = tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag(), aTag(SECOND_TEXT)]));
            const replacements = [aTag(THIRD_TEXT), aTag(THIRD_TEXT)];

            // Act
            tag.drawTags(new Inputs.Tag.DrawTagsDto(replacements, true, drawn));

            // Assert
            expect(context.tagBag).toHaveLength(2);
            expect(context.tagBag.map((t) => t.text)).toEqual([THIRD_TEXT, THIRD_TEXT]);
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(2);
        });

        it("should take away the span of a tag the new list no longer has", () => {
            // Arrange
            const drawn = tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag(), aTag(SECOND_TEXT)]));

            // Act
            tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag(THIRD_TEXT)], true, drawn));

            // Assert
            expect(context.tagBag).toHaveLength(1);
            expect(context.tagBag[0]!.text).toBe(THIRD_TEXT);
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(1);
        });

        it("should drop a recorded tag that never got an identity, rather than fail on its missing span", () => {
            // Arrange
            const neverDrawn = aTag(SECOND_TEXT);
            context.tagBag.push(neverDrawn);

            // Act
            tag.drawTags(new Inputs.Tag.DrawTagsDto([], true, [neverDrawn]));

            // Assert
            expect(context.tagBag).toHaveLength(0);
        });
    });

    describe("drawTags with a list that gets shorter and longer", () => {
        const spans = (): Element[] => Array.from(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`));

        it("should keep one span and one identity for each tag of the latest list", () => {
            // Arrange
            const lists = [[TEXT, SECOND_TEXT, THIRD_TEXT], [THIRD_TEXT], [], [SECOND_TEXT, TEXT], [TEXT, SECOND_TEXT, THIRD_TEXT]];

            // Act
            const seen = lists.reduce<{ readonly drawn: Inputs.Tag.TagDto[] | undefined; readonly texts: (string | undefined)[][] }>(({ drawn, texts }, list) => {
                const next = tag.drawTags({ tags: list.map(text => aTag(text)), updatable: true, tagsVariable: drawn });
                return { drawn: next, texts: [...texts, context.tagBag.map(({ text }) => text)] };
            }, { drawn: undefined, texts: [] });

            // Assert
            expect(seen.texts).toEqual(lists);
            expect(seen.drawn).toEqual(context.tagBag);
            expect(new Set(spans().map(({ id }) => id))).toEqual(new Set(context.tagBag.map(({ id }) => id)));
        });
    });

    describe("drawTags with more tags than were drawn before", () => {
        it("should draw a span for each tag the list has gained", () => {
            // Arrange
            const drawn = tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag()]));

            // Act
            tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag(), aTag(SECOND_TEXT), aTag(THIRD_TEXT)], true, drawn));

            // Assert
            expect(document.querySelectorAll(`.${CANVAS_ZONE_CLASS} span`)).toHaveLength(3);
        });

        it("should record every tag the list has gained", () => {
            // Arrange
            const drawn = tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag()]));

            // Act
            tag.drawTags(new Inputs.Tag.DrawTagsDto([aTag(), aTag(SECOND_TEXT), aTag(THIRD_TEXT)], true, drawn));

            // Assert
            expect(context.tagBag).toHaveLength(3);
        });
    });

    describe("drawing a tag that names only its text", () => {
        const DOCUMENTED = { position: [0, 0, 0], colour: "#444444", size: 12, adaptDepth: false };

        it("drawTag should draw and record it with the documented position, colour, size and depth", () => {
            // Act
            const drawn = tag.drawTag({ tag: { text: TEXT } });

            // Assert
            expect(drawn).toMatchObject({ text: TEXT, ...DOCUMENTED });
            expect(context.tagBag).toEqual([drawn]);
        });

        it("drawTag should leave the caller's tag as it was", () => {
            // Arrange
            const given: Inputs.Tag.TagDto = { text: TEXT };

            // Act
            tag.drawTag({ tag: given });

            // Assert
            expect(given).toEqual({ text: TEXT });
        });

        it("drawTags should draw and record each with the documented position, colour, size and depth", () => {
            // Act
            const drawn = tag.drawTags({ tags: [{ text: TEXT }, { text: SECOND_TEXT, size: SIZE }] });

            // Assert
            expect(drawn[0]).toMatchObject({ text: TEXT, ...DOCUMENTED });
            expect(drawn[1]).toMatchObject({ text: SECOND_TEXT, ...DOCUMENTED, size: SIZE });
            expect(context.tagBag).toEqual(drawn);
        });

        it("drawTags should leave the caller's tags as they were", () => {
            // Arrange
            const given: Inputs.Tag.TagDto[] = [{ text: TEXT }, { text: SECOND_TEXT }];

            // Act
            tag.drawTags({ tags: given });

            // Assert
            expect(given).toEqual([{ text: TEXT }, { text: SECOND_TEXT }]);
        });

        it("drawTags should give a tag the list has gained on an update the documented colour and size", () => {
            // Arrange
            const drawn = tag.drawTags({ tags: [{ text: TEXT }] });

            // Act
            tag.drawTags({ tags: [{ text: TEXT }, { text: SECOND_TEXT }, { text: THIRD_TEXT }], updatable: true, tagsVariable: drawn });

            // Assert
            expect(context.tagBag.map((t) => [t.colour, t.size])).toEqual([["#444444", 12], ["#444444", 12], ["#444444", 12]]);
        });
    });

    describe("placeTags", () => {
        const styleOf = ({ id }: Inputs.Tag.TagDto): CSSStyleDeclaration => document.getElementById(id!)!.style;
        const looksOf = (drawn: Inputs.Tag.TagDto): string[] => {
            const { position, transform, fontWeight, fontSize, left, top, display } = styleOf(drawn);
            return [position, transform, fontWeight, fontSize, left, top, display];
        };
        const seen = { x: 40, y: 30, distance: 50 };

        it("should put each tag over the place its point is seen at, in its own size and color", () => {
            // Arrange
            const drawn = tag.drawTags({ tags: [{ text: TEXT, position: POSITION, size: SIZE, colour: COLOUR }, { text: SECOND_TEXT }] });

            // Act
            tag.placeTags(([x, y]) => ({ x: x * 10, y: y * 10, distance: 1 }));

            // Assert
            expect(drawn.map(looksOf)).toEqual([
                ["absolute", "translate(-50%, -50%)", "300", "14px", "10px", "20px", "inline"],
                ["absolute", "translate(-50%, -50%)", "300", "12px", "0px", "0px", "inline"],
            ]);
            expect([styleOf(drawn[0]!).color, styleOf(drawn[0]!).backgroundColor]).toEqual(["rgb(51, 102, 153)", ""]);
        });

        it("should hide a tag whose point is not seen, and show it again when it is", () => {
            // Arrange
            const [drawn] = tag.drawTags({ tags: [{ text: TEXT }] });

            // Act
            const shown = [undefined, seen].map(place => {
                tag.placeTags(() => place);
                return styleOf(drawn!).display;
            });

            // Assert
            expect(shown).toEqual(["none", "inline"]);
        });

        it("should make a tag that adapts to depth smaller the farther away it is, and hide it when it is too small to read", () => {
            // Arrange
            const [drawn] = tag.drawTags({ tags: [{ text: TEXT, size: 13, adaptDepth: true }] });

            // Act
            const sizes = [0, 50, 100].map(distance => {
                tag.placeTags(() => ({ ...seen, distance }));
                return [styleOf(drawn!).fontSize, styleOf(drawn!).display];
            });

            // Assert
            expect(sizes).toEqual([["13px", "inline"], ["8px", "inline"], ["", "none"]]);
        });

        it("should put a plate behind the text of a tag that has one, and take it away with it", () => {
            // Arrange
            const drawn = tag.drawTag({ tag: { text: TEXT, background: "#ffd000" } });

            // Act
            tag.placeTags(() => seen);
            const plated = [styleOf(drawn).backgroundColor, styleOf(drawn).padding, styleOf(drawn).whiteSpace];
            tag.drawTag({ tag: { text: SECOND_TEXT }, updatable: true, tagVariable: drawn });
            tag.placeTags(() => seen);

            // Assert
            expect(plated).toEqual(["rgb(255, 208, 0)", "1px 6px", "nowrap"]);
            expect([styleOf(drawn).backgroundColor, document.getElementById(drawn.id!)!.textContent]).toEqual(["", SECOND_TEXT]);
        });

        it("should take a colour and a background as colours only, whatever else is written in them", () => {
            // Arrange
            const written = "red; position: fixed; inset: 0; background-image: url(https://example.com/seen)";
            const drawn = tag.drawTags({ tags: [{ text: TEXT, colour: written }, { text: TEXT, background: written }] });

            // Act
            tag.placeTags(() => seen);

            // Assert
            expect(drawn.map(styleOf).map(({ position, backgroundImage, color, display }) => [position, backgroundImage, color, display])).toEqual([["absolute", "", "", "inline"], ["absolute", "", "rgb(68, 68, 68)", "inline"]]);
        });

        it("should pass over a tag whose element the page has taken away", () => {
            // Arrange
            tag.drawTags({ tags: [{ text: TEXT }] });
            document.body.innerHTML = "";

            // Act
            const place = (): void => { tag.placeTags(() => seen); };

            // Assert
            expect(place).not.toThrow();
        });
    });

    describe("create with its defaults left to the DTO", () => {
        it("should give a tag that names only its text the documented position, colour, size and depth", () => {
            // Act
            const leftOut = tag.create({ text: TEXT });
            const spelled = tag.create(new Inputs.Tag.TagDto(TEXT));

            // Assert
            expect(leftOut).toEqual({ text: TEXT, position: [0, 0, 0], colour: "#444444", size: 12, adaptDepth: false });
            expect(leftOut).toEqual(spelled);
        });

        it("should give the documented defaults for properties handed as undefined", () => {
            // Act
            const handedUndefined = tag.create({ text: TEXT, position: undefined, colour: undefined, size: undefined, adaptDepth: undefined });

            // Assert
            expect(handedUndefined).toEqual({ text: TEXT, position: [0, 0, 0], colour: "#444444", size: 12, adaptDepth: false });
        });
    });
});
