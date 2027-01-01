const UNIT_TYPE = /\bunitOfLengthEnum\b/;
const SINGLE_NUMBER = /^number( \| undefined)?$/;
const HOLDS_LENGTHS = /^(number|Base\.Point[23]|Base\.Frame)(\[\])*( \| undefined)?$/;
const HOLDS_PLACES = /^Base\.(Point[23]|Frame)(\[\])*( \| undefined)?$/;
const HOLDS_PARTS = /^(?!\w+\.\w*Enum\b|\w*Enum\b)([A-Z]\w*\.)?[A-Z]\w*(\[\])*( \| undefined)?$/;
const SAID_IN_WORDS = /Left out, -?\d[\d.]*(?![\d.]| for\b)/;
const BOUNDS = new Set(["minimum", "maximum"]);

const tagsNamed = (item, name) => item.doc?.tags.filter((tag) => tag.name === name) ?? [];

export const isUnit = (item) => UNIT_TYPE.test(item.type);

export function tagIssues(item, properties) {
    const tags = tagsNamed(item, "lengthIn");
    if (tags.length === 0) {
        return [];
    }
    if (tags.length > 1) {
        return ["says @lengthIn more than once"];
    }
    const [{ text: unit }] = tags;
    const issues = [];
    if (!HOLDS_LENGTHS.test(item.type) && !HOLDS_PARTS.test(item.type)) {
        issues.push(`@lengthIn on a property of type ${item.type}, which holds no length`);
    }
    if (unit === "") {
        return issues;
    }
    if (!properties.some((other) => other.name === unit && isUnit(other))) {
        issues.push(`@lengthIn ${unit} names no property of the class that holds a unit of length`);
    }
    if (SINGLE_NUMBER.test(item.type) && !item.doc.description.includes(`\`${unit}\``)) {
        issues.push(`is a length in \`${unit}\`, and its text does not say so`);
    }
    for (const { name, text } of item.doc.tags.filter((tag) => BOUNDS.has(tag.name) && Number.isFinite(Number(tag.text)) && Number(tag.text) !== 0)) {
        issues.push(`is a length in \`${unit}\` with @${name} ${text}, which is another size in every unit`);
    }
    return issues;
}

export function usualIssues(item, properties) {
    const [usual] = tagsNamed(item, "usual");
    if (usual === undefined) {
        return !item.initializer && SINGLE_NUMBER.test(item.type) && SAID_IN_WORDS.test(item.doc?.description ?? "") ? ["tells its default in words alone: make it the initializer, or say it with @usual when another property decides its unit"] : [];
    }
    if (item.initializer) {
        return ["has both a default and an @usual value; the default alone says it"];
    }
    if (isUnit(item)) {
        return [];
    }
    const unit = properties.find((other) => other.name === tagsNamed(item, "lengthIn")[0]?.text);
    return unit !== undefined && tagsNamed(unit, "usual").length > 0 ? [] : ["has an @usual value, but no @lengthIn naming a unit that has one too"];
}

const isLengthTagged = (item) => tagsNamed(item, "lengthIn").length > 0;

export function isUntold(item, properties) {
    if (isUnit(item) || isLengthTagged(item)) {
        return false;
    }
    return properties.some(isUnit) ? HOLDS_LENGTHS.test(item.type) : HOLDS_PLACES.test(item.type) && properties.some(isLengthTagged);
}
