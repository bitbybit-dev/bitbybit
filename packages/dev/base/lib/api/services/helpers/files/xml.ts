import { InputError } from "../../../kernel-calls";
import type { NamedXmlNode, OpenXmlElement, XmlAttributes, XmlEntities, XmlNamespaceScopes, XmlNode, XmlReading, XmlStartTag } from "./xml-types";
import { WorkBudget } from "./work-budget";
import {
    DECIMAL_RADIX, ENTITY_EXPANSION_CEILING, ENTITY_EXPANSION_FLOOR, ENTITY_EXPANSION_PER_INPUT_CHARACTER, HEX_RADIX, LAST_CODE_POINT,
    MAX_XML_NESTING, REPLACEMENT_CHARACTER,
} from "./xml.constants";

const BUILT_IN_ENTITIES: readonly (readonly [string, string])[] = [["lt", "<"], ["gt", ">"], ["amp", "&"], ["quot", "\""], ["apos", "'"]];
const ENTITY_REFERENCE = /&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z_][\w.-]*);/g;
const ENTITY_DECLARATION = /<!ENTITY\s+([A-Za-z_][\w.-]*)\s+(?:"([^"]*)"|'([^']*)')\s*>/g;

const SPACE = /\s/;
const COMMENT_OPEN = "<!--";
const COMMENT_CLOSE = "-->";
const CDATA_OPEN = "<![CDATA[";
const CDATA_CLOSE = "]]>";
const INSTRUCTION_OPEN = "<?";
const INSTRUCTION_CLOSE = "?>";
const DECLARATION_OPEN = "<!";
const END_TAG_OPEN = "</";
const XMLNS_PREFIX = "xmlns:";
const NOTHING_DECLARED: readonly string[] = [];

const isSpace = (ch: string | undefined): boolean => ch !== undefined && SPACE.test(ch);

function entitiesFor(input: string, reading: XmlReading): XmlEntities {
    const budget = WorkBudget.forInput(input.length, ENTITY_EXPANSION_PER_INPUT_CHARACTER, ENTITY_EXPANSION_FLOOR, ENTITY_EXPANSION_CEILING);
    return { values: new Map(BUILT_IN_ENTITIES), budget, reading };
}

function character(codePoint: number): string {
    return codePoint <= LAST_CODE_POINT ? String.fromCodePoint(codePoint) : REPLACEMENT_CHARACTER;
}

function decodeEntities(text: string, entities: XmlEntities): string {
    if (text.indexOf("&") === -1) { return text; }
    return text.replace(ENTITY_REFERENCE, (whole: string, name: string) => {
        if (name.startsWith("#x")) { return character(parseInt(name.slice(2), HEX_RADIX)); }
        if (name.startsWith("#")) { return character(parseInt(name.slice(1), DECIMAL_RADIX)); }
        const value = entities.values.get(name);
        if (value === undefined) { return whole; }
        if (!entities.budget.spend(value.length)) {
            throw new InputError(`The ${entities.reading.noun}'s entities expand to more than ${entities.budget.capacity} characters, more than the importer reads from a file of its size; replace the entity references with their text and import it again.`, entities.reading.property);
        }
        return value;
    });
}

function splitName(rawName: string): [string, string] {
    const colon = rawName.indexOf(":");
    return colon >= 0 ? [rawName.slice(0, colon), rawName.slice(colon + 1).toLowerCase()] : ["", rawName.toLowerCase()];
}

function readStartTag(input: string, from: number, entities: XmlEntities): XmlStartTag | undefined {
    const n = input.length;
    let i = from + 1;
    while (i < n && !isSpace(input[i]) && input[i] !== ">" && input[i] !== "/") { i++; }
    const rawName = input.slice(from + 1, i);
    const attrs = Object.create(null) as XmlAttributes;
    while (i < n) {
        while (i < n && isSpace(input[i])) { i++; }
        if (i >= n) { return undefined; }
        if (input[i] === ">") { return { rawName, attrs, selfClosing: false, end: i + 1 }; }
        if (input[i] === "/" && input[i + 1] === ">") { return { rawName, attrs, selfClosing: true, end: i + 2 }; }
        const nameStart = i;
        while (i < n && !isSpace(input[i]) && input[i] !== "=" && input[i] !== ">" && !(input[i] === "/" && input[i + 1] === ">")) { i++; }
        const name = input.slice(nameStart, i);
        if (name.length === 0) { i++; continue; }
        while (i < n && isSpace(input[i])) { i++; }
        if (input[i] !== "=") { attrs[name] = ""; continue; }
        i++;
        while (i < n && isSpace(input[i])) { i++; }
        const quote = input[i];
        if (quote === "\"" || quote === "'") {
            const close = input.indexOf(quote, i + 1);
            if (close === -1) { return undefined; }
            attrs[name] = decodeEntities(input.slice(i + 1, close), entities);
            i = close + 1;
        } else {
            const valueStart = i;
            while (i < n && !isSpace(input[i]) && input[i] !== ">" && !(input[i] === "/" && input[i + 1] === ">")) { i++; }
            attrs[name] = decodeEntities(input.slice(valueStart, i), entities);
        }
    }
    return undefined;
}

function skipDoctype(input: string, from: number, entities: XmlEntities): number {
    const n = input.length;
    let i = from + DECLARATION_OPEN.length;
    let quote = "";
    while (i < n) {
        const ch = input[i]!;
        if (quote) {
            if (ch === quote) { quote = ""; }
        } else if (ch === "\"" || ch === "'") {
            quote = ch;
        } else if (ch === "[") {
            const close = input.indexOf("]", i + 1);
            const subset = input.slice(i + 1, close === -1 ? n : close);
            for (const declared of subset.matchAll(ENTITY_DECLARATION)) {
                const name = declared[1]!;
                if (!entities.values.has(name)) { entities.values.set(name, decodeEntities(declared[2] ?? declared[3]!, entities)); }
            }
            i = close === -1 ? n : close;
        } else if (ch === ">") {
            return i + 1;
        }
        i++;
    }
    return n;
}

function namedAt(input: string, at: number, rawName: string): boolean {
    for (let k = 0; k < rawName.length; k++) {
        const ch = input[at + k];
        if (ch === undefined || ch.toLowerCase() !== rawName[k]!.toLowerCase()) { return false; }
    }
    return true;
}

function rawTextEnd(input: string, from: number, rawName: string): [number, number] {
    const n = input.length;
    for (let at = input.indexOf(END_TAG_OPEN, from); at !== -1; at = input.indexOf(END_TAG_OPEN, at + END_TAG_OPEN.length)) {
        if (!namedAt(input, at + END_TAG_OPEN.length, rawName)) { continue; }
        let close = at + END_TAG_OPEN.length + rawName.length;
        while (close < n && isSpace(input[close])) { close++; }
        if (input[close] === ">") { return [at, close + 1]; }
    }
    return [n, n];
}

function rawTextOf(raw: string, entities: XmlEntities): string {
    const parts: string[] = [];
    let at = 0;
    while (at < raw.length) {
        const open = raw.indexOf(CDATA_OPEN, at);
        const close = open === -1 ? -1 : raw.indexOf(CDATA_CLOSE, open + CDATA_OPEN.length);
        if (close === -1) {
            parts.push(decodeEntities(raw.slice(at), entities));
            break;
        }
        parts.push(decodeEntities(raw.slice(at, open), entities), raw.slice(open + CDATA_OPEN.length, close));
        at = close + CDATA_CLOSE.length;
    }
    return parts.join("");
}

function readRawText(input: string, from: number, rawName: string, entities: XmlEntities): [string, number] {
    const [end, after] = rawTextEnd(input, from, rawName);
    return [rawTextOf(input.slice(from, end), entities), after];
}

function declarationsOf(attrs: XmlAttributes): Map<string, string> | undefined {
    let own: Map<string, string> | undefined;
    for (const name of Object.keys(attrs)) {
        if (name === "xmlns" || name.startsWith(XMLNS_PREFIX)) {
            own = own ?? new Map();
            own.set(name === "xmlns" ? "" : name.slice(XMLNS_PREFIX.length), attrs[name]!);
        }
    }
    return own;
}

function namespaceIn(scopes: XmlNamespaceScopes, prefix: string): string | undefined {
    const bound = scopes.get(prefix);
    return bound === undefined ? undefined : bound[bound.length - 1];
}

function attributeNamespacesOf(attrs: XmlAttributes, own: ReadonlyMap<string, string> | undefined, scopes: XmlNamespaceScopes): XmlAttributes | undefined {
    let resolved: XmlAttributes | undefined;
    for (const name of Object.keys(attrs)) {
        const colon = name.indexOf(":");
        if (colon <= 0 || name.startsWith(XMLNS_PREFIX)) { continue; }
        const prefix = name.slice(0, colon);
        const namespace = own?.get(prefix) ?? namespaceIn(scopes, prefix);
        if (namespace === undefined) { continue; }
        resolved = resolved ?? Object.create(null) as XmlAttributes;
        resolved[name] = namespace;
    }
    return resolved;
}

function enterScope(scopes: XmlNamespaceScopes, own: ReadonlyMap<string, string>): string[] {
    const declared: string[] = [];
    own.forEach((uri, prefix) => {
        const bound = scopes.get(prefix);
        if (bound) { bound.push(uri); } else { scopes.set(prefix, [uri]); }
        declared.push(prefix);
    });
    return declared;
}

function leaveScope(scopes: XmlNamespaceScopes, declared: readonly string[]): void {
    declared.forEach((prefix) => scopes.get(prefix)!.pop());
}

function skipPast(input: string, marker: string, from: number): number {
    const at = input.indexOf(marker, from);
    return at === -1 ? input.length : at + marker.length;
}

function closeElement(stack: OpenXmlElement[], rawName: string, scopes: XmlNamespaceScopes): boolean {
    for (let at = stack.length - 1; at > 0; at--) {
        if (stack[at]!.rawName === rawName) {
            const isInnermost = at === stack.length - 1;
            for (let closing = stack.length - 1; closing >= at; closing--) { leaveScope(scopes, stack[closing]!.declared); }
            stack.length = at;
            return isInnermost;
        }
    }
    return false;
}

function nodeOf({ rawName, attrs }: XmlStartTag, own: ReadonlyMap<string, string> | undefined, scopes: XmlNamespaceScopes): NamedXmlNode {
    const [prefix, tag] = splitName(rawName);
    const node: NamedXmlNode = { tag, prefix, rawName, attrs, children: [] };
    const namespace = own?.get(prefix) ?? namespaceIn(scopes, prefix);
    if (namespace !== undefined) { node.namespace = namespace; }
    const attrNamespaces = attributeNamespacesOf(attrs, own, scopes);
    if (attrNamespaces) { node.attrNamespaces = attrNamespaces; }
    return node;
}

export function readXml(input: string, reading: XmlReading): XmlNode {
    const { noun, property, rawTextTags, isWhole } = reading;
    const n = input.length;
    const entities = entitiesFor(input, reading);
    const root: XmlNode = { tag: "#root", prefix: "", attrs: Object.create(null) as XmlAttributes, children: [] };
    const scopes: XmlNamespaceScopes = new Map();
    const stack: OpenXmlElement[] = [{ node: root, rawName: "", declared: NOTHING_DECLARED }];
    const refuse = (what: string): never => { throw new InputError(`The ${noun} ${what}.`, property); };
    const keep = (text: string): void => {
        const { node } = stack[stack.length - 1]!;
        node.text = (node.text ?? "") + text;
    };
    let i = 0;

    while (i < n) {
        const lt = input.indexOf("<", i);
        if (isWhole) { keep(decodeEntities(input.slice(i, lt === -1 ? n : lt), entities)); }
        if (lt === -1) { break; }
        i = lt;
        if (input.startsWith(COMMENT_OPEN, i)) {
            i = skipPast(input, COMMENT_CLOSE, i + COMMENT_OPEN.length);
        } else if (input.startsWith(CDATA_OPEN, i)) {
            const end = skipPast(input, CDATA_CLOSE, i + CDATA_OPEN.length);
            if (isWhole) { keep(input.slice(i + CDATA_OPEN.length, end - CDATA_CLOSE.length)); }
            i = end;
        } else if (input.startsWith(INSTRUCTION_OPEN, i)) {
            i = skipPast(input, INSTRUCTION_CLOSE, i + INSTRUCTION_OPEN.length);
        } else if (input.startsWith(DECLARATION_OPEN, i)) {
            i = skipDoctype(input, i, entities);
        } else if (input.startsWith(END_TAG_OPEN, i)) {
            const end = input.indexOf(">", i);
            if (end === -1) { break; }
            const rawName = input.slice(i + END_TAG_OPEN.length, end).trim();
            const isInOrder = closeElement(stack, rawName, scopes);
            if (isWhole && !isInOrder) { refuse(`closes <${rawName}> where another element is open, or none`); }
            i = end + 1;
        } else {
            const start = readStartTag(input, i, entities);
            if (!start) {
                if (isWhole) { refuse("ends in the middle of a tag"); }
                break;
            }
            i = start.end;
            const own = declarationsOf(start.attrs);
            const node = nodeOf(start, own, scopes);
            stack[stack.length - 1]!.node.children.push(node);
            if (start.selfClosing) { continue; }
            if (rawTextTags.has(node.tag)) {
                const [text, after] = readRawText(input, i, start.rawName, entities);
                node.text = text;
                i = after;
                continue;
            }
            if (stack.length > MAX_XML_NESTING) {
                refuse(`nests its elements more than ${MAX_XML_NESTING} deep, deeper than is read${isWhole ? "" : "; flatten its groups and import it again"}`);
            }
            stack.push({ node, rawName: start.rawName, declared: own ? enterScope(scopes, own) : NOTHING_DECLARED });
        }
    }
    if (isWhole && stack.length > 1) { refuse(`ends before <${stack[stack.length - 1]!.rawName}> is closed`); }
    return root;
}
