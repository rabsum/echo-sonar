# Echo Sonar

A bioluminescent deep-sea echolocation stealth puzzle: pilot a bathyscaphe through dark procedural canyons using limited sonar pings to reveal walls, pearls, airlocks, and patrolling Leviathans.

## How to play

- Move with **WASD / Arrow keys**, the on-screen **D-pad**, or **swipe gestures** on the sonar screen.
- Press **Space** or tap **PING** (or tap the canvas) to send an expanding acoustic pulse that maps canyon walls, pearls, the exit airlock, and Leviathans before fading back to memory outlines.
- Collect glowing **Pearls** (`+1` ping each) and reach the **Airlock** to descend deeper.
- Avoid patrolling **Leviathans** — each collision costs 1 hull integrity (3 max).

## Live demo

https://rabsum.github.io/echo-sonar/

## Technical notes

- 100% client-side HTML/CSS/Canvas/WebAudio with BFS-guaranteed solvable procedural mazes and zero external assets.
- Honors `prefers-reduced-motion` and passes Blood Browser responsive checks across 320px–1280px.

## License

MIT
