import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { readXml } from "./xml";
import type { NamedXmlNode, XmlNode, XmlReading } from "./xml-types";

type XmlElement = Inputs.Text.XmlElement;

const isNamed = (node: XmlNode): node is NamedXmlNode => "rawName" in node;

const elementOf = (node: NamedXmlNode): XmlElement =>
    ({ name: node.rawName, attributes: node.attrs, children: node.children.filter(isNamed).map(elementOf), text: (node.text ?? "").trim() });

export const xmlElementOf = (text: string, property: string, noun = "XML"): XmlElement => {
    const reading: XmlReading = { noun, property, rawTextTags: new Set(), isWhole: true };
    const outermost = readXml(text, reading).children.filter(isNamed);
    const [only] = outermost;
    if (only === undefined || outermost.length > 1) {
        throw new InputError(`The ${noun} has ${only === undefined ? "no element: a file starts with one, as in `<robot>`" : `${outermost.length} outermost elements, \`${only.rawName}\` and more; a file has one`}.`, property);
    }
    return elementOf(only);
};
