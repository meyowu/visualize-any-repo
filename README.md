# repo3d

See how a codebase fits together. repo3d turns any repository into **one offline HTML page**: an
interactive 3D picture of its architecture, with the layers, the parts on them, the links between parts
and guided tours for newcomers. Every call and data link cites a real line of code, and the tool checks
each citation before it builds the page; import links come straight from a scan of the code.

[![A 57-second demo on SGLang: the 3D map, a part selected, the line of code behind a link, a part opened in place, a guided tour the camera follows, two languages and the Atelier style](media/repo3d-demo.webp)](media/repo3d-demo.mp4)

The demo above shows the [SGLang](repo3d/examples/) map and loops without sound. The full video, in
1080p, is [`media/repo3d-demo.mp4`](media/repo3d-demo.mp4) (57 s).

It comes as an agent skill: you ask your coding agent for a map, the agent reads the code and writes it,
and the bundled CLI checks it and builds the page. The skill uses the open
[Agent Skills](https://agentskills.io) format, which Claude Code, Codex, Cursor, GitHub Copilot, Gemini
CLI, OpenCode and many other agents read, and it needs only Python 3.9 or later. Maps of
[Poetry, Typst, Excalidraw and SGLang](repo3d/examples/) show the result.

## Install

**Ask your agent.** Paste this into the agent you use:

> Install the repo3d skill from https://github.com/meyowu/visualize-any-repo for yourself, following
> "Installing (for agents)" in its README.

**One command.** With Node.js, this asks which of your agents to install it for:

```bash
npx skills add meyowu/visualize-any-repo --skill repo3d -g
```

**By hand.** Copy the `skills/repo3d` folder into your agent's skills folder:

```bash
git clone --depth 1 https://github.com/meyowu/visualize-any-repo.git
```

```bash
cp -r visualize-any-repo/skills/repo3d ~/.claude/skills/
```

| Agent | Skills folder, for every project |
|---|---|
| Claude Code | `~/.claude/skills/` |
| Codex | `~/.agents/skills/` |
| Cursor | `~/.cursor/skills/` |
| GitHub Copilot | `~/.copilot/skills/` |
| Gemini CLI | `~/.gemini/skills/` |
| OpenCode | `~/.config/opencode/skills/` |

For one project only, most agents read `.agents/skills/` in the project (Claude Code reads
`.claude/skills/`). Other agents are in the installer's
[list of skills folders](https://github.com/vercel-labs/skills/blob/main/docs/agents.md). In the Claude
apps, run `python3 visualize-any-repo/tools/pack_skill.py --pack dist` and upload `dist/repo3d.skill`
in the skill settings.

## Use

Open the repository you want to map and ask your agent:

> Map this repository with repo3d.

The agent scans the code, writes `repo_map.json` (the layers, parts, cited links and tours), checks
every citation, and builds `<name>.repo3d.html`. Open that file in any browser: it works offline. Drag
to turn the view, click a part to see its files and links, or start the tour.

When the code changes, ask for the map to be updated: the agent keeps what still holds and changes only
what moved. Ask for the map in more than one language and the page gets a language switch.

### Two styles

The page above is the default style, Neumorph. Ask for the **Atelier** style to draw the same map as a
tower of glass floors, like an architect's model:

![Excalidraw in the Atelier style: four glass floors in a tower, wired around their rims](repo3d/examples/excalidraw/screenshot-atelier.jpg)

### Running the CLI yourself

The skill carries the CLI. To rebuild the page from an existing map, or check the map against the code
(with your agent's skills folder in place of `~/.claude/skills`):

```bash
python3 ~/.claude/skills/repo3d/scripts/repo3d.py build repo_map.json --out .
```

```bash
python3 ~/.claude/skills/repo3d/scripts/repo3d.py check --root . repo_map.json
```

`build --style atelier` draws the Atelier style; `build --card` also writes a small summary card to put
in a README.

## Installing (for agents)

If you are an agent and your user asked you to install this skill:

1. Run `python3 --version` (on Windows, `python --version`). The skill needs Python 3.9 or later; if it
   is older or missing, tell the user and stop. Never `pip install repo3d`: a package of that name on
   PyPI is someone else's.
2. Find the folder your product loads Agent Skills from for every project (the table above). If you
   cannot tell which it is, ask the user.
3. Install. If `npx` is available, run
   `npx skills add meyowu/visualize-any-repo --skill repo3d -g -a <agent> -y`, where `<agent>` is
   `claude-code`, `codex`, `cursor`, `github-copilot`, `gemini-cli`, `opencode` or another id from the
   installer's list. Otherwise clone `https://github.com/meyowu/visualize-any-repo.git` (`--depth 1`)
   into a temporary folder and copy its `skills/repo3d` folder into your skills folder, replacing any
   older `repo3d` folder there (it holds no user data).
4. Check it, by building the bundled example map:
   `python3 <skills folder>/repo3d/scripts/repo3d.py build <skills folder>/repo3d/references/example-map.json --out <temporary folder>`.
   It prints one JSON object; `"ok": true` means the skill works.
5. Tell the user where it is installed, that a new session may be needed before you can use it, and
   that they can then ask you to "Map this repository with repo3d."

## More

- [`skills/repo3d/`](skills/repo3d/SKILL.md): the skill itself, generated from `repo3d/` by
  `tools/pack_skill.py`.
- [`repo3d/`](repo3d/README.md): the tool's source, its commands and its tests.
- [`PROMPT.md`](PROMPT.md): the full specification the tool was built from.
- [`previews/`](previews/README.md): the style studies that led to the look.

MIT licence.
