declare module "@mujoco/mujoco" {
    const load: () => Promise<unknown>;
    export default load;
}
