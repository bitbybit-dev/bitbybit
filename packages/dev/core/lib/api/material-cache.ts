import { CACHE_CONFIG } from "./constants";
import type { MaterialEngine } from "./material-cache-types";

const DATA_LINK_IN_KEY = "\"data:";
const DATA_LINK_BODY = /("data:[^,"]*),[^"]*/g;

/**
 * A material key as a log line shows it, each data link in it cut after its media type, since one
 * can run to megabytes.
 * Experimental: what it takes and returns may still change.
 * @param key - The material's cache key
 * @returns The key with its data links cut short
 * @beta
 */
export function materialKeyForLog(key: string): string {
    return key.replace(DATA_LINK_BODY, "$1,...");
}

/**
 * The materials a renderer shares between the surfaces of one look, by a text that tells the look.
 * It holds a limited number of them, and fewer of those whose images are data links: each new text a
 * decal draws is a new data link, and its texture stays in memory as long as its material. Past a
 * limit it frees the oldest materials, or the data-link ones asked for longest ago, that no surface
 * in the scene wears. One that is worn is never freed, so while more are worn than a limit allows,
 * it holds more. It looks once the drawing that asked for a material has put it on its surfaces.
 * Experimental: its members may still change.
 * @beta
 */
export class MaterialCache<M> {
    private readonly materials = new Map<string, M>();
    private readonly dataLinked = new Set<string>();
    private readonly engine: MaterialEngine<M>;
    private readonly most: number;
    private readonly mostDataLinked: number;
    private trimming = false;

    /**
     * @param engine - What only the renderer knows about its materials: how one is freed, and which are worn
     * @param most - How many materials are held
     * @param mostDataLinked - How many of them may be ones whose images are data links
     */
    constructor(engine: MaterialEngine<M>, most: number = CACHE_CONFIG.MAX_MATERIALS, mostDataLinked: number = CACHE_CONFIG.MAX_DATA_LINK_MATERIALS) {
        this.engine = engine;
        this.most = most;
        this.mostDataLinked = mostDataLinked;
    }

    /** How many materials the cache holds. */
    get size(): number {
        return this.materials.size;
    }

    /**
     * The material under a key, made by `create` the first time and shared after. Put it on what
     * wears it before the drawing gives way to other work.
     * @param key - The text that tells the material
     * @param create - Makes the material
     * @returns The material
     */
    getOrCreate(key: string, create: () => M): M {
        const cached = this.materials.get(key);
        const material = cached ?? create();
        if (key.includes(DATA_LINK_IN_KEY)) {
            this.dataLinked.delete(key);
            this.dataLinked.add(key);
        }
        if (cached === undefined) {
            this.materials.set(key, material);
            this.trimOnceWorn();
        }
        return material;
    }

    /**
     * Forgets a material that was freed elsewhere.
     * @param key - The text that tells the material
     */
    forget(key: string): void {
        this.materials.delete(key);
        this.dataLinked.delete(key);
    }

    /** Frees every material, worn or not, for a scene that is going away. */
    clear(): void {
        [...this.materials.keys()].forEach(key => this.free(key));
    }

    private isFull(): boolean {
        return this.materials.size > this.most || this.dataLinked.size > this.mostDataLinked;
    }

    private trimOnceWorn(): void {
        if (this.trimming || !this.isFull()) {
            return;
        }
        this.trimming = true;
        queueMicrotask(() => {
            this.trimming = false;
            if (this.isFull()) {
                this.trim();
            }
        });
    }

    private trim(): void {
        const worn = this.engine.worn();
        this.freeOldest(this.dataLinked, this.mostDataLinked, worn);
        this.freeOldest(this.materials, this.most, worn).forEach(key => console.warn(`Material cache full, evicted: ${materialKeyForLog(key)}`));
    }

    private freeOldest(held: ReadonlyMap<string, M> | ReadonlySet<string>, most: number, worn: ReadonlySet<unknown>): string[] {
        const freed: string[] = [];
        for (const key of held.keys()) {
            if (held.size <= most) {
                break;
            }
            if (!worn.has(this.materials.get(key))) {
                this.free(key);
                freed.push(key);
            }
        }
        return freed;
    }

    private free(key: string): void {
        const material = this.materials.get(key)!;
        this.forget(key);
        try {
            this.engine.free(material);
        } catch (error) {
            console.warn(`Error disposing material ${materialKeyForLog(key)}:`, error);
        }
    }
}
