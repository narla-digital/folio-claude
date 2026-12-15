# Folio for Claude

Folio is a SketchUp extension by Narla Digital that builds LayOut drawing sets and PDFs from a drawing plan. This plugin connects Claude to it: Claude reads a summary of the model open in SketchUp, writes the plan with you, asks Folio to build it, and reads back the result.

You need the Folio extension installed in SketchUp 2026 or 2027, and Node.js 18 or newer on your computer. Get Folio at https://www.narla.digital/en/folio.

## What it does

The plugin has one local server with seven tools and one skill that teaches Claude the order to use them in.

| Tool | What it does | Writes |
| --- | --- | --- |
| `current_model` | Names the model Folio is working with and how old its summary is. | No |
| `read_model_summary` | Reads the summary Folio wrote of the open model, in sections when it is large. | No |
| `read_plan_guide` | Reads the planning instructions and the plan schema. | No |
| `propose_drawing_plan` | Saves a plan in Folio's folder for the open model. A plan with the same name is replaced. | Yes |
| `run_plan` | Asks the open Folio window to build a saved plan. A set built before under the same name is replaced. The model itself is never changed. | Yes |
| `run_status` | Says whether the last build is running, done or failed. | No |
| `read_preflight` | Reads the preflight result of a finished build. | No |

## Install

Folio is not yet listed in Claude's plugin directory. To use it now, clone this repository and run `claude --plugin-dir <path to this folder>` in Claude Code. Once the plugin is listed, you will be able to add it in Claude Code or Cowork from Customize > Plugins > Discover.

## How to use it

Open your model in SketchUp and open the Folio window (Extensions > Folio). Then ask Claude for drawings in plain words, for example "a floor plan and the kitchen elevations at 1:20". Claude checks the model with you, proposes a plan and builds it. The set and PDF land in the "Folio output" folder beside your model.

The plugin works in Claude Code and in Cowork sessions that run on your computer. In ordinary Claude Desktop chat, install the Folio connector (.mcpb) from https://www.narla.digital/en/folio instead.

## What data it sends

None. The server runs on your computer, has no dependencies and opens no network connection. It reads and writes only Folio's own folder in your user data (Library/Application Support/Narla/Folio on macOS, %APPDATA%\Narla\Folio on Windows), plus the plan names you give it. The model summary goes only to the Claude session you are using, through these tools. Narla Digital receives nothing.

## Support

contact@narla.digital

## License

MIT for the files in this repository. The Folio extension is sold separately under its own terms.
