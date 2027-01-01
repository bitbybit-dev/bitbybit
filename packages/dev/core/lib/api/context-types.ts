/** What a script does on a key: the key and the function to call. */
export interface KeyAction {
    key: string;
    fn: () => void;
}
