export const refusal = (act: () => unknown): unknown => {
    try {
        act();
        return undefined;
    } catch (thrown) {
        return thrown;
    }
};
