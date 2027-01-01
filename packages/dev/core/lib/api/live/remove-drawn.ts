import { isRecord } from "@bitbybit-dev/base";
import type * as Inputs from "../inputs";
import type { LiveDrawer } from "./live-drawings-types";

const isTag = (drawn: unknown): drawn is Inputs.Tag.TagDto => isRecord(drawn) && typeof drawn["text"] === "string";

const labelsIn = (drawn: unknown): Inputs.Tag.TagDto[] => (Array.isArray(drawn) ? drawn : [drawn]).filter(isTag);

export const isLabel = (drawn: unknown): boolean => labelsIn(drawn).length > 0;

export const removeDrawn = <TRoot extends object>({ scene, tag }: LiveDrawer<TRoot>, drawn: unknown): void => {
    if (drawn === undefined) {
        return;
    }
    const tags = labelsIn(drawn);
    if (tags.length > 0) {
        tag.drawTags({ tags: [], updatable: true, tagsVariable: tags });
    } else {
        scene.remove(drawn);
    }
};
