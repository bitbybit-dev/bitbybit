import type { UnitOfLength } from "../services/helpers/helper-types";

/**
 * A DTO class, which may be one the others extend and nobody constructs.
 */
export type DtoClass = abstract new () => object;

/**
 * A length a DTO leaves out of its initializers because something else decides its unit: the number
 * used when a caller leaves it out, and the unit that number is in.
 */
export type UsualLength = {
    readonly value: number;
    readonly unit: UnitOfLength;
};

/**
 * One length of a DTO: the property that says which unit it is in, and what it usually is when the
 * DTO cannot say so with an initializer.
 */
export type DtoLength = {
    readonly unit: string;
    readonly usual?: UsualLength;
};

/**
 * The lengths of a DTO by property name.
 */
export type DtoLengths = Readonly<Record<string, DtoLength>>;

/**
 * What a class of inputs says about its own lengths: the property that names their unit, which
 * properties they are, and the usual sizes of those without a default with the unit they are told in.
 */
export type LengthsDeclaration = {
    readonly unit: string;
    readonly lengths: readonly string[];
    readonly usual?: Readonly<Record<string, number>>;
    readonly usualUnit?: UnitOfLength;
};

/**
 * A call's inputs as they are being resolved: what a new DTO holds, what the caller's inputs laid
 * over it give, and whether the caller left a property out.
 */
export type ResolvedCall = {
    readonly defaults: Readonly<Record<string, unknown>>;
    readonly resolved: Readonly<Record<string, unknown>>;
    readonly isLeftOut: (name: string) => boolean;
};
