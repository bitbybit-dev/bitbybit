export function kept<K, V>(map: Map<K, V>, key: K, value: V, most: number): V {
    map.set(key, value);
    if (map.size > most) {
        map.delete(map.keys().next().value!);
    }
    return value;
}
