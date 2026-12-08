# Dead Frequency

## Project Overview
- **Name**: Dead Frequency
- **Genre**: 3D zombie survival horror, Resident Evil-style fixed-lighting atmosphere and over-the-shoulder camera
- **Setting**: Ashford Hollow, a small rural town, 2003. A secret government lab (Halvorsen, Project NOCTURNE) caused an outbreak.
- **Goal**: Find shelter, gather survivors, uncover the truth, and escape Ashford Hollow by reaching the Route 9 evacuation bus.
- **Engine**: Three.js (loaded from CDN) rendering on a Hono app served by Cloudflare Pages

## Controls
| Key | Action |
|---|---|
| W A S D | Move |
| Mouse | Look around (click the game to lock the pointer) |
| Space | Jump |
| Shift | Sprint (uses stamina) |
| Left click | Shoot (raises weapon to aim). With the knife, stab a zombie in front of you |
| Right click (hold) | Aim down sights |
| 1 / 2 / 3 | Switch weapon (pistol / shotgun / knife, once found) |
| E | Interact, pick up, advance dialogue. At a door: open it, enter, or leave |
| Q | Use medkit (+50 health). Also cures the blast-site infection |
| F | Eat canned food (+35 hunger) |
| R | Reload |
| M | Open the full world map |
| Tab | Open the backpack (inventory) |
| Esc | Pause |

## Features (Completed)
- Opening cutscene: handcuffed Damon Cross in a night-time police cruiser, Officer Hale, the zombie in the road, and the crash
- Town layout with a city-style grid: storefronts, traffic signals, crosswalks, a bus stop, dumpsters, parked cars, and street lamps
- **Doors and enterable buildings**: houses, shops (Hardware and others), the Sheriff's Office, the Gas Station, and the Water Plant each have a hinged front door. Doors start closed and are solid.
  - Press **E** at a closed door to open it. Press **E** again at the open doorway to enter.
  - Walking through an already-open door also puts Damon indoors.
  - Press **E** near the door from inside to leave. Entering and leaving fade to black.
  - Interiors have walls, a ceiling lamp, and a warm indoor light. Houses and offices have partitions, and each interior has furniture from its layout.
  - Loot and zombies can be inside. Loot is only visible and collectable from the matching side of the wall.
  - Church and lab are not enterable yet.
- **Minimap** in the top-right corner. It rotates with Damon's facing and shows the current objective. Press **M** for the full world map.
- Third-person shooting with headshots, spread when moving, and a flashlight
- **Church sequence** (replaces the old Marisol encounter):
  1. Damon forces the St. Brigid's door open (`[E] Force the church door open`).
  2. A short cutscene plays with the camera locked on Damon as he looks around the pews and altar.
  3. A crawler (fast, low, 40 HP) bursts out, followed by a walker and a cop zombie.
  4. The cutscene ends and the zombies are released for Damon to fight.
- **Deputy backpack**: the cop zombie drops a deputy's backpack when killed. It contains a shotgun and 12 shells, and equipping the shotgun is automatic.
- **Inventory**: the backpack holds **10 slots**. Without it, Damon has 4 slots. Slots are used by medkits, food, and the shotgun. Shotgun shell reserves are capped at 24. Ammo reserves are capped at 120 with the backpack and 36 without.
- Zombie types: walker (shambler), crawler (fast, low, 40 HP), and cop (walker carrying the deputy's backpack). Zombies wander, aggro on sight or noise, and respawn over time.
- Health, hunger, and stamina systems; starvation damage
- Story chapter 1 in four stages:
  1. Get through the church and the cop-zombie fight, then reach the Sheriff's office and Water Plant
  2. Collect the Halvorsen keycard (Sheriff's office) and the generator fuse (Water Plant)
  3. Open the Halvorsen Lab on Route 9 and meet Dr. Anna Kwon
  4. Reach the Route 9 evacuation bus to win
- Survivors recruited: Ray Dunn (gas station), Dr. Anna Kwon (lab). Marisol Vega has been removed.
- Pickups: ammo, shotgun shells, pistol, medkits, canned food, and the deputy's backpack
- Game over and chapter-complete screens
- Synthesized sound effects (no audio files needed)
- **Design document pass** (from the Dead Frequency GDD):
  - **Knife**: short-range melee (press 3). Stabs the nearest zombie in a front arc, 50 damage.
  - **Clue notes**: 4 readable notes about how the infection began (counter in the HUD as `Clues x/4`). Reading one shows its text.
  - **Energy buster**: green pickups. For 12 seconds they refill stamina, sprinting does not drain stamina, and movement is faster. A HUD tag shows the time left.
  - **Virus blast site**: a green pit at the east edge of town. Touching it infects Damon, who slowly loses health until he uses a medkit (Q). An `INFECTED` HUD tag shows while infected.
  - **Insane people**: masked, cleaver-wielding humans with 90 HP. They spawn in the town and aggro from farther away than walkers.
  - **Abandoned-house buffers**: five more enterable abandoned houses on the south edge, between the town and the blast site.
  - **Radio tower** on Route 9, shown on the map.
  - **Mountains and trees** on the horizon, drawn without fog.
  - **Virus-storm weather**: night rain that follows Damon and occasional lightning.
  - **Map markers**: the world map (M) and the minimap show the blast site, the radio tower, and supplies Damon has spotted within 25 units.

## Entry URIs
| Path | Description |
|---|---|
| `/` | Game (title screen, cutscenes, gameplay) |
| `/static/game.js` | Game logic |
| `/static/game.css` | HUD and screen styles |
| `/api/health` | JSON health check |

## Data Models and Storage
- Game state is kept in memory on the client for chapter 1. No user data is stored.
- Inventory state (`S`): `ammo`/`reserve` for the pistol, `sgClip`/`shells` for the shotgun, `medkits`, `food`, `hasBackpack`, and `hasShotgun`.
- No Cloudflare bindings (D1, KV, R2) are in use yet.

## Not Yet Implemented
- Chapter 2 and beyond (escaping the county, the broader conspiracy)
- Save and load
- Full survivor companions following the player
- Enterable church and lab (currently exterior only)
- Interior-specific zombie spawns beyond the layout defaults (not tuned)
- GDD items waiting on a decision: the protagonist name (GDD says Damon Cross, build says Damon Cross), the ending (GDD says Station Four with a Phase Two twist, build says the Route 9 bus), the aim control (GDD says click to aim, build uses hold right click), and trademarked names used in the GDD (Umbrella, Raccoon City, R.P.D.)
- Energy buster visual is a placeholder. The GDD does not describe it
- Map-first view from the GDD (the full map is still a picture view with M)
- Inventory item use from the backpack screen beyond the existing hotkeys
- Background music and voice acting

## Recommended Next Steps
1. Playtest the church sequence, the cop-zombie drop, and the shotgun in a real browser (full manual run-through not yet completed)
2. Add a save checkpoint at the church (stored in D1 or localStorage)
3. Add survivor companions and a shelter inventory screen
4. Begin chapter 2

## Deployment
- **Platform**: Cloudflare Pages (static `dist/` plus a Hono Worker for `/api/*`)
- **Status**: Development build running in the sandbox on port 3000. Not yet deployed. Deploy target (Genspark-hosted or the user's own Cloudflare account) is still undecided.
- **Tech Stack**: Hono, Vite, Wrangler, Three.js 0.160
- **Last Updated**: 2026-12-08 (GDD pass: knife, clue notes, energy buster, blast-site infection, insane enemies, radio tower, storm, backdrop)
