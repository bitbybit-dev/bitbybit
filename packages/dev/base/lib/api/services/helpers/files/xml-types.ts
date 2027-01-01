import type { WorkBudget } from "./work-budget";

export type XmlAttributes = Record<string, string>;

export interface XmlNode {
    tag: string;
    prefix: string;
    namespace?: string;
    attrs: XmlAttributes;
    attrNamespaces?: XmlAttributes;
    children: XmlNode[];
    text?: string;
}

export interface NamedXmlNode extends XmlNode {
    readonly rawName: string;
}

export type XmlNamespaceScopes = Map<string, string[]>;

export interface OpenXmlElement {
    readonly node: XmlNode;
    readonly rawName: string;
    readonly declared: readonly string[];
}

export interface XmlStartTag {
    readonly rawName: string;
    readonly attrs: XmlAttributes;
    readonly selfClosing: boolean;
    readonly end: number;
}

export interface XmlEntities {
    readonly values: Map<string, string>;
    readonly budget: WorkBudget;
    readonly reading: XmlReading;
}

export interface XmlReading {
    readonly noun: string;
    readonly property: string;
    readonly rawTextTags: ReadonlySet<string>;
    readonly isWhole: boolean;
}
