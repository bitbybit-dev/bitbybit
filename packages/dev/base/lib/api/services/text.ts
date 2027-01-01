import * as Inputs from "../inputs";
import type * as Models from "../models";
import { defaultsVectorParams } from "../models/simplex";
import type { Point } from "./point";
import { InputError, resolveDto } from "../kernel-calls";
import type { BitbybitSettings } from "../kernel-calls/settings";
import { pointOnGround } from "./helpers/files/ground-axes";
import { strokeGlyph } from "./helpers/text/stroke-font";
import { textImagePngOf } from "./helpers/text/text-image-png";
import { pngLinkOf } from "./helpers/files/png";
import { xmlElementOf } from "./helpers/files/xml-element";
import { checkedFlag } from "./helpers/geometry/input-checks";
import type * as Resolved from "../resolved-inputs";
import type { Printable, TextLine } from "./text-types";

/**
 * Working with text: splitting, joining, searching, trimming, padding, changing case, regular
 * expressions and formatting with placeholders. `vectorChar` and `vectorText` turn text into line
 * paths drawn with a simple stroke font, so words can become geometry, and `textImage` draws text
 * into a PNG image. Positions in text count from 0.
 */
export class TextBitByBit {
    constructor(private readonly point: Point, private readonly settings: () => BitbybitSettings = () => ({})) {
    }

    /**
     * Passes a text through unchanged, so a value can be given a name and reused.
     *
     * Example: 'Hello World' -> 'Hello World'
     * @param inputs - The text
     * @returns The same text
     * @group create
     * @shortname text
     * @drawable false
     */
    create(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text;
    }

    /**
     * Cuts a text into pieces wherever a separator occurs; the separator itself is dropped.
     *
     * Example: 'apple,banana,cherry' split by ',' -> ['apple', 'banana', 'cherry']
     * @param inputs - The text and the separator
     * @returns The pieces, in order
     * @group transform
     * @shortname split
     * @drawable false
     * @example
     * ```typescript
     * const parts = bitbybit.text.split({ text: "apple,banana,cherry", separator: "," });
     * ```
     */
    split(inputs: Inputs.Text.TextSplitDto): string[] {
        const resolved = resolveDto(Inputs.Text.TextSplitDto, inputs) as Resolved.Text.TextSplitDto;
        return resolved.text.split(resolved.separator);
    }

    /**
     * Replaces every occurrence of a search text with another text.
     *
     * Example: 'hello hello' replacing 'hello' with 'hi' -> 'hi hi'
     * @param inputs - The text, what to search for and what to put in its place
     * @returns The text with the replacements made
     * @group transform
     * @shortname replaceAll
     * @drawable false
     * @example
     * ```typescript
     * const greeting = bitbybit.text.replaceAll({ text: "hello hello", search: "hello", replaceWith: "hi" });
     * ```
     */
    replaceAll(inputs: Inputs.Text.TextReplaceDto): string {
        const resolved = resolveDto(Inputs.Text.TextReplaceDto, inputs) as Resolved.Text.TextReplaceDto;
        return resolved.text.split(resolved.search).join(resolved.replaceWith);
    }

    /**
     * Joins a list of texts into one, with a separator between neighbors.
     *
     * Example: ['apple', 'banana', 'cherry'] joined by ', ' -> 'apple, banana, cherry'
     * @param inputs - The texts and the separator
     * @returns The joined text
     * @group transform
     * @shortname join
     * @drawable false
     * @example
     * ```typescript
     * const line = bitbybit.text.join({ list: ["apple", "banana"], separator: ", " });
     * ```
     */
    join(inputs: Inputs.Text.TextJoinDto): string {
        const resolved = resolveDto(Inputs.Text.TextJoinDto, inputs) as Resolved.Text.TextJoinDto;
        return resolved.list.join(resolved.separator);
    }

    /**
     * Turns any value into text, the way JavaScript prints it.
     *
     * Example: 42 -> '42', [1, 2] -> '1,2'
     * @param inputs - The value
     * @returns The value as text
     * @group transform
     * @shortname to string
     * @drawable false
     */
    toString<T>(inputs: Inputs.Text.ToStringDto<T>): string {
        return (inputs.item as Printable).toString();
    }

    /**
     * Turns every item of a list into text, the way JavaScript prints it.
     *
     * Example: [1, 2.5, true] -> ['1', '2.5', 'true']
     * @param inputs - The list of values
     * @returns One text per item, in order
     * @group transform
     * @shortname to strings
     * @drawable false
     */
    toStringEach<T>(inputs: Inputs.Text.ToStringEachDto<T>): string[] {
        return inputs.list.map(i => (i as Printable).toString());
    }

    /**
     * Fills numbered placeholders in a text with values: `{0}` takes the first value, `{1}` the
     * second, and so on.
     *
     * A placeholder without a value is left as it is.
     * Example: 'Point: ({0}, {1})' with [10, 5] -> 'Point: (10, 5)'
     * @param inputs - The text with placeholders and the values to fill in
     * @returns The filled-in text
     * @group transform
     * @shortname format
     * @drawable false
     * @example
     * ```typescript
     * const label = bitbybit.text.format({ text: "Point: ({0}, {1})", values: ["10", "5"] });
     * ```
     */
    format(inputs: Inputs.Text.TextFormatDto): string {
        const resolved = resolveDto(Inputs.Text.TextFormatDto, inputs) as Resolved.Text.TextFormatDto;
        return resolved.text.replace(/{(\d+)}/g, (match, number) => {
            return typeof resolved.values[number] !== "undefined" ? resolved.values[number] : match;
        });
    }

    /**
     * Tells whether a text contains a search text.
     *
     * Example: 'hello world' includes 'world' -> true
     * @param inputs - The text and what to look for
     * @returns True when the search text occurs in it
     * @group query
     * @shortname includes
     * @drawable false
     * @example
     * ```typescript
     * const has = bitbybit.text.includes({ text: "hello world", search: "world" });
     * ```
     */
    includes(inputs: Inputs.Text.TextSearchDto): boolean {
        const resolved = resolveDto(Inputs.Text.TextSearchDto, inputs) as Resolved.Text.TextSearchDto;
        return resolved.text.includes(resolved.search);
    }

    /**
     * Tells whether a text begins with a search text.
     *
     * Example: 'hello world' starts with 'hello' -> true
     * @param inputs - The text and what to look for at its start
     * @returns True when the text begins with it
     * @group query
     * @shortname starts with
     * @drawable false
     * @example
     * ```typescript
     * const starts = bitbybit.text.startsWith({ text: "hello world", search: "hello" });
     * ```
     */
    startsWith(inputs: Inputs.Text.TextSearchDto): boolean {
        const resolved = resolveDto(Inputs.Text.TextSearchDto, inputs) as Resolved.Text.TextSearchDto;
        return resolved.text.startsWith(resolved.search);
    }

    /**
     * Tells whether a text ends with a search text.
     *
     * Example: 'hello world' ends with 'world' -> true
     * @param inputs - The text and what to look for at its end
     * @returns True when the text ends with it
     * @group query
     * @shortname ends with
     * @drawable false
     * @example
     * ```typescript
     * const ends = bitbybit.text.endsWith({ text: "hello world", search: "world" });
     * ```
     */
    endsWith(inputs: Inputs.Text.TextSearchDto): boolean {
        const resolved = resolveDto(Inputs.Text.TextSearchDto, inputs) as Resolved.Text.TextSearchDto;
        return resolved.text.endsWith(resolved.search);
    }

    /**
     * Finds where a search text first occurs, counting characters from 0, or -1 when it does not
     * occur.
     *
     * Example: 'hello world' finding 'world' -> 6
     * @param inputs - The text and what to look for
     * @returns The position of the first occurrence, or -1
     * @group query
     * @shortname index of
     * @drawable false
     * @example
     * ```typescript
     * const at = bitbybit.text.indexOf({ text: "hello world", search: "world" });
     * ```
     */
    indexOf(inputs: Inputs.Text.TextSearchDto): number {
        const resolved = resolveDto(Inputs.Text.TextSearchDto, inputs) as Resolved.Text.TextSearchDto;
        return resolved.text.indexOf(resolved.search);
    }

    /**
     * Finds where a search text last occurs, counting characters from 0, or -1 when it does not
     * occur.
     *
     * Example: 'hello world hello' finding 'hello' -> 12
     * @param inputs - The text and what to look for
     * @returns The position of the last occurrence, or -1
     * @group query
     * @shortname last index of
     * @drawable false
     * @example
     * ```typescript
     * const at = bitbybit.text.lastIndexOf({ text: "hello world hello", search: "hello" });
     * ```
     */
    lastIndexOf(inputs: Inputs.Text.TextSearchDto): number {
        const resolved = resolveDto(Inputs.Text.TextSearchDto, inputs) as Resolved.Text.TextSearchDto;
        return resolved.text.lastIndexOf(resolved.search);
    }

    /**
     * Takes the characters from a start position up to, but not including, an end position.
     *
     * A start larger than the end swaps the two, and negative positions count as 0.
     * Example: 'hello world' from 0 to 5 -> 'hello'
     * @param inputs - The text and the start and end positions
     * @returns The characters in that range
     * @group transform
     * @shortname substring
     * @drawable false
     * @example
     * ```typescript
     * const word = bitbybit.text.substring({ text: "hello world", start: 0, end: 5 });
     * ```
     */
    substring(inputs: Inputs.Text.TextSubstringDto): string {
        const resolved = resolveDto(Inputs.Text.TextSubstringDto, inputs) as Resolved.Text.TextSubstringDto;
        return resolved.text.substring(resolved.start, resolved.end);
    }

    /**
     * Takes the characters from a start position up to, but not including, an end position.
     *
     * Unlike `substring`, a negative position counts from the end of the text.
     * Example: 'hello world' from 0 to 5 -> 'hello'; from -5 -> 'world'
     * @param inputs - The text and the start and end positions
     * @returns The characters in that range
     * @group transform
     * @shortname slice
     * @drawable false
     * @example
     * ```typescript
     * const tail = bitbybit.text.slice({ text: "hello world", start: 6, end: 11 });
     * ```
     */
    slice(inputs: Inputs.Text.TextSubstringDto): string {
        const resolved = resolveDto(Inputs.Text.TextSubstringDto, inputs) as Resolved.Text.TextSubstringDto;
        return resolved.text.slice(resolved.start, resolved.end);
    }

    /**
     * Reads the character at a position, counting from 0.
     *
     * Example: 'hello' at 1 -> 'e'
     * @param inputs - The text and the position
     * @returns The character, or an empty text when the position is outside the text
     * @group query
     * @shortname char at
     * @drawable false
     * @example
     * ```typescript
     * const second = bitbybit.text.charAt({ text: "hello", index: 1 });
     * ```
     */
    charAt(inputs: Inputs.Text.TextIndexDto): string {
        const resolved = resolveDto(Inputs.Text.TextIndexDto, inputs) as Resolved.Text.TextIndexDto;
        return resolved.text.charAt(resolved.index);
    }

    /**
     * Removes spaces, tabs and line breaks from both ends of a text.
     *
     * Example: ' hello ' -> 'hello'
     * @param inputs - The text
     * @returns The trimmed text
     * @group transform
     * @shortname trim
     * @drawable false
     */
    trim(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.trim();
    }

    /**
     * Removes spaces, tabs and line breaks from the start of a text.
     *
     * Example: ' hello ' -> 'hello '
     * @param inputs - The text
     * @returns The text without leading whitespace
     * @group transform
     * @shortname trim start
     * @drawable false
     */
    trimStart(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.trimStart();
    }

    /**
     * Removes spaces, tabs and line breaks from the end of a text.
     *
     * Example: ' hello ' -> ' hello'
     * @param inputs - The text
     * @returns The text without trailing whitespace
     * @group transform
     * @shortname trim end
     * @drawable false
     */
    trimEnd(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.trimEnd();
    }

    /**
     * Adds a filler text in front until the text reaches a length; a text already that long is left
     * alone.
     *
     * Example: 'x' to length 3 with 'a' -> 'aax'
     * @param inputs - The text, the length to reach and the filler
     * @returns The padded text
     * @group transform
     * @shortname pad start
     * @drawable false
     * @example
     * ```typescript
     * const padded = bitbybit.text.padStart({ text: "7", length: 3, padString: "0" });
     * ```
     */
    padStart(inputs: Inputs.Text.TextPadDto): string {
        const resolved = resolveDto(Inputs.Text.TextPadDto, inputs) as Resolved.Text.TextPadDto;
        return resolved.text.padStart(resolved.length, resolved.padString);
    }

    /**
     * Adds a filler text behind until the text reaches a length; a text already that long is left
     * alone.
     *
     * Example: 'x' to length 3 with 'a' -> 'xaa'
     * @param inputs - The text, the length to reach and the filler
     * @returns The padded text
     * @group transform
     * @shortname pad end
     * @drawable false
     * @example
     * ```typescript
     * const padded = bitbybit.text.padEnd({ text: "x", length: 3, padString: "a" });
     * ```
     */
    padEnd(inputs: Inputs.Text.TextPadDto): string {
        const resolved = resolveDto(Inputs.Text.TextPadDto, inputs) as Resolved.Text.TextPadDto;
        return resolved.text.padEnd(resolved.length, resolved.padString);
    }

    /**
     * Turns every letter into a capital.
     *
     * Example: 'hello' -> 'HELLO'
     * @param inputs - The text
     * @returns The text in capitals
     * @group transform
     * @shortname to upper case
     * @drawable false
     */
    toUpperCase(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.toUpperCase();
    }

    /**
     * Turns every letter into lower case.
     *
     * Example: 'HELLO' -> 'hello'
     * @param inputs - The text
     * @returns The text in lower case
     * @group transform
     * @shortname to lower case
     * @drawable false
     */
    toLowerCase(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.toLowerCase();
    }

    /**
     * Turns the first character into a capital and leaves the rest as it is.
     *
     * Example: 'hello world' -> 'Hello world'
     * @param inputs - The text
     * @returns The text with its first character capitalized
     * @group transform
     * @shortname capitalize first
     * @drawable false
     */
    toUpperCaseFirst(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        if (!resolved.text) {
            return resolved.text;
        }
        return resolved.text.charAt(0).toUpperCase() + resolved.text.slice(1);
    }

    /**
     * Turns the first character into lower case and leaves the rest as it is.
     *
     * Example: 'Hello World' -> 'hello World'
     * @param inputs - The text
     * @returns The text with its first character in lower case
     * @group transform
     * @shortname uncapitalize first
     * @drawable false
     */
    toLowerCaseFirst(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        if (!resolved.text) {
            return resolved.text;
        }
        return resolved.text.charAt(0).toLowerCase() + resolved.text.slice(1);
    }

    /**
     * Repeats a text a number of times, end to end.
     *
     * Example: 'ha' three times -> 'hahaha'
     * @param inputs - The text and how many times to repeat it
     * @returns The repeated text
     * @group transform
     * @shortname repeat
     * @drawable false
     * @example
     * ```typescript
     * const laugh = bitbybit.text.repeat({ text: "ha", count: 3 });
     * ```
     */
    repeat(inputs: Inputs.Text.TextRepeatDto): string {
        const resolved = resolveDto(Inputs.Text.TextRepeatDto, inputs) as Resolved.Text.TextRepeatDto;
        return resolved.text.repeat(resolved.count);
    }

    /**
     * Reverses the order of the characters.
     *
     * Example: 'hello' -> 'olleh'
     * @param inputs - The text
     * @returns The reversed text
     * @group transform
     * @shortname reverse
     * @drawable false
     */
    reverse(inputs: Inputs.Text.TextDto): string {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.split("").reverse().join("");
    }

    /**
     * Counts the characters in a text.
     *
     * Example: 'hello' -> 5
     * @param inputs - The text
     * @returns The number of characters
     * @group query
     * @shortname length
     * @drawable false
     */
    length(inputs: Inputs.Text.TextDto): number {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return resolved.text.length;
    }

    /**
     * Tells whether a text is empty or holds only whitespace.
     *
     * Example: ' ' -> true, 'a' -> false
     * @param inputs - The text
     * @returns True when there is nothing but whitespace
     * @group query
     * @shortname is empty
     * @drawable false
     */
    isEmpty(inputs: Inputs.Text.TextDto): boolean {
        const resolved = resolveDto(Inputs.Text.TextDto, inputs) as Resolved.Text.TextDto;
        return !resolved.text || resolved.text.trim().length === 0;
    }

    /**
     * Joins several texts into one with nothing between them.
     *
     * Example: ['hello', ' ', 'world'] -> 'hello world'
     * @param inputs - The texts to join
     * @returns The joined text
     * @group transform
     * @shortname concat
     * @drawable false
     * @example
     * ```typescript
     * const sentence = bitbybit.text.concat({ texts: ["hello", " ", "world"] });
     * ```
     */
    concat(inputs: Inputs.Text.TextConcatDto): string {
        const resolved = resolveDto(Inputs.Text.TextConcatDto, inputs) as Resolved.Text.TextConcatDto;
        return resolved.texts.join("");
    }

    /**
     * Tells whether a regular expression matches somewhere in a text.
     *
     * Example: 'hello123' against '[0-9]+' -> true
     * @param inputs - The text, the pattern and the flags
     * @returns True when the pattern matches
     * @group regex
     * @shortname test regex
     * @drawable false
     * @example
     * ```typescript
     * const hasDigits = bitbybit.text.regexTest({ text: "hello123", pattern: "[0-9]+", flags: "" });
     * ```
     */
    regexTest(inputs: Inputs.Text.TextRegexDto): boolean {
        const resolved = resolveDto(Inputs.Text.TextRegexDto, inputs) as Resolved.Text.TextRegexDto;
        const regex = new RegExp(resolved.pattern, resolved.flags);
        return regex.test(resolved.text);
    }

    /**
     * Finds the parts of a text that a regular expression matches.
     *
     * With the `g` flag every match is listed; without it only the first match and its capture
     * groups. No match gives null.
     * Example: 'hello123world456' against '[0-9]+' with 'g' -> ['123', '456']
     * @param inputs - The text, the pattern and the flags
     * @returns The matches, or null when there are none
     * @group regex
     * @shortname regex match
     * @drawable false
     * @example
     * ```typescript
     * const numbers = bitbybit.text.regexMatch({ text: "hello123world456", pattern: "[0-9]+", flags: "g" });
     * ```
     */
    regexMatch(inputs: Inputs.Text.TextRegexDto): string[] | null {
        const resolved = resolveDto(Inputs.Text.TextRegexDto, inputs) as Resolved.Text.TextRegexDto;
        const regex = new RegExp(resolved.pattern, resolved.flags);
        const result = resolved.text.match(regex);
        return result ? Array.from(result) : null;
    }

    /**
     * Replaces what a regular expression matches with another text.
     *
     * With the `g` flag every match is replaced; without it only the first.
     * Example: 'hello123world456' against '[0-9]+' with 'g', replaced by 'X' -> 'helloXworldX'
     * @param inputs - The text, the pattern, the flags and the replacement
     * @returns The text with the replacements made
     * @group regex
     * @shortname regex replace
     * @drawable false
     * @example
     * ```typescript
     * const clean = bitbybit.text.regexReplace({ text: "hello123world456", pattern: "[0-9]+", flags: "g", replaceWith: "X" });
     * ```
     */
    regexReplace(inputs: Inputs.Text.TextRegexReplaceDto): string {
        const resolved = resolveDto(Inputs.Text.TextRegexReplaceDto, inputs) as Resolved.Text.TextRegexReplaceDto;
        const regex = new RegExp(resolved.pattern, resolved.flags);
        return resolved.text.replace(regex, resolved.replaceWith);
    }

    /**
     * Finds where a regular expression first matches, counting characters from 0, or -1 when it
     * does not match.
     *
     * Example: 'hello123' against '[0-9]+' -> 5
     * @param inputs - The text, the pattern and the flags
     * @returns The position of the first match, or -1
     * @group regex
     * @shortname regex search
     * @drawable false
     * @example
     * ```typescript
     * const at = bitbybit.text.regexSearch({ text: "hello123", pattern: "[0-9]+", flags: "" });
     * ```
     */
    regexSearch(inputs: Inputs.Text.TextRegexDto): number {
        const resolved = resolveDto(Inputs.Text.TextRegexDto, inputs) as Resolved.Text.TextRegexDto;
        const regex = new RegExp(resolved.pattern, resolved.flags);
        return resolved.text.search(regex);
    }

    /**
     * Cuts a text into pieces wherever a regular expression matches; the matches themselves are
     * dropped.
     *
     * Example: 'a1b2c3' split by '[0-9]+' -> ['a', 'b', 'c', '']
     * @param inputs - The text, the pattern and the flags
     * @returns The pieces, in order
     * @group regex
     * @shortname regex split
     * @drawable false
     * @example
     * ```typescript
     * const letters = bitbybit.text.regexSplit({ text: "a1b2c3", pattern: "[0-9]+", flags: "" });
     * ```
     */
    regexSplit(inputs: Inputs.Text.TextRegexDto): string[] {
        const resolved = resolveDto(Inputs.Text.TextRegexDto, inputs) as Resolved.Text.TextRegexDto;
        const regex = new RegExp(resolved.pattern, resolved.flags);
        return resolved.text.split(regex);
    }

    /**
     * Draws one character as line paths with a simple stroke font.
     *
     * The paths lie flat on the XZ plane, the character `height` tall, and come with its width and
     * height. Accented Latin letters are drawn with their marks, other unknown characters as a
     * question mark.
     * Example: 'A' at height 10 -> the strokes of an A, 10 units tall
     * @param inputs - The character, its height and its offsets
     * @returns The character's width, height and stroke paths as lists of points
     * @group vector
     * @shortname vector char
     * @drawable false
     * @example
     * ```typescript
     * const letter = bitbybit.text.vectorChar({ char: "A", height: 10, xOffset: 0, yOffset: 0, extrudeOffset: 0 });
     * ```
     */
    vectorChar(inputs: Inputs.Text.VectorCharDto): Models.Text.VectorCharData {
        const resolved = resolveDto(Inputs.Text.VectorCharDto, inputs) as Resolved.Text.VectorCharDto;
        const {
            xOffset, yOffset, font, input, height, extrudeOffset
        } = this.vectorParamsChar(resolved);
        const glyph = strokeGlyph(font, input.charCodeAt(0));
        const ratio = (height - extrudeOffset) / font.height;
        const extrudeYOffset = (extrudeOffset / 2);
        const width = glyph.advance * ratio;
        const paths = glyph.strokes.map(stroke => stroke.map(([x, y]) => this.onGround(ratio * x + xOffset, ratio * y + yOffset + extrudeYOffset)));
        return { width, height, paths };
    }

    /**
     * Draws a text, with line breaks, as line paths with a simple stroke font.
     *
     * Each line comes back as its characters with their paths, laid out flat on the XZ plane with
     * the given height, spacing and alignment; `centerOnOrigin` puts the middle of the block at the
     * origin.
     * Example: 'Hello' at height 10 -> five characters with their strokes
     * @param inputs - The text and how to lay it out
     * @returns One entry per line, each with its characters and their stroke paths
     * @group vector
     * @shortname vector text
     * @drawable false
     * @example
     * ```typescript
     * const lines = bitbybit.text.vectorText({
     *     text: "Hello\nWorld",
     *     height: 10,
     *     align: Bit.Inputs.Base.horizontalAlignEnum.center,
     *     centerOnOrigin: true,
     * });
     * ```
     */
    vectorText(inputs: Inputs.Text.VectorTextDto): Models.Text.VectorTextData[] {
        const resolved = resolveDto(Inputs.Text.VectorTextDto, inputs) as Resolved.Text.VectorTextDto;
        const {
            xOffset, yOffset, height, align, extrudeOffset, lineSpacing, letterSpacing
        } = Object.assign({}, defaultsVectorParams, resolved);

        const text = resolved.text;
        if (typeof text !== "string") {
            throw new Error("text must be a string");
        }

        const extraLetterSpacing = (height * letterSpacing);

        let maxWidth = 0;
        let line: TextLine = { width: 0, height: 0, chars: [] };
        let lines: TextLine[] = [];

        const pushLine = (): void => {
            maxWidth = Math.max(maxWidth, line.width);

            if (line.chars.length) {
                lines.push(line);
            }
            line = { width: 0, height: 0, chars: [] };
        };

        let x = xOffset;
        let y = yOffset;
        let vchar;
        const il = text.length;
        for (let i = 0; i < il; i++) {
            const character = text[i]!;
            if (character === "\n") {
                pushLine();

                x = xOffset;
                y -= height * lineSpacing;
                continue;
            }
            vchar = this.vectorChar({ xOffset: x, yOffset: y, height, extrudeOffset, char: character });

            const width = vchar.width + extraLetterSpacing;
            x += width;

            line.width += width;
            line.height = Math.max(line.height, vchar.height);
            if (character !== " ") {
                line.chars = line.chars.concat(vchar);
            }
        }
        if (line.chars.length) {
            pushLine();
        }

        lines = lines.map((line) => {
            const diff = maxWidth - line.width;
            if (align === Inputs.Base.horizontalAlignEnum.right) {
                return this.translateLine(diff, line);
            } else if (align === Inputs.Base.horizontalAlignEnum.center) {
                return this.translateLine(diff / 2, line);
            } else {
                return line;
            }
        });

        if (resolved.centerOnOrigin) {
            const pointsFlat: Inputs.Base.Point3[] = [];

            lines.forEach((line) => {
                line.chars.forEach((vchar) => {
                    vchar.paths.forEach((path) => {
                        pointsFlat.push(...path);
                    });
                });
            });

            const bbox = this.point.boundingBoxOfPoints({
                points: pointsFlat,
            }) as Required<Inputs.Base.BoundingBox>;

            lines.forEach((line) => {
                line.chars.forEach((vchar) => {
                    vchar.paths = vchar.paths.map((path) => {
                        const pts = this.point.translatePoints({
                            points: path,
                            translation: [
                                -bbox.center[0],
                                -bbox.center[1],
                                -bbox.center[2],
                            ],
                        });
                        return pts;
                    });
                    return vchar;
                });
            });
        }

        return lines;
    }

    /**
     * Draws text into a PNG image and gives it as a data link, for a texture or a decal.
     *
     * The text is drawn in the built-in line font, or in the TrueType font given as `font`; the same
     * inputs give the same pixels everywhere.
     * Example: 'Hello' -> a PNG data link of black text on a transparent background
     * @param inputs - The text, its font and look, and the size of the image
     * @returns The PNG image as a `data:image/png;base64,` link
     * @group image
     * @shortname text image
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const link = bitbybit.text.textImage({ text: "Hello\nWorld", width: 512, height: 256, color: "#1a1a1a" });
     * ```
     */
    textImage(inputs: Inputs.Text.TextImageDto): string {
        const resolved = resolveDto(Inputs.Text.TextImageDto, inputs) as Resolved.Text.TextImageDto;
        const fit = checkedFlag(resolved.fit, "fit");
        return pngLinkOf(textImagePngOf({ ...resolved, font: resolved.font, letterHeight: fit ? undefined : resolved.letterHeight }));
    }

    /**
     * Reads an XML text into its outermost element, with everything inside it as plain JSON.
     *
     * Comments and processing instructions are left out, and entities such as `&amp;` become their
     * characters. An element has a `name`, its `attributes`, its `children` and its `text`. XML that is
     * cut off or closes its elements out of order is refused.
     * @param inputs - The XML text
     * @returns The outermost element
     * @group parse
     * @shortname read xml
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const robot = bitbybit.text.readXml({ text: "<robot name=\"arm\"><link name=\"base\"/></robot>" });
     * const links = robot.children.filter(({ name }) => name === "link").map(({ attributes }) => attributes.name);
     * ```
     */
    readXml(inputs: Inputs.Text.ReadXmlDto): Inputs.Text.XmlElement {
        const { text } = resolveDto(Inputs.Text.ReadXmlDto, inputs);
        if (typeof text !== "string") {
            throw new InputError("`text` must be the XML as text.", "text");
        }
        return xmlElementOf(text, "text");
    }

    private onGround(x: number, y: number): Inputs.Base.Point3 {
        return pointOnGround(x, y, this.settings().coordinateSystem);
    }

    private vectorParamsChar(inputs: Resolved.Text.VectorCharDto): typeof defaultsVectorParams {
        const params = Object.assign({}, defaultsVectorParams, inputs);
        params.input = inputs.char || params.char;
        return params;
    }

    private translateLine(x: number, line: TextLine): TextLine {
        line.chars = line.chars.map((vchar) => {
            vchar.paths = vchar.paths.map((path) => {
                const pts = this.point.translatePoints({
                    points: path,
                    translation: this.onGround(x, 0),
                });
                return pts;
            });
            return vchar;
        });
        return line;
    }
}
