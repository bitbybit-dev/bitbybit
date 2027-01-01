import ts from "typescript";

const LENGTH_TYPE = /^number( \| undefined)?$/;

export const tagsOf = (member) => {
    const docs = ts.getJSDocCommentsAndTags(member).filter(ts.isJSDoc);
    return new Map((docs[docs.length - 1]?.tags ?? []).map((tag) => [tag.tagName.text, (ts.getTextOfJSDocComment(tag.comment) ?? "").trim()]));
};

const propertiesOf = (node, sf) => new Map(node.members.filter((member) => ts.isPropertyDeclaration(member)).map((member) => [member.name.getText(sf), { type: member.type?.getText(sf) ?? "", tags: tagsOf(member) }]));

function classesOf(text) {
    const sf = ts.createSourceFile("inputs.ts", text, ts.ScriptTarget.Latest, true);
    return new Map(sf.statements.filter((node) => ts.isClassDeclaration(node) && node.name).map((node) => {
        const heritage = (node.heritageClauses ?? []).find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword);
        return [node.name.text, { parent: heritage?.types[0]?.expression.getText(sf), properties: propertiesOf(node, sf) }];
    }));
}

function propertyOf(classes, name, property) {
    for (let at = classes.get(name); at !== undefined; at = classes.get(at.parent)) {
        if (at.properties.has(property)) {
            return at.properties.get(property);
        }
    }
    return undefined;
}

function declarationOf(classes, name, unit, lengths) {
    const usual = lengths.filter(([, { tags }]) => tags.has("usual"));
    const said = usual.map(([property, { tags }]) => {
        if (tags.get("usual") === "" || !Number.isFinite(Number(tags.get("usual")))) {
            throw new Error(`${name}.${property}: @usual ${tags.get("usual")} is not a number`);
        }
        return `${property}: ${Number(tags.get("usual"))}`;
    });
    const usualUnit = propertyOf(classes, name, unit)?.tags.get("usual");
    if (said.length > 0 && !usualUnit) {
        throw new Error(`${name}: its lengths have an @usual size, but ${unit} has no @usual unit they are in`);
    }
    const told = said.length === 0 ? "" : `, usual: { ${said.join(", ")} }, usualUnit: Base.unitOfLengthEnum.${usualUnit}`;
    return `declareLengths(${name}, { unit: ${JSON.stringify(unit)}, lengths: [${lengths.map(([property]) => JSON.stringify(property)).join(", ")}]${told} });`;
}

export function lengthDeclarations(text) {
    const classes = classesOf(text);
    return [...classes].flatMap(([name, { properties }]) => {
        const byUnit = new Map();
        for (const [property, declared] of properties) {
            const unit = declared.tags.get("lengthIn");
            if (unit && LENGTH_TYPE.test(declared.type)) {
                byUnit.set(unit, [...(byUnit.get(unit) ?? []), [property, declared]]);
            }
        }
        return [...byUnit].map(([unit, lengths]) => declarationOf(classes, name, unit, lengths));
    });
}
