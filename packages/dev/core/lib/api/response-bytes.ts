const joined = (pieces: readonly Uint8Array[], length: number): Uint8Array => {
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const piece of pieces) {
        bytes.set(piece, at);
        at += piece.length;
    }
    return bytes;
};

export const bytesWithin = async (response: Response, most: number, tooLarge: () => Error, onPiece?: () => void): Promise<Uint8Array> => {
    if (Number(response.headers.get("content-length")) > most) {
        throw tooLarge();
    }
    if (response.body === null) {
        return new Uint8Array(await response.arrayBuffer());
    }
    const reader = response.body.getReader();
    const pieces: Uint8Array[] = [];
    let length = 0;
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
        onPiece?.();
        length += read.value.length;
        if (length > most) {
            await reader.cancel();
            throw tooLarge();
        }
        pieces.push(read.value);
    }
    return joined(pieces, length);
};
