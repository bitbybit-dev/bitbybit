import { describe, expect, it } from "vitest";
import { BaseBitByBit } from "./base-bitbybit";

const { textService: text } = new BaseBitByBit();

describe("reading an XML text", () => {
    it("should give its elements with their names, attributes and text as they are written", () => {
        // Act
        const read = text.readXml({ text: "<?xml version=\"1.0\"?>\n<!-- a robot --><Robot name='arm &amp; hand' xmlns:u=\"urn:u\">\n <u:Link Size=\"2 3\"/> five <b>and</b> &#54; <![CDATA[<7>]]> </Robot>\n" });

        // Assert
        expect(read).toEqual({
            name: "Robot", attributes: { name: "arm & hand", "xmlns:u": "urn:u" }, text: "five  6 <7>",
            children: [{ name: "u:Link", attributes: { Size: "2 3" }, children: [], text: "" }, { name: "b", attributes: {}, children: [], text: "and" }],
        });
    });

    it("should read the inside of any element, a script or style too", () => {
        // Act
        const { children } = text.readXml({ text: "<svg><style><rule/></style></svg>" });

        // Assert
        expect(children).toEqual([{ name: "style", attributes: {}, text: "", children: [{ name: "rule", attributes: {}, children: [], text: "" }] }]);
    });

    it("should find only the attributes that are written, by the names of things every object has too", () => {
        // Act
        const { attributes } = text.readXml({ text: "<robot name=\"arm\" __proto__=\"kept\"/>" });

        // Assert
        expect(["name", "__proto__", "constructor", "toString"].map(name => attributes[name])).toEqual(["arm", "kept", undefined, undefined]);
    });

    it.each([
        ["is no XML", "just words", "The XML has no element: a file starts with one, as in `<robot>`."],
        ["is blank", " \n", "The XML has no element: a file starts with one, as in `<robot>`."],
        ["ends in a tag", "<robot><link name=\"a", "The XML ends in the middle of a tag."],
        ["ends too early", "<robot><link>", "The XML ends before <link> is closed."],
        ["closes in the wrong order", "<robot><link></robot></link>", "The XML closes <robot> where another element is open, or none."],
        ["closes what is not open", "<robot/></link>", "The XML closes <link> where another element is open, or none."],
        ["has two outermost elements", "<robot/><robot/>", "The XML has 2 outermost elements, `robot` and more; a file has one."],
        ["nests without end", "<a>".repeat(300), "The XML nests its elements more than 256 deep, deeper than is read."],
    ])("should be refused when it %s", (_, written, message) => {
        // Act
        const act = (): unknown => text.readXml({ text: written });

        // Assert
        expect(act).toThrow(expect.objectContaining({ message, property: "text" }));
    });

    it("should be refused when it is no text at all", () => {
        // Arrange
        const number: unknown = 5;

        // Act
        const act = (): unknown => text.readXml({ text: number as string });

        // Assert
        expect(act).toThrow("`text` must be the XML as text.");
    });
});
