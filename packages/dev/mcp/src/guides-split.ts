const SECTION_LEVEL = 2;
const SUBSECTION_LEVEL = 3;

export interface GuideSection {
    id: string;
    title: string;
    level: typeof SECTION_LEVEL | typeof SUBSECTION_LEVEL;
    body: string;
    page?: string;
}

export interface GuidePage {
    url: string;
    markdown: string;
}

interface OpenSection {
    section: GuideSection;
    lines: string[];
}

const FRONTMATTER = /^---\n[\s\S]*?\n---\n/;
const HEADING = /^(##|###) (.+)$/;

export function slugify(title: string): string {
    return title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export function splitGuides(markdown: string): GuideSection[] {
    const lines = markdown.replace(FRONTMATTER, "").split("\n");
    const sections: GuideSection[] = [];
    const open: OpenSection[] = [];
    const close = (minLevel: number): void => {
        while (open.length > 0) {
            const last = open[open.length - 1];
            if (!last || last.section.level < minLevel) {
                break;
            }
            last.section.body = last.lines.join("\n").trim();
            open.pop();
        }
    };
    for (const line of lines) {
        const heading = HEADING.exec(line);
        if (heading) {
            const level = heading[1] === "##" ? SECTION_LEVEL : SUBSECTION_LEVEL;
            const title = (heading[2] ?? "").trim();
            close(level);
            for (const entry of open) {
                entry.lines.push(line);
            }
            const section: GuideSection = { id: slugify(title), title, level, body: "" };
            sections.push(section);
            open.push({ section, lines: [] });
            continue;
        }
        for (const entry of open) {
            entry.lines.push(line);
        }
    }
    close(SECTION_LEVEL);
    return sections;
}

export function splitGuidePages(pages: readonly GuidePage[]): GuideSection[] {
    const sections = pages.flatMap((page) => splitGuides(page.markdown).map((section) => ({ ...section, page: page.url })));
    const seen = new Set<string>();
    for (const section of sections) {
        if (seen.has(section.id)) {
            throw new Error(`Two guide sections share the id "${section.id}"; retitle one of them so every section has its own id`);
        }
        seen.add(section.id);
    }
    return sections;
}
