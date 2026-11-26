# Doraemon: Gadget Rush

A playable 2D side-scrolling endless runner browser game built with HTML5 Canvas, CSS, and vanilla JavaScript—featuring procedural vector graphics, synthesized Web Audio API sound effects, and a handcrafted cardboard diorama aesthetic with zero external asset dependencies.

## Features

- **Handcrafted Cardboard Diorama Visuals:** Procedural kraft-paper grain texture, white die-cut outlines, diorama drop shadows, dashed scissor-cut borders, and multi-layer parallax scrolling (sky, paper clouds, distant hills, neighborhood houses, and the iconic open lot with three stacked concrete pipes).
- **Procedural Character & Animations:** A blue-and-white robot cat with a spinning yellow bamboo-copter (*Take-copter*), velocity-based flight tilt, blinking eyes, and 4D pocket.
- **Collectibles:**
  - **Dorayaki:** `+10` points (spawned in arcs and trails).
  - **Golden Bell:** `+50` bonus points.
- **Obstacles:** Cardboard-cutout hazards including the Loud Bully, Angry Dog (faster ground sprints), Giant Toy Dinosaur, swooping Flying Toy Pterodactyl, Stacked Concrete Pipes, **Pipe Gates** (upper/lower gap challenges with Golden Bells inside), and **Ground + Air Combo** waves.
- **4D-Pocket Gadgets (Power-ups):**
  - **Take-copter Boost:** 4 seconds of high-speed flight and invincibility that smashes through obstacles (`+25 SMASH!` bonus each).
  - **Anywhere Door:** Opens a pink portal warp and converts nearby obstacles into Dorayaki.
  - **Big Light Shield Bubble:** Surrounds the player in a protective blue energy bubble that absorbs one hit.
- **Synthesized Retro Audio:** Pure Web Audio API sound effects (propeller hum, Dorayaki combo chimes, bell ding, gadget fanfares, shield break, and game over) with a mute toggle (`M` or HUD button).
- **Progression & Persistence:** Brisk arcade speed scaling (`SPEED UP!` milestones every 300 points with high-speed rush lines), responsive HiDPI canvas scaling for desktop and mobile, and automatic high-score saving in `localStorage`.

## Controls

| Action | Input |
| --- | --- |
| Fly Up (hold) / Glide Down (release) | `Space`, `Up Arrow`, or Mouse Click / Touch-and-hold |
| Mute / Unmute Audio | `M` or click the speaker button in the top-right HUD |

## Running Locally

You can open `index.html` directly in a modern browser, or serve the directory with any local static web server:

```bash
python -m http.server 8765
```

Then open `http://localhost:8765` in your browser.

## Project Structure

```text
doraemon-gadget-rush/
├── index.html   # Game layout, HUD, Start & Game Over overlays
├── style.css    # Cardboard diorama styling and responsive viewport layout
├── game.js      # Canvas 2D renderer, physics, spawner, and Web Audio synthesizer
├── README.md    # Project documentation
└── .gitignore   # Git ignore rules
```
