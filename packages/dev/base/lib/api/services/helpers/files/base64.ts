import { BASE64_ALPHABET, BASE64_GROUP_BYTES, BASE64_GROUP_CHARACTERS, BASE64_PAD, SEXTET_BITS, SEXTET_MASK } from "./base64.constants";
import { BYTE_BITS } from "./zip.constants";

const ALPHABET_CODES = new TextEncoder().encode(BASE64_ALPHABET);
const PAD_CODE = BASE64_PAD.charCodeAt(0);

export function base64Of(bytes: Uint8Array): string {
    const groups = Math.ceil(bytes.length / BASE64_GROUP_BYTES);
    const text = new Uint8Array(groups * BASE64_GROUP_CHARACTERS);
    for (let group = 0; group < groups; group++) {
        const at = group * BASE64_GROUP_BYTES;
        const present = Math.min(BASE64_GROUP_BYTES, bytes.length - at);
        const value = (bytes[at]! << (BYTE_BITS * 2)) | ((bytes[at + 1] ?? 0) << BYTE_BITS) | (bytes[at + 2] ?? 0);
        const out = group * BASE64_GROUP_CHARACTERS;
        for (let character = 0; character < BASE64_GROUP_CHARACTERS; character++) {
            const shift = SEXTET_BITS * (BASE64_GROUP_CHARACTERS - 1 - character);
            text[out + character] = character <= present ? ALPHABET_CODES[(value >>> shift) & SEXTET_MASK]! : PAD_CODE;
        }
    }
    return new TextDecoder().decode(text);
}
