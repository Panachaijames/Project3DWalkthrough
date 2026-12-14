// The scene module's CSS chunk (step FV2, docs/fv/FV-DESIGN.md FV-4, FV-5, FV-3.7): the structure colours' rows and
// palette, the Views slot, the light fittings' legend, the toast, Present's bar and what presenting hides. Own data-wt
// names (the furniture's palette CSS is not there on a version without furniture).
export const SCENE_CSS = `
.wtv [data-wt=looks] { margin-top: 8px; font-size: 12.5px; }
.wtv [data-wt=looks-title] { font-weight: 600; margin-bottom: 3px; }
.wtv [data-wt=looks-hint] { color: var(--muted, #5b6670); font-size: 11.5px; margin-bottom: 3px; }
.wtv [data-wt=look-row] { display: flex; align-items: center; gap: 6px; line-height: 1.6; }
.wtv [data-wt=look-swatch] { display: inline-block; width: 14px; height: 14px; border-radius: 3px; border: 1px solid #0003; flex: none; }
.wtv [data-wt=looks][data-editable] [data-wt=look-swatch] { cursor: pointer; }
.wtv [data-wt=look-row][data-edited] [data-wt=look-label]::after { content: ' (changed)'; color: var(--muted, #5b6670); }
.wtv [data-wt=look-palette] { position: absolute; display: none; box-sizing: border-box; z-index: 7; width: min(250px, calc(100% - 24px));
  background: var(--panel, #ffffffee); border: 1px solid var(--line, #d5dade); border-radius: 10px; box-shadow: 0 2px 10px #0002;
  padding: 8px 10px 10px; font-size: 12.5px; color: var(--ink, #1d2329); overflow-wrap: anywhere; }
.wtv [data-wt=look-palette-head] { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
.wtv [data-wt=look-palette-close] { border: 0; background: none; padding: 0 4px; font-size: 16px; line-height: 1.2; color: var(--muted, #5b6670); }
.wtv [data-wt=look-swatches] { display: grid; grid-template-columns: repeat(10, 18px); gap: 4px; }
.wtv [data-wt=look-colour] { width: 18px; height: 18px; padding: 0; border: 1px solid #0003; border-radius: 4px; cursor: pointer; }
.wtv [data-wt=look-colour][data-current] { outline: 2px solid var(--ink, #1d2329); outline-offset: 1px; }
.wtv [data-wt=look-any] { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; }
.wtv [data-wt=look-picker] { width: 32px; height: 22px; padding: 0; border: 1px solid var(--line, #d5dade); background: none; }
.wtv [data-wt=look-reset] { margin-top: 8px; font-size: 12px; padding: 2px 8px; }
.wtv [data-wt=look-note] { margin-top: 4px; color: #b42318; font-size: 11.5px; }
.wtv [data-wt=views] { margin-top: 8px; font-size: 12.5px; }
.wtv [data-wt=views-head] { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 3px; }
.wtv [data-wt=views-title] { font-weight: 600; }
.wtv [data-wt=present] { font-size: 12px; padding: 2px 10px; }
.wtv [data-wt=views-list] { list-style: none; margin: 0; padding: 0; max-height: 220px; overflow-y: auto; }
.wtv [data-wt=view-row] { display: flex; align-items: center; gap: 3px; }
.wtv [data-wt=view-go] { flex: 1 1 auto; min-width: 0; text-align: left; border: 0; background: none; padding: 2px 4px; font: inherit;
  color: var(--ink, #1d2329); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: 4px; }
.wtv [data-wt=view-go]:hover { background: #0000000d; }
.wtv [data-wt=view-row][data-current] [data-wt=view-go] { background: #2f6f8f1f; font-weight: 600; }
.wtv [data-wt=view-up], .wtv [data-wt=view-down], .wtv [data-wt=view-delete], .wtv [data-wt=view-yes], .wtv [data-wt=view-no] {
  flex: none; font-size: 11px; padding: 0 5px; line-height: 1.5; }
.wtv [data-wt=view-ask] { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wtv [data-wt=view-rename] { flex: 1 1 auto; min-width: 0; box-sizing: border-box; font: inherit; font-size: 12.5px; padding: 1px 4px;
  border: 1px solid var(--accent, #2f6f8f); border-radius: 4px; background: #fff; color: var(--ink, #1d2329); color-scheme: light; }
.wtv [data-wt=view-save] { margin-top: 4px; font-size: 12px; padding: 2px 8px; }
.wtv [data-wt=views-note] { margin-top: 3px; color: var(--muted, #5b6670); font-size: 11.5px; }
.wtv [data-wt=views-note]:empty { display: none; }
.wtv [data-wt=camera-save-view] { margin-top: 6px; }
.wtv [data-wt=view-toast] { position: absolute; top: 56px; left: 50%; transform: translateX(-50%); z-index: 8; background: #1d2329eb; color: #fff;
  border-radius: 999px; padding: 5px 14px; font-size: 12.5px; pointer-events: none; display: none; max-width: calc(100% - 24px);
  box-sizing: border-box; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wtv [data-wt=view-toast][data-on] { display: block; }
.wtv [data-wt=present-bar] { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 8; display: none;
  align-items: center; gap: 6px; background: #1d2329eb; color: #fff; border-radius: 999px; padding: 5px 8px 5px 8px; font-size: 13px;
  max-width: calc(100% - 24px); box-sizing: border-box; }
.wtv[data-present] [data-wt=present-bar] { display: flex; }
.wtv [data-wt=present-bar] button { flex: none; border: 0; border-radius: 999px; background: #ffffff1f; color: #fff; padding: 3px 10px; font-size: 12.5px; cursor: pointer; }
.wtv [data-wt=present-bar] button:disabled { opacity: 0.35; cursor: default; }
.wtv [data-wt=present-where] { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 4px; }
.wtv [data-wt=lights] { margin-top: 10px; font-size: 12.5px; }
.wtv [data-wt=lights-titlebar] { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-weight: 600; }
.wtv [data-wt=lights-titlebar] label { font-weight: normal; font-size: 12px; }
.wtv [data-wt=lights-hint] { color: var(--muted, #5b6670); font-size: 11.5px; margin: 2px 0 3px; }
.wtv [data-wt=light-row], .wtv [data-wt=lights-head] { display: grid; grid-template-columns: 16px 18px minmax(0, 1fr) 30px 52px;
  align-items: center; gap: 4px; line-height: 1.7; }
.wtv [data-wt=lights-head] { font-size: 10px; color: var(--muted, #5b6670); text-align: center; line-height: 1.3; }
.wtv [data-wt=lights-head] span:nth-child(3) { text-align: left; }
.wtv [data-wt=light-row] input[type=checkbox] { margin: 0; justify-self: center; }
.wtv [data-wt=light-swatch] { width: 12px; height: 12px; border-radius: 3px; border: 1px solid #0003; box-sizing: border-box; justify-self: center; }
.wtv [data-wt=light-colour] { width: 18px; height: 18px; padding: 0; border: 1px solid #0003; border-radius: 3px; background: none; cursor: pointer; }
.wtv [data-wt=light-label] { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wtv input[data-wt=light-label], .wtv input[data-wt=light-z] { box-sizing: border-box; width: 100%; font: inherit; font-size: 12.5px;
  padding: 1px 4px; border: 1px solid var(--line, #d5dade); border-radius: 4px; background: #fff; color: var(--ink, #1d2329); color-scheme: light; }
.wtv [data-wt=light-count] { text-align: right; color: var(--muted, #5b6670); }
.wtv [data-wt=light-z] { text-align: right; }
.wtv [data-wt=light-row][data-edited] input[data-wt=light-label], .wtv [data-wt=light-row][data-edited] input[data-wt=light-z] { border-color: var(--accent, #2f6f8f); }
.wtv input[data-wt=light-z][data-bad] { border-color: #b42318; background: #fdecea; }
.wtv [data-wt=lights-reset] { margin-top: 4px; font-size: 12px; padding: 2px 8px; }
.wtv [data-wt=lights-note] { margin-top: 3px; color: #b42318; font-size: 11.5px; }
.wtv [data-wt=lights-note]:empty { display: none; }
.wtv[data-present] [data-wt=panel], .wtv[data-present] [data-wt=hint], .wtv[data-present] [data-wt=hud],
.wtv[data-present] [data-wt=box-card], .wtv[data-present] [data-wt=kind-palette], .wtv[data-present] [data-wt=look-palette],
.wtv[data-present] [data-wt=camera-panel], .wtv[data-present] [data-wt=box-add-hint] { display: none !important; }
.wtv[data-replay] [data-wt=look-palette] { visibility: hidden; }
`;
