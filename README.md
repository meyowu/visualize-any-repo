# repo3d

See how a codebase fits together. repo3d turns any repository into **one offline HTML page**: an
interactive 3D picture of its architecture, with the layers, the parts on them, the links between parts
and guided tours for newcomers. Every link cites a real line of code, and the tool checks each citation
before it builds the page.

![Excalidraw mapped by repo3d: four layers from the apps down to geometry, links wired as shared rails and risers](repo3d/examples/excalidraw/screenshot.jpg)

It comes as a skill for Claude: you ask for a map, Claude reads the code and writes it, and the bundled
CLI checks it and builds the page. Maps of [Poetry, Typst and Excalidraw](repo3d/examples/) show the
result.

## Install

You need Python 3.11 or later; nothing else.

```bash
git clone https://github.com/meyowu/visualize-any-repo.git
```

**Claude Code:** copy the skill into your personal skills folder, and it is available in every project.

```bash
cp -r visualize-any-repo/.claude/skills/repo3d ~/.claude/skills/
```

**Claude apps:** build the package, then add `dist/repo3d.skill` in Claude's skill settings.

```bash
python3 visualize-any-repo/tools/pack_skill.py --pack dist
```

## Use

Open the repository you want to map and ask Claude:

> Map this repository with repo3d.

In Claude Code you can also type `/repo3d`. Claude scans the code, writes `repo_map.json` (the layers,
parts, cited links and tours), checks every citation, and builds `<name>.repo3d.html`. Open that file in
any browser: it works offline. Drag to turn the view, click a part to see its files and links, or
start the tour.

When the code changes, ask Claude to update the map: it keeps what still holds and changes only what
moved.

### Two styles

The page above is the default style, Neumorph. Ask Claude for the **Atelier** style to draw the same map
as a tower of glass floors, like an architect's model:

![Excalidraw in the Atelier style: four glass floors in a tower, wired around their rims](repo3d/examples/excalidraw/screenshot-atelier.jpg)

### Running the CLI yourself

The skill carries the CLI. To rebuild the page from an existing map, or check the map against the code:

```bash
python3 ~/.claude/skills/repo3d/scripts/repo3d.py build repo_map.json --out .
```

```bash
python3 ~/.claude/skills/repo3d/scripts/repo3d.py check --root . repo_map.json
```

`build --style atelier` draws the Atelier style; `build --card` also writes a small summary card to put
in a README.

## More

- [`repo3d/`](repo3d/README.md): the tool's source, its commands and its tests.
- [`PROMPT.md`](PROMPT.md): the full specification the tool was built from.
- [`previews/`](previews/README.md): the style studies that led to the look.

MIT licence.
