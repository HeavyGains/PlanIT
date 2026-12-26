# PlanIT

A stylized low-poly 3D colony builder that runs in the browser. Not live yet.

## Pillars

Not chosen yet. Before the next big feature, propose three to five to Jason and record his picks here. After that, an idea that serves none of them is left out.

## Rules

- Jason is the CEO: he sets direction, plays builds, and says yes or what to change. Claude does all setup and commands.
- One open pull request (PR) per builder, and one thing per PR. Merge and test it before starting the next.
- The Producer (the project's coordinator) names which files each builder owns. Never touch another builder's files.
- Finish one level or mode to final quality before making more content.
- New ideas go on the project's list, not into the open PR.
- There is no live address or preview link yet. When there is one, it moves only when Jason says "ship it".
- In the PR, say what changed, how to try it, what was checked and what was not.
- Before a big update ships, remind Jason to watch one or two new players try it without help.

## Commands

- `npm run dev`: dev server on http://localhost:5190
- `npm run build`: production build. Run it before every PR; there are no automated tests yet.
- Add `?test` to the address to use a separate save, so testing never touches the real colony.

## Where things live

- `src/main.js`: start-up, camera, buttons and animation loop
- `src/game/`: the colony's rules: buildings, jobs, missions, health, islands and saves
- `src/game/refinery.js`: the Fuel Refinery and its parts
- `src/world/`: everything you see: island, water, dome, robots, sky and light
- `src/world/materials.js`: shared materials and painted textures

## Decisions

Add Jason's lasting design decisions and playtest feedback here, with the date.

- Nothing in the colony is ever lost: health checks slow growth, they don't destroy things.
- The Fuel Refinery is built in five parts: Ice Melter, Electrolyzer, Gas Chiller, Fuel Tanks, Fuel Line.

## Lessons

- Part 2 of the refinery stayed open 11 days while extras were added. Put extras in the next PR.
- World files share one random number sequence, so changing their order in `src/main.js` changes the island.
