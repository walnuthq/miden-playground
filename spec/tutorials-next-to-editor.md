# Tutorials next to the live editor

Status: built 2026-12-04 as three stacked PRs, item 9 of
`spec/editor-console-improvements.md`: #926 (room for the editor next to the
panel), #927 (what the compile did to the step), #928 ("Show in editor" on
quoted code), in review.

The roadmap item, written from Solana Playground, asked for things that
already existed: the step text in a side panel (`TutorialLayout`, app-wide),
"Apply" buttons (`ApplyCodeButton`, tutorials 7, 8 and 12), completion on a
successful compile, and resume. The work was the quality of the pairing.

## What shipped

- **#926:** below 720 px of its own width (`COMPACT_EXPLORER_WIDTH`) the
  script page's Explorer is compact: the files menu replaces the tree and the
  editors hide their minimap, without remounting the source editor. The
  desktop tutorial panel is collapsible, between 320 px and 50%, and keeps its
  dragged width (`tutorial-layout` in localStorage); dragging it shut closes
  the tutorial.
- **#927:** the step's header and Back/Next stay on screen, its text scrolls
  between them (on desktop the step is sticky and screen-high). A completed
  step reopens a closed panel on desktop too. A compile that leaves tutorial 7
  step 2, 8 step 3 or 12 step 2 undone says why in the step's alert (`hint`).
- **#928:** a code block that quotes the user's script has "Show in editor"
  while the source has the code (`lib/utils/code-range.ts`), which selects it
  through the script page (`requestReveal` / `onRevealRequest` in
  `lib/source-editors.ts`). On a phone the panel closes.

## Decisions (confirmed by the user, 2026-12-04)

1. **Keep the app-wide panel.** No second, script-page-only panel: steps
   move between the scripts, accounts and notes pages, and one panel that
   stays put is simpler than two. The work is making the script page fit
   beside it.
2. **The script page adapts to its own width, not to the tutorial.** Below
   720 px of Explorer width, the file tree gives way to the files menu the
   phone already has, and the minimap hides. It helps any narrow window, and
   needs no tutorial-specific branch. At 1280 px with the panel open the
   editor goes from about 439 px to about 654 px. The sidebar is left alone
   (the user's Cmd/Ctrl+B). Rejected: tying the rule to an open tutorial,
   collapsing the sidebar too, leaving the layout alone.
3. **The panel keeps the width the user gave it**, across close/open and
   reloads, between 320 px and 50%. Rejected: no limits, keeping 33%.
4. **No auto-advance.** A successful compile completes the step; the user
   clicks "Next step". The step text explains what the compile did, and the
   next step often starts on another page.
5. **A completed step reopens a closed panel on desktop too**, as the phone
   does. Rejected: a toast with a "Next step" action (a second place to
   advance from), and changing nothing.
6. **Back and Next stay on screen, on desktop and on the phone**: the
   panel's header and footer are fixed, the step text scrolls between them.
7. **A compile that leaves the step undone says why**, in the step's alert.
8. **Phone: no layout change.** The bottom panel and the read-only editor
   stay (`spec/mobile-ux.md`). Decisions 6, 7 and 9 apply there too: "Show in
   editor" shows on a phone and closes the panel so the selection is visible.
9. **"Show in editor" on quoted code is in scope, as PR C**, after A and B.
   It goes beyond the roadmap item's text; the user chose to include it.
10. **No new analytics event**, for "Add to my script" and "Show in editor"
    either. `complete_tutorial_step` covers it.

## Left out

- A panel inside the script page, or step text between the editor and the
  console.
- Auto-advancing steps.
- Collapsing the sidebar for the user.
- An editable editor on phones (`spec/mobile-ux.md`).
- Previous/Next and progress tracking from the roadmap text: Back, Next, the
  progress bar and resume exist.

## Learnings

- **Measured starting point** (sidebar open, tutorial 7 step 2): editor
  435 px / 42 columns at 1280 with the panel open, 661 px closed; 507 px at
  1440 open (Explorer 761 px, so not compact at 720); 722 px at 1920 open.
  The `chromium` e2e project is 1440 px wide, not 1280: specs that need the
  compact Explorer set their viewport (`tutorial-layout.spec.ts`).
- **Conditionally rendered panels keep the editor mounted** when the panel
  that stays is after the conditional ones (`{!compact && <>…</>}` then the
  editors' panel): React keeps the slot. `useDefaultLayout`'s `panelIds`
  then save one layout per set of panels.
- **react-resizable-panels 4.27 reports resizes that change nothing.** One
  came between `openTutorial()` and the effect's `expand()`, while the panel
  was still collapsed; read as a drag shut, it closed the tutorial again.
  React to a resize only when it changes the collapsed state, using the
  previous size `onResize` gets.
- **The window scrolls the app's pages**, and the desktop tutorial panel
  grows with the page. A fixed footer needed the step `sticky top-0 h-svh`
  and the panel's own `overflow: auto` off (the Panel's `style` reaches the
  inner div).
- **Headless Chromium's Cmd/Ctrl+Z never reaches Monaco** (EditContext input),
  even for typed text: specs undo with the editor's `undo` command.
- **Steps quote code without the comments between its lines**, so matching
  skips the source's comment and blank lines. One tutorial 8 quote wraps a
  line the source keeps on one, and gets no button.
