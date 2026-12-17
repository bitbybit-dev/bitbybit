export const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many);

export const counted = (count: number, word: string): string => `${count} ${plural(count, word, `${word}s`)}`;
