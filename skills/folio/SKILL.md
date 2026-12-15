---
name: folio
description: Use when a designer wants drawings made from a SketchUp model with Folio, such as plans, elevations, joinery drawings or a full LayOut set and PDF, or asks what is in the model open in SketchUp, or why a Folio build failed.
---

# Working with Folio

Folio is a SketchUp extension that builds LayOut drawing sets from a plan. You write the plan; Folio draws it and measures every dimension from the model. The Folio tools in this plugin talk to the Folio window open in SketchUp on this computer. They send nothing anywhere else.

## Before anything

If none of the Folio tools are available, the plugin's server could not start. The usual cause is that Node.js is not installed: ask the designer to install Node.js 18 or newer from nodejs.org, then restart Claude. Do not try to work around the missing tools.

Call `current_model`. If it says no model is open, ask the designer to open the model in SketchUp and open the Folio window (Extensions > Folio), then try again. If the summary is missing or old, ask them to save the model with the Folio window open.

## The workflow

1. Read the model. Call `read_model_summary` with no arguments. A large summary comes back as an overview with a list of sections; read only the sections the request needs, one call each.
2. Read the rules. Call `read_plan_guide` once per conversation. It holds the planning instructions and the JSON schema a plan must follow. Follow it exactly: it decides scales, sheets, views and what counts as a valid plan.
3. Give the model check. Tell the designer in two to five plain lines what you see that changes the drawings, as the guide describes, and ask at most three questions. Wait for the answers.
4. Save the plan. Call `propose_drawing_plan` with a short name and the plan object. Saving again under the same name replaces that plan.
5. Build. Call `run_plan` with the plan name, and `profile` set to `plain-imperial` for feet and inches (the default is `folio-metric`). Building again under the same name replaces the set built before from that name, so ask before rebuilding a set the designer has already sent out.
6. Wait for the build. Call `run_status` every few seconds until it reads done or failed. A build usually takes under a minute.
7. Read the result. Call `read_preflight` with the plan name. Blocking items stopped the PDF: fix the plan, save it, build again. Reported items are notes for the designer. A failed build carries the plain reason; pass it on as written.

## Plain rules

- Use only the model file name `current_model` gives. Never write a path.
- Do not guess at what the summary does not say. Ask the designer.
- The finished set and PDF sit in the "Folio output" folder beside the model. Tell the designer the file names when the build is done.
