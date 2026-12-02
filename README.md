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
| Left click | Shoot (raises weapon to aim) |
| Right click (hold) | Aim down sights |
| E | Interact, pick up, advance dialogue |
| Q | Use medkit (+50 health) |
| F | Eat canned food (+35 hunger) |
| R | Reload |
| Esc | Pause |

## Features (Completed)
- Opening cutscene: handcuffed Eli Carter in a night-time police cruiser, Officer Hale, the zombie in the road, and the crash
- Third-person shooting with headshots, spread when moving, and a flashlight
- Zombie AI that wanders, aggros on sight or noise, and respawns over time
- Health, hunger, and stamina systems; starvation damage
- Story chapter 1 in four stages:
  1. Reach St. Brigid's Church and meet Marisol Vega
  2. Collect the Halvorsen keycard (Sheriff's office) and the generator fuse (Water Plant)
  3. Open the Halvorsen Lab on Route 9 and meet Dr. Anna Kwon
  4. Reach the Route 9 evacuation bus to win
- Survivors recruited: Ray Dunn, Marisol Vega, Dr. Anna Kwon
- Pickups: ammo, medkits, canned food
- Game over and chapter-complete screens
- Synthesized sound effects (no audio files needed)

## Entry URIs
| Path | Description |
|---|---|
| `/` | Game (title screen, cutscene, gameplay) |
| `/static/game.js` | Game logic |
| `/static/game.css` | HUD and screen styles |
| `/api/health` | JSON health check |

## Data Models and Storage
- Game state is kept in memory on the client for chapter 1. No user data is stored.
- No Cloudflare bindings (D1, KV, R2) are in use yet.

## Not Yet Implemented
- Chapter 2 and beyond (escaping the county, the broader conspiracy)
- Save and load
- Full survivor companions following the player
- Multiple zombie types, boss fights, and inventory management UI
- Background music and voice acting

## Recommended Next Steps
1. Playtest the full route through all four stages and tune the lab and evacuation triggers
2. Add a save checkpoint at the church (stored in D1 or localStorage)
3. Add survivor companions and a shelter inventory screen
4. Begin chapter 2

## Deployment
- **Platform**: Cloudflare Pages (static `dist/` plus a Hono Worker for `/api/*`)
- **Status**: Development build running in the sandbox on port 3000. Not yet deployed.
- **Tech Stack**: Hono, Vite, Wrangler, Three.js 0.160
- **Last Updated**: 2026-12-02
