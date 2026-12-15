run_plan takes `profile`: folio-metric (the default) or plain-imperial (US, feet and inches). Plan for the profile the build will use: its paper, window and scales.

folio-metric:
- Profile: folio-metric. Paper A3 landscape (420 x 297 mm).
- Drawing window: x 10 to 340, y 10 to 287 (mm on this paper; on another paper keep the same margins). Right strip (notes, legend, revisions, title block, drawn by the executor): x 340 to 410.
- Dimension text in millimetres. Render mode hidden line.
- Scales: 1:1, 1:2, 1:5, 1:10, 1:20, 1:25, 1:50, 1:100 (write them as 1:N in the plan: 1:1, 1:2, 1:5, 1:10, 1:20, 1:25, 1:50, 1:100).
- Scales by view kind (1:N): key_plan 20, 25, 50, 100; plan 20, 25, 50, 100; joinery_plan 20; elevation_joinery 20, 10, 5; elevation_plain 50, 25, 20; section 20, 25, 50, 100; cabinet_section 10, 5, 20; detail 5, 2.
- Plan cut: section 50 mm below the ceiling of the level.

plain-imperial:
- Profile: plain-imperial. Paper Tabloid landscape (431.8 x 279.4 mm).
- Drawing window: x 12.7 to 347.1, y 12.7 to 266.7 (mm on this paper; on another paper keep the same margins). Right strip (notes, legend, revisions, title block, drawn by the executor): x 347.1 to 419.1.
- Dimension text in feet and inches. Render mode hidden line.
- Scales: 3" = 1'-0", 1 1/2" = 1'-0", 1" = 1'-0", 3/4" = 1'-0", 1/2" = 1'-0", 1/4" = 1'-0", 1/8" = 1'-0" (write them as 1:N in the plan: 1:4, 1:8, 1:12, 1:16, 1:24, 1:48, 1:96).
- Scales by view kind (1:N): key_plan 48, 96; plan 24, 48, 96; joinery_plan 24; elevation_joinery 24, 16, 12; elevation_plain 48, 24; section 24, 48, 96; cabinet_section 12, 8, 4, 24; detail 4, 8.
- Plan cut: section at level z + 1200 mm.
