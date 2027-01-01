import * as Inputs from "../inputs";
import type { MathBitByBit } from "./math";
import { resolveDto } from "../kernel-calls";
import type * as Resolved from "../resolved-inputs";
import { linearToSrgb, srgbToLinear } from "./helpers/color/color-space";
import { hexChannels, hexOfChannels, hslChannels } from "./helpers/color/color-forms";
import { CHANNEL_MAX } from "./helpers/color/css-colors.constants";
import { InputError } from "../kernel-calls/errors";

const RED_BRIGHTNESS = 0.299;
const GREEN_BRIGHTNESS = 0.587;
const BLUE_BRIGHTNESS = 0.114;
const BRIGHT_ABOVE = 186;

/**
 * Colors in the two forms the library uses: a hex text such as `#ff5733`, and an object `{ r, g, b
 * }` or `{ r, g, b, a }` whose channels run either from 0 to 255 or from 0 to 1. The methods here
 * build colors in each form, convert between them with an explicit channel range, read single
 * channels and invert a color.
 */
export class Color {


    constructor(private readonly math: MathBitByBit) { }

    /**
     * Passes a hex color through unchanged, so a color can be given a name and reused.
     *
     * Example: '#FF5733' -> '#FF5733'
     * @param inputs - The hex color
     * @returns The same hex color
     * @group create
     * @shortname color hex
     * @drawable false
     */
    hexColor(inputs: Inputs.Color.HexDto): Inputs.Base.Color {
        const resolved = resolveDto(Inputs.Color.HexDto, inputs) as Resolved.Color.HexDto;
        return resolved.color;
    }

    /**
     * Passes an `{ r, g, b }` color with channels from 0 to 255 through unchanged, so it can be
     * given a name and reused.
     *
     * Example: { r: 255, g: 87, b: 51 } -> the same object
     * @param inputs - The color object
     * @returns The same color object
     * @group create
     * @shortname color rgb 0-255
     * @drawable false
     */
    rgb255Color(inputs: Inputs.Color.Rgb255Dto): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.Rgb255Dto, inputs) as Resolved.Color.Rgb255Dto;
        return resolved.colorRgb;
    }

    /**
     * Passes an `{ r, g, b }` color with channels from 0 to 1 through unchanged, so it can be
     * given a name and reused.
     *
     * Example: { r: 1, g: 0.34, b: 0.2 } -> the same object
     * @param inputs - The color object
     * @returns The same color object
     * @group create
     * @shortname color rgb 0-1
     * @drawable false
     */
    rgb1Color(inputs: Inputs.Color.Rgb1Dto): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.Rgb1Dto, inputs) as Resolved.Color.Rgb1Dto;
        return resolved.colorRgb;
    }

    /**
     * Passes an `{ r, g, b, a }` color with color channels from 0 to 255 and opacity from 0 to 1
     * through unchanged, so it can be given a name and reused.
     *
     * Example: { r: 255, g: 87, b: 51, a: 1 } -> the same object
     * @param inputs - The color object
     * @returns The same color object
     * @group create
     * @shortname color rgba 0-255
     * @drawable false
     */
    rgba255Color(inputs: Inputs.Color.Rgba255Dto): Inputs.Base.ColorRGBA {
        const resolved = resolveDto(Inputs.Color.Rgba255Dto, inputs) as Resolved.Color.Rgba255Dto;
        return resolved.colorRgba;
    }

    /**
     * Passes an `{ r, g, b, a }` color with every channel from 0 to 1 through unchanged, so it can
     * be given a name and reused.
     *
     * Example: { r: 1, g: 0.34, b: 0.2, a: 1 } -> the same object
     * @param inputs - The color object
     * @returns The same color object
     * @group create
     * @shortname color rgba 0-1
     * @drawable false
     */
    rgba1Color(inputs: Inputs.Color.Rgba1Dto): Inputs.Base.ColorRGBA {
        const resolved = resolveDto(Inputs.Color.Rgba1Dto, inputs) as Resolved.Color.Rgba1Dto;
        return resolved.colorRgba;
    }

    /**
     * Builds an `{ r, g, b }` color from three separate channel values from 0 to 255.
     *
     * Example: r 255, g 87, b 51 -> { r: 255, g: 87, b: 51 }
     * @param inputs - The red, green and blue values
     * @returns The color object
     * @group create
     * @shortname atomic color rgb 0-255
     * @drawable false
     * @example
     * ```typescript
     * const orange = bitbybit.color.rgbAtomic255Color({ r: 255, g: 87, b: 51 });
     * ```
     */
    rgbAtomic255Color(inputs: Inputs.Color.RgbAttomic255Dto): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.RgbAttomic255Dto, inputs) as Resolved.Color.RgbAttomic255Dto;
        return { ...resolved };
    }

    /**
     * Builds an `{ r, g, b }` color from three separate channel values from 0 to 1.
     *
     * Example: r 1, g 0.34, b 0.2 -> { r: 1, g: 0.34, b: 0.2 }
     * @param inputs - The red, green and blue values
     * @returns The color object
     * @group create
     * @shortname atomic color rgb 0-1
     * @drawable false
     * @example
     * ```typescript
     * const orange = bitbybit.color.rgbAtomic1Color({ r: 1, g: 0.34, b: 0.2 });
     * ```
     */
    rgbAtomic1Color(inputs: Inputs.Color.RgbAttomic1Dto): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.RgbAttomic1Dto, inputs) as Resolved.Color.RgbAttomic1Dto;
        return { ...resolved };
    }

    /**
     * Reads a hex color into an `{ r, g, b }` object with channels from 0 to 255.
     *
     * The text holds six hex digits or three, each standing for a pair, with or without `#`;
     * anything else throws an error.
     * Example: '#FF5733' -> { r: 255, g: 87, b: 51 }, '#f53' -> { r: 255, g: 85, b: 51 }
     * @param inputs - The hex color
     * @returns The color object with channels from 0 to 255
     * @group convert
     * @shortname hex to rgb
     * @drawable false
     * @example
     * ```typescript
     * const rgb = bitbybit.color.hexToRgb({ color: "#ff5733" });
     * ```
     */
    hexToRgb(inputs: Inputs.Color.HexDto): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.HexDto, inputs) as Resolved.Color.HexDto;
        const channels = hexChannels(resolved.color);
        if (!channels) {
            throw new Error(`Invalid hex color: ${resolved.color}`);
        }
        const [r, g, b] = channels;
        return { r, g, b };
    }

    /**
     * Writes a hex color with an opacity as a CSS `rgba()` color, for a style that needs to see
     * through.
     *
     * Example: '#ff5733' with alpha 0.5 -> 'rgba(255, 87, 51, 0.5)'
     * @param inputs - The hex color and its opacity
     * @returns The CSS color text
     * @group convert
     * @shortname hex to rgba
     * @drawable false
     * @example
     * ```typescript
     * const fill = bitbybit.color.hexToRgba({ color: "#ff5733", alpha: 0.5 });
     * ```
     */
    hexToRgba(inputs: Inputs.Color.HexAlphaDto): string {
        const resolved = resolveDto(Inputs.Color.HexAlphaDto, inputs) as Resolved.Color.HexAlphaDto;
        if (!Number.isFinite(resolved.alpha)) {
            throw new InputError(`\`alpha\` is ${String(resolved.alpha)}, not a finite number.`, "alpha");
        }
        const { r, g, b } = this.hexToRgb({ color: resolved.color });
        const alpha = this.math.clamp({ number: resolved.alpha, min: 0, max: 1 });
        return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`;
    }

    /**
     * Writes a color given by hue, saturation and lightness as a hex color: a way to pick colors
     * that differ by hue alone, such as a palette spread round the wheel.
     *
     * The hue wraps round; saturation and lightness are held between 0 and 1.
     * Example: hue 0, saturation 1, lightness 0.5 -> '#ff0000'; hue 210, 0.6, 0.5 -> '#3380cc'
     * @param inputs - The hue in degrees, the saturation and the lightness
     * @returns The hex color
     * @group convert
     * @shortname hsl to hex
     * @drawable false
     * @example
     * ```typescript
     * const blue = bitbybit.color.hslToHex({ hue: 210, saturation: 0.6, lightness: 0.5 });
     * ```
     */
    hslToHex(inputs: Inputs.Color.HslDto): Inputs.Base.Color {
        const resolved = resolveDto(Inputs.Color.HslDto, inputs) as Resolved.Color.HslDto;
        const notFinite = (["hue", "saturation", "lightness"] as const).find(name => !Number.isFinite(resolved[name]));
        if (notFinite !== undefined) {
            throw new InputError(`\`${notFinite}\` is ${String(resolved[notFinite])}, not a finite number.`, notFinite);
        }
        const held = (value: number): number => this.math.clamp({ number: value, min: 0, max: 1 });
        const [r, g, b] = hslChannels(resolved.hue, held(resolved.saturation), held(resolved.lightness));
        return this.rgbToHex({ r, g, b, min: 0, max: 1 });
    }

    /**
     * Writes three channel values as a hex color.
     *
     * `min` and `max` give the values' range; a range other than 0 to 255 is remapped first, and
     * each channel is rounded and held between 0 and 255.
     * Example: r 255, g 87, b 51 in [0,255] -> '#ff5733'; r 1, g 0.5, b 0.2 in [0,1] -> '#ff8033'
     * @param inputs - The red, green and blue values and their range
     * @returns The hex color
     * @group convert
     * @shortname rgb to hex
     * @drawable false
     * @example
     * ```typescript
     * const hex = bitbybit.color.rgbToHex({ r: 1, g: 0.5, b: 0.2, min: 0, max: 1 });
     * ```
     */
    rgbToHex(inputs: Inputs.Color.RGBMinMaxDto): Inputs.Base.Color {
        const resolved = resolveDto(Inputs.Color.RGBMinMaxDto, inputs) as Resolved.Color.RGBMinMaxDto;
        const byteOf = (channel: number): number => {
            const scaled = resolved.min === 0 && resolved.max === CHANNEL_MAX ? channel : this.math.remap({ number: channel, fromLow: resolved.min, fromHigh: resolved.max, toLow: 0, toHigh: CHANNEL_MAX });
            return Math.min(CHANNEL_MAX, Math.max(0, Math.round(scaled)));
        };
        return hexOfChannels([byteOf(resolved.r), byteOf(resolved.g), byteOf(resolved.b)]);
    }


    /**
     * Writes an `{ r, g, b }` color as a hex color.
     *
     * `min` and `max` say which range the channels use; a range other than 0 to 255 is remapped
     * first.
     * Example: { r: 1, g: 0.5, b: 0.2 } in [0,1] -> '#ff8033'
     * @param inputs - The color object and the range its channels use
     * @returns The hex color
     * @group convert
     * @shortname rgb obj to hex
     * @drawable false
     * @example
     * ```typescript
     * const hex = bitbybit.color.rgbObjToHex({ rgb: { r: 1, g: 0.5, b: 0.2 }, min: 0, max: 1 });
     * ```
     */
    rgbObjToHex(inputs: Inputs.Color.RGBObjectMaxDto): Inputs.Base.Color {
        const resolved = resolveDto(Inputs.Color.RGBObjectMaxDto, inputs) as Resolved.Color.RGBObjectMaxDto;
        return this.rgbToHex({ r: resolved.rgb.r, g: resolved.rgb.g, b: resolved.rgb.b, min: resolved.min, max: resolved.max });
    }

    /**
     * Reads a hex color into an `{ r, g, b }` object with the channels remapped to a range of your
     * choice.
     *
     * Example: '#FF5733' mapped to [0,1] -> { r: 1, g: 0.341, b: 0.2 }
     * @param inputs - The hex color and the range to map the channels to
     * @returns The color object with channels in that range
     * @group convert
     * @shortname hex to rgb mapped
     * @drawable false
     * @example
     * ```typescript
     * const rgb = bitbybit.color.hexToRgbMapped({ color: "#ff5733", from: 0, to: 1 });
     * ```
     */
    hexToRgbMapped(inputs: Inputs.Color.HexDtoMapped): Inputs.Base.ColorRGB {
        const resolved = resolveDto(Inputs.Color.HexDtoMapped, inputs) as Resolved.Color.HexDtoMapped;
        const rgb = this.hexToRgb(resolved);
        return {
            r: this.math.remap({ number: rgb.r, fromLow: 0, fromHigh: 255, toLow: resolved.from, toHigh: resolved.to }),
            g: this.math.remap({ number: rgb.g, fromLow: 0, fromHigh: 255, toLow: resolved.from, toHigh: resolved.to }),
            b: this.math.remap({ number: rgb.b, fromLow: 0, fromHigh: 255, toLow: resolved.from, toHigh: resolved.to }),
        };
    }

    /**
     * Reads the red channel of a hex color, remapped to a range of your choice.
     *
     * Example: '#FF5733' in [0,1] -> 1
     * @param inputs - The hex color and the range to map the channel to
     * @returns The red channel in that range
     * @group hex to
     * @shortname red
     * @drawable false
     * @example
     * ```typescript
     * const red = bitbybit.color.getRedParam({ color: "#ff5733", from: 0, to: 1 });
     * ```
     */
    getRedParam(inputs: Inputs.Color.HexDtoMapped): number {
        const resolved = resolveDto(Inputs.Color.HexDtoMapped, inputs) as Resolved.Color.HexDtoMapped;
        const rgb = this.hexToRgbMapped(resolved);
        return rgb.r;
    }

    /**
     * Reads the green channel of a hex color, remapped to a range of your choice.
     *
     * Example: '#FF5733' in [0,1] -> 0.341
     * @param inputs - The hex color and the range to map the channel to
     * @returns The green channel in that range
     * @group hex to
     * @shortname green
     * @drawable false
     * @example
     * ```typescript
     * const green = bitbybit.color.getGreenParam({ color: "#ff5733", from: 0, to: 1 });
     * ```
     */
    getGreenParam(inputs: Inputs.Color.HexDtoMapped): number {
        const resolved = resolveDto(Inputs.Color.HexDtoMapped, inputs) as Resolved.Color.HexDtoMapped;
        const rgb = this.hexToRgbMapped(resolved);
        return rgb.g;
    }

    /**
     * Reads the blue channel of a hex color, remapped to a range of your choice.
     *
     * Example: '#FF5733' in [0,1] -> 0.2
     * @param inputs - The hex color and the range to map the channel to
     * @returns The blue channel in that range
     * @group hex to
     * @shortname blue
     * @drawable false
     * @example
     * ```typescript
     * const blue = bitbybit.color.getBlueParam({ color: "#ff5733", from: 0, to: 1 });
     * ```
     */
    getBlueParam(inputs: Inputs.Color.HexDtoMapped): number {
        const resolved = resolveDto(Inputs.Color.HexDtoMapped, inputs) as Resolved.Color.HexDtoMapped;
        const rgb = this.hexToRgbMapped(resolved);
        return rgb.b;
    }

    /**
     * Reads the red channel of an `{ r, g, b }` color.
     *
     * Example: { r: 255, g: 87, b: 51 } -> 255
     * @param inputs - The color object
     * @returns The red channel, in whatever range the object uses
     * @group rgb to
     * @shortname red
     * @drawable false
     */
    rgbToRed(inputs: Inputs.Color.RGBObjectDto): number {
        return inputs.rgb.r;
    }

    /**
     * Reads the green channel of an `{ r, g, b }` color.
     *
     * Example: { r: 255, g: 87, b: 51 } -> 87
     * @param inputs - The color object
     * @returns The green channel, in whatever range the object uses
     * @group rgb to
     * @shortname green
     * @drawable false
     */
    rgbToGreen(inputs: Inputs.Color.RGBObjectDto): number {
        return inputs.rgb.g;
    }

    /**
     * Reads the blue channel of an `{ r, g, b }` color.
     *
     * Example: { r: 255, g: 87, b: 51 } -> 51
     * @param inputs - The color object
     * @returns The blue channel, in whatever range the object uses
     * @group rgb to
     * @shortname blue
     * @drawable false
     */
    rgbToBlue(inputs: Inputs.Color.RGBObjectDto): number {
        return inputs.rgb.b;
    }

    /**
     * Inverts a hex color, turning each channel into its opposite: 255 minus the value.
     *
     * With `blackAndWhite` on, the result is plain black for a light color or white for a dark
     * one, which suits text on a colored background.
     * Example: '#FF5733' -> '#00a8cc'; with blackAndWhite -> '#ffffff'
     * @param inputs - The hex color and whether to reduce the result to black or white
     * @returns The inverted hex color
     * @group hex to
     * @shortname invert color
     * @drawable false
     * @example
     * ```typescript
     * const textColor = bitbybit.color.invert({ color: "#ff5733", blackAndWhite: true });
     * ```
     */
    invert(inputs: Inputs.Color.InvertHexDto): Inputs.Base.Color {
        const resolved = resolveDto(Inputs.Color.InvertHexDto, inputs) as Resolved.Color.InvertHexDto;
        const { r, g, b } = this.hexToRgbMapped({ color: resolved.color, from: 0, to: CHANNEL_MAX });
        if (resolved.blackAndWhite) {
            return (r * RED_BRIGHTNESS + g * GREEN_BRIGHTNESS + b * BLUE_BRIGHTNESS) > BRIGHT_ABOVE
                ? "#000000"
                : "#ffffff";
        }
        const rInv = (CHANNEL_MAX - r);
        const gInv = (CHANNEL_MAX - g);
        const bInv = (CHANNEL_MAX - b);
        return this.rgbToHex({ r: rInv, g: gInv, b: bInv, min: 0, max: CHANNEL_MAX });
    }

    /**
     * Turns one sRGB-encoded color channel into linear light, the form glTF, STEP colors read by
     * XCAF and the renderers' lighting work in. A hex color's channels are sRGB-encoded.
     *
     * Example: 0.5 -> 0.214
     * @param inputs - The encoded channel, from 0 to 1
     * @returns The linear channel, from 0 to 1
     * @group linear light
     * @shortname srgb to linear
     * @drawable false
     * @example
     * ```typescript
     * const { r, g, b } = bitbybit.color.hexToRgbMapped({ color: "#ff8800", from: 0, to: 1 });
     * const linear = [r, g, b].map(channel => bitbybit.color.srgbToLinear({ channel }));
     * ```
     */
    srgbToLinear(inputs: Inputs.Color.ChannelDto): number {
        const resolved = resolveDto(Inputs.Color.ChannelDto, inputs) as Resolved.Color.ChannelDto;
        return srgbToLinear(resolved.channel);
    }

    /**
     * Turns one linear-light color channel back into its sRGB encoding, the inverse of
     * `srgbToLinear`, as a hex color holds it.
     *
     * Example: 0.214 -> 0.5
     * @param inputs - The linear channel, from 0 to 1
     * @returns The encoded channel, from 0 to 1
     * @group linear light
     * @shortname linear to srgb
     * @drawable false
     * @example
     * ```typescript
     * const half = bitbybit.color.linearToSrgb({ channel: 0.214 });
     * ```
     */
    linearToSrgb(inputs: Inputs.Color.ChannelDto): number {
        const resolved = resolveDto(Inputs.Color.ChannelDto, inputs) as Resolved.Color.ChannelDto;
        return linearToSrgb(resolved.channel);
    }
}
