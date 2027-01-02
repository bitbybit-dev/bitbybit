# Safety notice

**WARNING: robots and other machines can seriously injure or kill.** This package calculates and shows how they might move. It is not a safety tool, and nothing it returns is a tested program for a real machine.

Read this before you use anything made with `@bitbybit-dev/simulation` on a real robot or machine.

## Why a real machine may do something else

- **The model is ideal.** Links do not bend, joints have no play, and motors follow exactly. Real machines bend, wear, overshoot and brake late.
- **A controller plans its own motion.** Between the same two points a real robot may take another way, at another speed, or with its elbow or wrist turned the other way.
- **The numbers may not be those of your machine.** Sizes, limits, weights and torques come from published data or from estimates. They can be out of date or wrong, and each machine is calibrated on its own.
- **Collision checks look at single moments** and only at the shapes you gave. They do not know about people, cables, hoses, clamps, or anything else missing from the scene.
- **Physics is an estimate,** friction and contact above all.
- **The software may contain mistakes.** It is in beta, and its results can be wrong without a message that says so.

## Before a real machine moves

1. **Assess the risks** of the machine, its tool, its work and its surroundings, as the law and the standards that apply to you ask for. Examples are ISO 12100 for machinery and ISO 10218 for industrial robots.
2. **Have a qualified person check every motion** in the machine's own controller and on the machine itself: first without a load or a running tool, at reduced speed, with nobody within reach and an emergency stop at hand.
3. **Keep the machine's own protection in place:** its limits, guards, safety functions and emergency stop. Nothing in this package replaces them. Never use it as one of them.
4. **Follow the manual of the machine's maker.** Where it says something else than this package, the manual is right.
5. **Do not let these results alone decide** anything whose failure could hurt someone or cause serious damage.
6. **Check again after every change** of the program, the tool, the load, the cell, or the version of this package.

## If you build an app with it

The people who use your app will not see this page. If your app shows or exports motions, joint values or reach that they might use on a machine, tell them the same.

## Your responsibility

You decide whether and how to use the results, and you are responsible for the machines you run with them. The software is free and comes as is, without warranty of any kind, as the [MIT License](./LICENSE) says. This notice is safety information. It adds no condition to that licence and takes none away.
