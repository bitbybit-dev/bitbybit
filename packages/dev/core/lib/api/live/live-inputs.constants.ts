/**
 * The inputs whose live values a method follows by itself, by the method's path. A script that runs step by step hands
 * them on as they are, and works every other method out again whenever something it was given changes.
 * @beta Methods may be added.
 */
export const LIVE_INPUTS: Readonly<Record<string, readonly string[]>> = {
    "bitbybit.draw.drawAny": ["entity", "options"],
    "bitbybit.draw.drawAnyAsync": ["entity", "options"],
    "bitbybit.draw.moveWithLink": ["pose"],
    "bitbybit.simulation.cells.live": ["clock"],
    "bitbybit.simulation.collisions.live": ["poses"],
    "bitbybit.simulation.motion.live": ["clock"],
    "bitbybit.simulation.physics.live": ["clock"],
    "bitbybit.time.clock": ["seconds", "loops", "speed", "playing"],
};
