import { readXml } from "../xml";
import type { XmlNode, XmlReading } from "../xml-types";

const SVG_READING: XmlReading = { noun: "SVG", property: "svg", rawTextTags: new Set(["style", "script"]), isWhole: false };

export const parseXml = (input: string): XmlNode | undefined => readXml(input, SVG_READING).children[0];
