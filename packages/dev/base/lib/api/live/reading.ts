import type { LiveReader, ReadingNow } from "./live-types";

const now: ReadingNow = { reader: undefined };

export const currentReader = (): LiveReader | undefined => now.reader;

export const readBy = <T>(reader: LiveReader | undefined, recipe: () => T): T => {
    const before = now.reader;
    now.reader = reader;
    try {
        return recipe();
    } finally {
        now.reader = before;
    }
};
