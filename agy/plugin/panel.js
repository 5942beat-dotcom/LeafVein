// LeafVein controls adapted for Antigravity. Copyright (c) 2026 5942beat-dotcom and LeafVein contributors, MIT. See LICENSE-LeafVein.txt.
((prefs)=>{
"use strict";
const effectsOnly=false /*__DEW_FX__*/;
const css="/* The same floating controls run in the desktop and the offline workbench.\n   All styles here belong to their own shadow root. */\n:host {\n  all:initial;position:fixed;inset:0;z-index:2147483000;\n  pointer-events:none;color-scheme:light;color:var(--ink);\n  font:14px/1.5 \"Segoe UI\",\"Microsoft YaHei UI\",\"PingFang SC\",system-ui,sans-serif;\n  --mono:Consolas,\"Cascadia Mono\",ui-monospace,monospace;\n  --paper:#fffefa;--field:#f3f2ec;--ink:#272923;--muted:#66685e;--line:#dfdfd6;\n  --solid:#2c2e29;--on:#fffef9;--hover:#eeeee5;--accent:#e9762a;--olive:#8ba72f;\n  --outline:#ae4c12;--shadow:0 18px 52px -13px #35332342,0 2px 7px #35332313;\n  -webkit-app-region:no-drag;\n}\n:host([data-dark]){\n  color-scheme:dark;\n  --paper:var(--app-color-background-application-menu,#1f1f1f);\n  --field:var(--app-color-background-editor-opaque,#282828);\n  --ink:var(--app-color-text-foreground,#dfdfdf);\n  --muted:var(--app-color-text-foreground-secondary,#bcbcbc);\n  --line:#414141;--solid:#ededed;--on:#181818;--hover:var(--app-color-background-elevated-primary-opaque,#363636);\n  --accent:#f59c58;--olive:#adc96a;--outline:var(--app-color-text-accent,#83c3ff);\n  --shadow:0 22px 55px -14px #0009,0 2px 8px #0004\n}\n*{box-sizing:border-box;-webkit-app-region:no-drag}\n[hidden]{display:none!important}\nbutton,input{font:inherit;color:inherit;accent-color:var(--solid)}\nbutton{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;\n  min-height:32px;padding:0 10px;cursor:pointer;white-space:nowrap;background:transparent;border:0;border-radius:4px;line-height:1.3}\nbutton:hover{background:var(--hover);color:var(--ink)}\nbutton:disabled{opacity:.42;cursor:default;background:transparent;color:var(--muted)}\nbutton:focus-visible,input:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--outline);outline-offset:2px}\nsvg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linejoin:round;stroke-linecap:round;flex:none;pointer-events:none}\nsvg.rhine{width:45px;height:auto;stroke-linecap:butt}\n.ico{width:32px;padding:0;color:var(--muted)}\ndialog{position:fixed;inset:0;overflow:hidden;border:0;margin:0;padding:0;max-width:none;max-height:none;width:100%;height:100%;\n  color:var(--ink);background:transparent;pointer-events:auto;font:inherit;outline:0;user-select:none}\ndialog::backdrop{background:#27271708}\n:host([data-dark]) dialog::backdrop{background:#0002}\n.panel,.dock{background:var(--paper);position:absolute;border:1px solid var(--line);border-radius:8px;\n  box-shadow:var(--shadow);isolation:isolate;overflow:hidden;display:flex;flex-direction:column;pointer-events:auto}\n.panel{width:min(352px,calc(100% - 20px));max-height:calc(100% - 20px);z-index:5}\nheader,footer,.switch,.row,.xy,.unit,.bar,.tabbar,.title,.hint{display:flex;align-items:center}\nheader{position:relative;height:68px;flex:none;padding:0 12px 0 19px;gap:1px;touch-action:none;cursor:move;\n  background:linear-gradient(103deg,var(--field),transparent 72%),\n    radial-gradient(circle,color-mix(in srgb,var(--muted) 19%,transparent) .65px,transparent .9px) 0 0/12px 12px;\n  border-bottom:1px solid var(--line)}\nheader::before{content:\"\";position:absolute;left:0;bottom:-1px;width:68px;height:2px;background:var(--accent)}\nheader .title{gap:12px;flex:1;min-width:0;white-space:nowrap}\n.mark{display:flex;align-items:center;height:32px;padding-right:12px;border-right:1px solid color-mix(in srgb,var(--muted) 34%,transparent)}\n.name{font-size:17px;font-weight:650;line-height:1.28;letter-spacing:.05em}\n.code{display:block;margin-top:4px;font:10px/1 var(--mono);letter-spacing:.12em;color:var(--muted)}\n.sep{height:15px;width:1px;background:var(--line);margin:0 6px}\n.content{padding:15px 19px 8px;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}\n.tabbar{gap:7px;margin:1px 0 16px}\n.tabs{display:flex;flex:1;min-width:0;background:var(--field);border-radius:5px;padding:3px;gap:2px}\n.tabs button{font-size:13px;flex:1;color:var(--muted);padding:0 4px;gap:5px;min-height:31px;letter-spacing:.01em;border-radius:3px}\n.tabs svg{width:15px;height:15px}\n.tabs button:not(:disabled):hover{color:var(--ink)}\n.tabs [aria-pressed=true],.tabs [aria-pressed=true]:not(:disabled):hover{background:var(--solid);color:var(--on);font-weight:600}\n.tabs [aria-pressed=true]::after{content:\"\";position:absolute;bottom:0;left:7px;width:15px;height:2px;background:var(--accent)}\n.tabs button.muted:not([aria-pressed=true]){opacity:.72}\n#lv-visible{color:var(--ink);background:var(--field);min-height:36px;width:36px}\n#lv-visible[aria-pressed=false]{color:var(--muted)}\n#lv-visible:hover{background:var(--hover)}\n.caption{display:flex;align-items:center;justify-content:space-between;font-size:13px;margin:0 0 7px}\n.caption button{font-size:12px;color:var(--ink);min-height:25px;padding:0 4px}\n.xy{gap:12px;margin-bottom:14px}\n.xy .unit{flex:1;padding:0 9px;gap:3px;height:36px}\n.unit{border:1px solid var(--line);background:var(--field);border-radius:4px;padding:0 8px;height:33px;min-width:0;gap:1px;cursor:text}\n.unit:focus-within{outline:1px solid var(--outline);border-color:var(--outline)}\n.unit .axis,.suffix{color:var(--muted);font:12px/1.2 var(--mono)}\n.axis{margin-right:4px}\ninput[type=number]{font:500 14px/1.25 var(--mono);font-variant-numeric:tabular-nums;\n  border:none;background:none;text-align:right;width:100%;min-width:0;padding:0 3px;outline:none;appearance:textfield}\ninput::-webkit-inner-spin-button,input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}\n.row{justify-content:space-between;margin-top:11px;gap:12px;font-size:13px}\n.row>label:first-child{width:55px;flex-shrink:0}\n.row .unit{width:71px;flex-shrink:0}\n.row input[type=range]{flex:1;min-width:36px;height:30px;width:100%;background:none;cursor:pointer;margin:0;appearance:none}\ninput[type=range]::-webkit-slider-runnable-track{height:3px;background:linear-gradient(to right,var(--accent) 0 var(--pct),var(--line) var(--pct) 100%)}\ninput[type=range]::-webkit-slider-thumb{appearance:none;width:11px;height:15px;border-radius:2px;\n  background:var(--solid);border:1px solid var(--paper);margin-top:-6px}\nfieldset{border:0;padding:0;margin:0;min-width:0}\nfieldset:disabled .row,fieldset:disabled .xy{opacity:.44}\nhr{border:none;height:1px;background:var(--line);margin:17px 0 7px}\n.switch{gap:10px;min-height:35px;cursor:pointer;font-size:13px}\n.switch svg{color:var(--muted);width:16px;height:16px}\n.switch input{margin:0 0 0 auto;width:33px;height:18px;flex:none;position:relative;cursor:pointer;\n  appearance:none;border:1px solid color-mix(in srgb,var(--muted) 55%,transparent);background:var(--field);border-radius:4px}\n.switch input::before{content:\"\";display:block;position:absolute;width:12px;height:12px;left:2px;top:2px;border-radius:2px;background:var(--muted)}\n.switch input:checked{background:var(--solid);border-color:var(--solid)}\n.switch input:checked::before{transform:translateX(15px);background:var(--on)}\n.switch:has(:disabled){opacity:.55;cursor:default}\n.switch input:disabled{cursor:default}\n.hint{border-radius:3px;background:var(--field);color:var(--muted);font-size:12px;\n  padding:9px 11px;margin:12px 0 9px;gap:9px;line-height:1.6;min-height:50px}\n.hint svg{width:16px;height:16px;color:var(--ink)}\n.hint.warning svg{color:var(--outline)}\nfooter{flex:none;border-top:1px solid var(--line);padding:12px 17px;gap:5px}\nfooter button{min-height:34px;font-size:13px}\nfooter #lv-reset{margin-right:auto;color:var(--muted);padding:0 4px}\nfooter #lv-reset svg{width:15px;height:15px}\n#lv-save,#lv-done{background:var(--solid);color:var(--on);font-weight:600;padding:0 18px;margin-left:3px}\n#lv-save:hover,#lv-done:hover{background:color-mix(in srgb,var(--solid) 84%,var(--accent))}\n#lv-save::after,#lv-done::after{content:\"\";position:absolute;width:3px;height:12px;right:0;bottom:6px;background:var(--accent)}\n.target{position:absolute;cursor:move;touch-action:none;outline:1px dashed color-mix(in srgb,var(--outline) 43%,transparent);outline-offset:-1px;\n  border-radius:5px;pointer-events:auto;color:var(--outline);z-index:1;min-width:3px;min-height:3px}\n.target:hover{background:color-mix(in srgb,var(--outline) 3%,transparent);outline-color:var(--outline)}\n.target[data-active]{outline:1.5px solid var(--outline);z-index:2}\n.target[data-active]:focus-visible{box-shadow:0 0 0 3px color-mix(in srgb,var(--outline) 16%,transparent)}\n.handle{position:absolute;display:none;width:24px;height:24px;touch-action:none;align-items:center;justify-content:center;pointer-events:auto}\n.target[data-active] .handle{display:flex}\n.handle::before{content:\"\";box-sizing:border-box;width:10px;height:10px;background:var(--paper);border:1.5px solid var(--outline);border-radius:2.5px}\n.handle:hover::before{background:var(--outline)}\n.handle[data-i=\"0\"],.handle[data-i=\"2\"]{left:-12px}\n.handle[data-i=\"1\"],.handle[data-i=\"3\"]{right:-12px}\n.handle[data-i=\"0\"],.handle[data-i=\"1\"]{top:-12px}\n.handle[data-i=\"2\"],.handle[data-i=\"3\"]{bottom:-12px}\n.handle[data-i=\"0\"],.handle[data-i=\"3\"]{cursor:nwse-resize}\n.handle[data-i=\"1\"],.handle[data-i=\"2\"]{cursor:nesw-resize}\n.target .title{position:absolute;left:0;top:-29px;color:var(--on);background:var(--solid);line-height:21px;\n  padding:0 7px;white-space:nowrap;gap:7px;font-size:11px;border-radius:5px;pointer-events:none;display:none}\n.target[data-active] .title{display:flex}\n.target[data-inside] .title{top:8px;left:8px}\n.target[data-below] .title{top:auto;bottom:-30px}\n.target .title span{opacity:.8;font:11px Consolas,monospace}\n.guide{position:absolute;top:0;height:100%;width:1px;\n  background:repeating-linear-gradient(var(--outline) 0 3px,transparent 3px 7px);opacity:.21;pointer-events:none}\n@media(max-width:380px),(max-height:490px){\n  header{height:53px;padding:0 9px 0 14px}.content{padding:10px 15px 4px}.hint{margin-top:6px}.tabbar{margin-bottom:10px}footer{padding:9px 14px}\n  footer #lv-save{padding:0 10px}.xy{gap:7px}.row{gap:7px}\n  header .title{gap:9px}.mark{padding-right:9px}.mark svg.rhine{width:36px}.name{font-size:15px}.code{font-size:9px}\n}\n@media(max-width:304px){\n  .panel .mark,.panel .sep{display:none}.tabs svg{display:none}\n}\n@media(prefers-reduced-motion:no-preference){.switch input::before{transition:transform .14s ease-out}}\n@media(forced-colors:active){\n  button,.target,.unit,.switch input{border:1px solid ButtonText}\n  .target[data-active],[aria-pressed=true]{outline:2px solid Highlight}\n  .handle::before,.switch input::before{background:ButtonText}\n  .switch input:checked{background:Highlight}.switch input:checked::before{background:HighlightText}\n}\n/* The double ring shares the print's right gutter in wide conversations.\n   In a split pane the smaller tab sits above the native send controls. */\n.trigger{position:absolute;pointer-events:auto;background:color-mix(in srgb,var(--paper) 94%,transparent);\n  border:1px solid var(--line);color:var(--ink);width:37px;min-height:32px;padding:0;border-radius:6px;\n  box-shadow:0 2px 9px #302c2210}\n.trigger svg.rhine{width:24px}\n.trigger::after{content:\"\";position:absolute;right:-1px;bottom:-1px;width:9px;height:6px;\n  border:solid var(--accent);border-width:0 2px 2px 0;border-bottom-right-radius:5px}\n.trigger:is(:hover,:focus-visible,[aria-expanded=true]){color:var(--on);background:var(--solid);border-color:var(--solid)}\n.trigger span{position:absolute;bottom:39px;right:0;padding:6px 10px;border-radius:4px;background:var(--solid);color:var(--on);\n  font-size:12px;white-space:nowrap;pointer-events:none;visibility:hidden}\n.trigger:is(:hover,:focus-visible):not([aria-expanded=true]) span{visibility:visible}\n.trigger[data-small]{width:23px;min-height:37px;border-radius:5px 0 0 5px;border-right:0}\n.trigger[data-small] svg.rhine{width:18px}\n.trigger[data-small]::after{right:0;border-right:0;border-radius:0}\n/* Only this 7px strip moves. Never animate the wallpaper or the message list. */\n.thread-track{position:absolute;overflow:hidden;height:7px;contain:strict;pointer-events:none}\n.thread-ray{position:absolute;left:0;top:0;height:100%;width:clamp(90px,20%,300px);opacity:0}\n.thread-ray::before,.thread-ray::after{content:\"\";position:absolute}\n.thread-ray::before{top:3px;width:100%;height:2px;\n  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--accent) 42%,transparent) 56%,var(--accent))}\n.thread-ray::after{top:1px;left:calc(100% + 4px);width:15px;height:5px;transform:skew(-31deg);\n  background:repeating-linear-gradient(90deg,var(--accent) 0 3px,transparent 3px 6px)}\n.menu::backdrop,:host([data-dark]) .menu::backdrop{background:transparent}\n.menu .dock{right:var(--dock-right,16px);bottom:var(--dock-bottom,58px);\n  width:min(358px,calc(100% - 20px));max-height:calc(100% - 12px - var(--dock-bottom,58px))}\n.menu header{cursor:auto;height:70px}\n.menu header .thread-track{left:0;right:0;bottom:-4px}\n.section-code{display:flex;align-items:center;gap:9px;font:11px var(--mono);letter-spacing:.08em;color:var(--muted);margin-right:10px}\n.section-code::before{content:\"\";display:block;transform:skew(-32deg);width:27px;height:8px;\n  background:repeating-linear-gradient(90deg,var(--accent) 0 3px,transparent 3px 6px)}\n.menu .content{padding:15px 20px 17px}\n.menu .switch,.menu .action{min-height:36px;font-size:14px;gap:10px}\n.menu .switch svg,.menu .action svg{width:17px;height:17px;color:var(--muted)}\n.menu .action{margin:0 -7px;padding:0 7px;width:calc(100% + 14px);justify-content:flex-start}\n.menu kbd{font:12px/1.3 \"Segoe UI\",sans-serif;color:var(--muted);margin-left:auto;letter-spacing:.03em}\n.menu .action svg:last-child{width:13px;color:var(--muted)}\n.menu .action span{margin-left:auto;color:var(--muted);font-size:12px}\n.menu .note,.menu .summary,.menu .saved{color:var(--muted);font-size:12px;line-height:1.55}\n.menu .note{margin:0 0 2px 27px}\n.menu hr{margin:15px 0 11px}\n.menu .caption{font-weight:650;font-size:14px;margin-bottom:5px;min-height:25px;gap:8px;justify-content:flex-start;letter-spacing:.04em}\n.menu .caption::before{content:\"\";width:6px;height:6px;background:var(--olive)}\n.menu .caption button,#lv-switch-preview{margin-left:auto;font-size:12px;gap:4px;font-weight:500;padding:0 5px;min-height:26px}\n.menu .caption button svg,#lv-switch-preview svg{width:13px;fill:currentColor;stroke:none;color:var(--outline)}\n.motion-row{position:relative}\n#lv-switch-preview{position:absolute;right:46px;top:50%;transform:translateY(-50%)}\n.menu .tabs button{font-size:13px;min-height:31px}\n.menu .tone-status{display:inline-flex;align-items:center;gap:6px;margin-left:auto;color:var(--muted);font-size:12px;font-weight:400;letter-spacing:0}\n.tone-status::before{content:\"\";width:9px;height:9px;border-radius:50%;background:var(--accent)}\n:host([data-dark]) .tone-status::before{background:transparent;box-shadow:inset 3px -2px var(--ink)}\n.menu .tones{display:grid;grid-template-columns:1.45fr 1fr 1fr 1.35fr}\n.menu .tones button{padding:0 3px}\n.daylight,.place-editor{margin-top:9px;font-size:12px;color:var(--muted);line-height:1.55}\n.skyline,.place-header,.place-footer{display:flex;gap:6px;align-items:center}\n.skyline strong,.place-header strong{font-size:13px;color:var(--ink);font-weight:600}\n.skyline span{font-variant-numeric:tabular-nums;white-space:pre-wrap}\n.skyline button,.place-editor button{font-size:12px;min-height:27px;padding:0 5px;color:var(--outline)}\n.skyline button,.place-header button:first-of-type,.place-footer button{margin-left:auto}\n.solar-note{margin-top:1px;font-variant-numeric:tabular-nums}\n.place-editor input{width:100%;display:block;margin-top:5px;min-height:32px;padding:5px 8px;\n  border:1px solid var(--line);border-radius:4px;background:var(--paper);color:var(--ink);font-size:13px}\n.place-editor input::placeholder{color:var(--muted)}\n.place-editor input:focus-visible{outline-offset:0}\n.city-list,.place-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 6px;margin:6px 0}\n.city-list,.city-list+.place-error{height:87px;overflow-y:auto;scrollbar-width:thin;align-content:start;margin:6px 0}\n.city-list+.place-error{padding:8px 1px}\n.city-list button{justify-content:space-between;gap:3px;color:var(--ink);padding:0 7px;background:var(--field)}\n.city-list button:focus-visible{outline-offset:-2px}\n.city-list button:hover{background:var(--hover)}\n.city-list small{font-size:11px;color:var(--muted)}\n.place-footer{margin:5px 0 0}\n.place-error{color:var(--outline)}\n.place-editor .locate-device{width:100%;min-height:34px;padding:0 8px;gap:7px;margin:4px 0 2px;\n  justify-content:flex-start;text-align:left;background:var(--field);color:var(--ink);font-size:13px}\n.locate-device svg{width:15px;height:15px;color:var(--outline)}\n.locate-device svg:last-child{width:12px;color:var(--muted)}\n.place-editor .locate-device:hover:not(:disabled){background:var(--hover)}\n.locate-device small{margin-left:auto;font-size:11px;color:var(--muted)}\n.place-editor .locate-device:disabled{opacity:1;cursor:wait}\n.locate-notice:not(:empty){padding:4px 1px;color:var(--muted)}\n.skyline{flex-wrap:wrap}\n@media(max-width:345px){\n  .menu .tones{grid-template-columns:repeat(2,minmax(0,1fr))}\n  .skyline{flex-wrap:wrap}.skyline span{order:3;width:100%}\n  .place-header,.place-footer{flex-wrap:wrap}\n}\n@media(max-width:294px){\n  .city-list,.place-fields{grid-template-columns:minmax(0,1fr)}\n  .locate-device small{display:none}.locate-device svg:last-child{margin-left:auto}\n}\n.menu .summary{margin:8px 1px 0}\n.menu .framing{display:flex;gap:15px;align-items:center;font-size:13px;margin:12px 0 0}\n.menu .framing .tabs button{min-height:26px}\n.menu .landing{margin-top:9px;gap:12px}\n.menu .landing .tabs button{font-size:12px}\n@media(max-width:320px){.menu .landing{display:block}.menu .landing .tabs{margin-top:4px}}\n.menu .frame-hint{font-size:12px;color:var(--muted);margin:6px 0 5px;line-height:1.5}\n.menu .shortcut-info{font-size:12px;line-height:1.5;color:var(--muted);margin:0 0 0 27px}\n.menu .shortcut-info[data-problem]{color:var(--outline)}\n.audio .row{gap:10px;margin:0 0 -3px 27px}\n.audio .row>label{width:auto;color:var(--muted);font-size:12px}\n.audio .number{width:34px;text-align:right;color:var(--ink);font:13px var(--mono)}\n.menu footer{padding:12px 20px}\n.menu .saved{display:flex;align-items:center;gap:8px;font-size:12px}\n.menu .saved::before{content:\"\";width:6px;height:6px;border-radius:50%;background:var(--olive)}\n.menu .warning::before{background:var(--accent)}\n#lv-done{margin-left:auto}\n.toast{position:absolute;right:18px;bottom:63px;max-width:min(336px,calc(100% - 30px));padding:12px 17px;\n  background:var(--paper);color:var(--ink);font-size:13px;border:1px solid var(--line);border-radius:6px;box-shadow:var(--shadow)}\n\n:host{pointer-events:none!important;position:fixed!important;inset:0!important;z-index:2147483000!important}\n.menu .dock{width:min(373px,calc(100% - 20px))}\n.menu .content{overflow:auto;overscroll-behavior:contain;min-height:0}\n.menu header{height:62px;min-height:55px}\n.menu .switch,.menu .action{min-height:33px}\n.menu .frame-hint,.menu .summary{font-size:12px}\n.menu .caption{margin-bottom:4px}\n.menu .framing{margin-top:8px}\n.menu hr{margin-top:10px;margin-bottom:10px}\n.menu .content{padding-top:12px;padding-bottom:12px}\n.menu .audio .row{min-height:24px}\n.menu .note{font-size:11px}\n.usage-box{background:var(--field);border-radius:9px;padding:7px 9px 8px;margin:3px 0 7px;min-width:0}\n.usage-head{display:flex;align-items:center;gap:6px;justify-content:space-between}\n.usage-head .note{margin:0;line-height:1.45;color:var(--muted);overflow-wrap:anywhere}\n.usage-head button{flex:none;border:1px solid var(--line);background:var(--paper);color:var(--ink);min-height:26px;font-size:12px;padding:2px 8px}\n.usage-head button:hover{background:var(--hover)}\n.usage-line{display:grid;grid-template-columns:minmax(0,1fr) 37px 109px;align-items:center;column-gap:4px;font-size:12px;margin-top:6px;line-height:17px}\n.usage-line b{font:600 12px/17px var(--mono);text-align:right}\n.usage-line small{color:var(--muted);font-size:10.5px;text-align:right;font-variant-numeric:tabular-nums}\n.trigger[data-reading] svg.rhine{display:none}\n.trigger .usage-chip{white-space:pre;font:600 11px/12px var(--mono);text-align:center;letter-spacing:-.35px}\n.trigger[data-small] .usage-chip{font-size:9px;letter-spacing:-.5px}\n@media(max-width:360px){.usage-line{grid-template-columns:1fr 38px}.usage-line small{grid-column:1/-1;text-align:left}}\n.art-row{display:flex;align-items:center;gap:5px;margin:0 0 3px 27px}\n.art-row small{font-size:11.5px;color:var(--muted);margin-right:auto}\n.art-row button{font-size:12px;color:var(--ink);min-height:26px;padding:0 7px;border:1px solid var(--line);background:var(--paper);border-radius:5px}\n.art-row button:hover{background:var(--hover)}\n.menu [hidden],.trigger[hidden],.thread-track[hidden]{display:none!important}\n.menu .saved{margin-right:auto}\n.menu .dock button:disabled{cursor:default}\n#lv-done{background:var(--solid);color:var(--on);padding-inline:17px}\n#lv-volume{flex:1;min-width:80px}\n@media(max-height:600px){.menu .dock{bottom:10px;max-height:calc(100% - 20px)}}\n\n.velocity{padding:10px 11px}\n.velocity .speed-line{font-size:13px}\n.velocity .note{color:var(--muted);line-height:1.55;margin:5px 0 0}\n.trigger .speed-chip{font:600 11px/12px var(--mono);letter-spacing:-.5px;text-align:center;white-space:nowrap}\n.trigger .speed-chip:after{content:'t/s';display:block;font-size:9px}\n.trigger[data-small] .speed-chip{font-size:9px;letter-spacing:-.65px}\n.trigger .speed-chip[hidden],.trigger .usage-chip[hidden]{display:none!important}\n.trigger span{max-width:min(345px,90vw);white-space:normal;width:max-content;overflow-wrap:anywhere}\n.dew-speed{font:12px/16px \"Segoe UI\",\"Microsoft YaHei UI\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\n.speed-value{margin-left:auto;font:600 13px/16px Consolas,monospace}\n.speed-unit{font:11px/15px Consolas,monospace}\n.speed-foot{align-items:center;justify-content:space-between;margin-top:3px;opacity:.8;font-size:10.5px}\n.speed-foot svg{width:64px;height:14px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linejoin:round;stroke-linecap:round}\n.dew-speed[data-mode=live] .speed-foot svg{color:#9ba545}\n.dew-speed:not([data-mode=live]) .speed-foot svg{opacity:.45}\n.dew-speed[hidden]{display:none!important}\n.whispers{margin-top:3px}\n.whisper-head{cursor:default}\n#lv-whisper-options{padding:0 5px 0 7px;margin-left:-7px;gap:10px;justify-content:flex-start}\n#lv-whisper-options span{font-size:12px;color:var(--muted)}\n#lv-whisper-options span:empty{display:none}\n#lv-whisper-options::after{content:\"\";width:5px;height:5px;margin:-3px 0 0 -2px;\n  border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}\n#lv-whisper-options[aria-expanded=true]::after{margin-top:3px;transform:rotate(225deg)}\n#lv-whisper-try{margin-left:auto;gap:4px;font-size:12px;padding:0 5px;min-height:26px}\n#lv-whisper-try svg{width:13px;fill:currentColor;stroke:none;color:var(--outline)}\n#lv-whisper-try[data-playing] svg{display:none}\n#lv-whisper-try[data-playing]::before{content:\"\";width:8px;height:8px;background:var(--outline);margin:0 2.5px}\n.whisper-head #lv-whispers{margin-left:0}\n.menu .whispers .framing{margin:3px 0 3px 27px;gap:8px;font-size:12px;color:var(--muted)}\n.menu .whispers .tabs button{padding:0 2px;font:13px var(--mono);font-weight:600}\n.whispers .row{margin-bottom:1px}\n.menu .whispers .whisper-timer{font-size:13px;min-height:30px;margin-left:27px}\n.whisper-times,.whisper-launch{margin:2px 0 8px 27px;display:flex;align-items:center;justify-content:space-between;\n  flex-wrap:wrap;gap:4px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}\n.whisper-times{background:var(--field);padding:7px 9px;border-left:2px solid var(--olive)}\n.whisper-times strong{font:600 13px var(--mono);color:var(--ink)}\n.whisper-launch{margin:4px 0 0 22px}\n#lv-whisper-print{padding:0 5px;min-height:28px;font-size:13px;color:var(--outline)}\n#lv-whisper-print svg{width:14px}\n.whisper-result{font-size:12px}\n.rl09-whisper{position:absolute;pointer-events:none;user-select:none;box-sizing:border-box;\n  transform:translateY(-50%);padding-left:1.25em;line-height:1.58;font-weight:500;letter-spacing:.025em;color:var(--ink)}\n.rl09-whisper::before{content:\"\";position:absolute;left:0;top:.58em;width:.43em;height:.43em;\n  background:var(--olive);border-radius:50%}\n.rl09-whisper>span{display:block}\n.rl09-whisper[data-compact]{transform:none;padding:9px 16px 10px 25px;\n  font-size:13px;box-shadow:var(--shadow);border-radius:6px;border:1px solid var(--line);background:var(--paper)}\n.rl09-whisper[data-compact]::before{top:17px;left:10px}\n#lv-whisper-retry{pointer-events:auto;margin:4px 0 0 -4px;padding:0 5px;min-height:24px;\n  color:var(--outline);font-size:12px;background:var(--field)}\n#lv-whisper-retry svg{width:14px}\n:host .trigger:has(~ .rl09-whisper:not([hidden])) span{visibility:hidden}\n@media(prefers-reduced-motion:no-preference){\n  .rl09-whisper:not([hidden]){animation:lv-whisper-in .24s ease-out}\n  @keyframes lv-whisper-in{from{opacity:0}to{opacity:1}}\n}\n@media(max-width:355px){\n  .menu .whispers .whisper-timer,.whisper-times,.whisper-launch{margin-left:0}\n}\n.whisper-sample{display:flex;align-items:center;gap:6px;margin:6px 0 0 27px;\n  padding:5px 5px 5px 10px;background:var(--field);border-left:2px solid var(--olive);font-size:13px}\n#lv-whisper-next{margin-left:auto;min-height:26px;padding:0 6px;color:var(--outline);font-size:12px}\n@media(max-width:355px){\n  #lv-whisper-options span{display:none}\n  .menu .whispers .framing,.whispers .row,.whisper-sample{margin-left:0}\n  .menu .whispers .framing{display:flex;flex-wrap:wrap;gap:4px}\n  .menu .whispers .tabs{min-width:135px}\n}\n@media(max-width:300px){\n  .menu .whisper-head{gap:4px;flex-wrap:wrap}\n  #lv-whisper-options{gap:5px}\n  #lv-whisper-options svg{display:none}\n}\n\n.rl09-whisper:not([data-compact]){color:#52554a;white-space:nowrap}\n.rl09-whisper[data-night]:not([data-compact]){color:#d8d9d1}\n.rl09-whisper[data-compact]{overflow-wrap:anywhere}\n.whisper-head #lv-whispers{flex:none}\n.whisper-sample #lv-whisper-next{flex:none}";
// Coordinates are CSS-pixel offsets from the native responsive print, not
// absolute screen positions. Screen fitting never rewrites a saved preference.
function leafLayoutModel(){
  const layers=['portrait','logo','meter'];
  const limits={x:[-4096,4096],y:[-4096,4096],size:[40,175],opacity:[5,100]};
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const blank=()=>({x:0,y:0,size:100,opacity:100,show:true});
  const defaults=()=>({v:1,protect:true,pair:true,portrait:blank(),logo:blank(),meter:blank()});
  function read(raw){
    if(!raw || raw.v!==1 || typeof raw.protect!=='boolean' || typeof raw.pair!=='boolean')return null;
    const result=defaults();
    result.protect=raw.protect;result.pair=raw.pair;
    for(const k of layers){
      const value=raw[k];
      if(typeof value?.show!=='boolean')return null;
      for(const [prop,[lo,hi]] of Object.entries(limits)){
        if(!Number.isInteger(value[prop])||value[prop]<lo||value[prop]>hi)return null;
        result[k][prop]=value[prop];
      }
      result[k].show=value.show;
    }
    return result;
  }
  function parse(text){
    if(typeof text!=='string'||text.length>1024)return null;
    try{return read(JSON.parse(text))}catch{return null}
  }
  function fit(key,raw,frame,screen,protect){
    const {w,h}=screen,{cx,cy,width,height}=frame;
    const side=key==='portrait'?'right':'left';
    const l=protect&&side==='right'?screen.rightStart:4;
    const r=protect&&side==='left'?screen.leftEnd:w-4;
    const t=protect?10:5,b=(protect?screen.band:h)-5;
    const limit=protect?Math.floor(100*Math.min((r-l)/Math.max(1,width),(b-t)/Math.max(1,height))):175;
    const cap=clamp(limit,40,175);
    const size=Math.min(raw.size,cap);
    const hw=width*size/200,hh=height*size/200;
    const horizontal=protect?hw:Math.min(18,hw);
    const vertical=protect?hh:Math.min(18,hh);
    function bounds(start,end,center,margin){
      const a=Math.max(-4096,Math.ceil(start+margin-center)),z=Math.min(4096,Math.floor(end-margin-center));
      return a<=z?[a,z]:[0,0];
    }
    const xRange=bounds(l,r,cx,horizontal),yRange=bounds(t,b,cy,vertical);
    const x=clamp(raw.x,...xRange),y=clamp(raw.y,...yRange);
    // Once the gutter can no longer carry a recognizable silhouette or
    // seal, collapse the layer without changing the saved size.
    const minWidth=screen.compact&&key==='portrait'?(screen.bust?35:64):screen.compact&&key==='logo'?28:10;
    const missing=width<minWidth||height<10||h<90||(protect&&limit<40);
    return {key,x,y,size,cap,xRange,yRange,opacity:raw.opacity,show:raw.show,missing,
      limited:!missing&&(x!==raw.x||y!==raw.y||size!==raw.size),
      left:cx+x-hw,top:cy+y-hh,width:2*hw,height:2*hh};
  }
  function solve(value,geometry){
    const result={};
    for(const key of layers)result[key]=fit(key,value[key],geometry[key],geometry,value.protect);
    const {logo,meter}=result;
    if(value.pair && logo.show && meter.show && !logo.missing && !meter.missing &&
       logo.left<meter.left+meter.width && meter.left<logo.left+logo.width){
      const [first,last]=logo.top+logo.height/2<=meter.top+meter.height/2?[logo,meter]:[meter,logo];
      const gap=Math.ceil(first.top+first.height+8-last.top);
      if(gap>0){
        const down=Math.min(gap,last.yRange[1]-last.y);
        const up=Math.min(gap-down,first.y-first.yRange[0]);
        last.y+=down;last.top+=down;first.y-=up;first.top-=up;
        meter.separated=logo.separated=!!(down||up);
      }
    }
    return result;
  }
  // Linking changes only relative motion. Size and opacity always belong to
  // the selected layer. Intersect both bounds to keep the measured gap.
  function axes(state,fitted,key){
    const a=fitted[key],other=key==='meter'?'logo':'meter';
    const pair=state.pair && key!=='portrait' && a.show && fitted[other].show && !a.missing && !fitted[other].missing;
    const keys=pair?[key,other]:[key];
    const range=axis=>{
      const min=Math.max(...keys.map(k=>fitted[k][axis+'Range'][0]-fitted[k][axis]));
      const max=Math.min(...keys.map(k=>fitted[k][axis+'Range'][1]-fitted[k][axis]));
      return [a[axis]+min,a[axis]+max];
    };
    return {keys,x:range('x'),y:range('y'),size:[40,a.cap],opacity:[5,100]};
  }
  function edit(state,fitted,key,patch){
    const next=read(state),ranges=axes(state,fitted,key),a=fitted[key];
    for(const prop of Object.keys(limits)){
      if(!Number.isFinite(patch[prop]))continue;
      const value=clamp(Math.round(patch[prop]),...ranges[prop]);
      if(prop==='x'||prop==='y'){
        for(const k of ranges.keys)next[k][prop]=fitted[k][prop]+value-a[prop];
      }else next[key][prop]=value;
    }
    return next;
  }
  return {layers,defaults,read,parse,solve,axes,edit,clamp};
}
// Centre-out paths from RhineLabUI assets/marks.js (MIT, see LICENSE-RhineLabUI.txt).
// A shared outline keeps the small settings badge and the reveal in register.
function rhineLoops(){
  return [
    'M158 77C127 48 103 15 70 15C37 15 15 39 15 70S38 128 70 128C103 128 127 96 176 52',
    'M153 73C182 99 208 128 240 128C273 128 295 105 295 73S273 15 240 15C221 15 207 23 192 38'
  ];
}

// Controls stay in a separate tree so host CSS, menu shortcuts and focus traps
// never see a new app composer, menu or message.
function leafLayoutUI(host,css){
  const root=host.attachShadow({mode:'open'});
  if(typeof CSSStyleSheet==='function' && 'adoptedStyleSheets' in root){
    const sheet=new CSSStyleSheet();sheet.replaceSync(css);root.adoptedStyleSheets=[sheet];
  }else{
    const style=document.createElement('style');style.textContent=css;root.append(style);
  }
  const icons={
    locate:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    tune:'M3 6h7m4 0h7M3 12h2m4 0h12M3 18h12m4 0h2 M14 6a2 2 0 1 0-4 0 2 2 0 1 0 4 0M9 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0M19 18a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
    switch:'M3 6h10m-3-3 3 3-3 3M21 18H11m3-3-3 3 3 3M3 12h4m10 0h4',
    play:'M7 4.5v15l12-7.5z',
    next:'m9 5 7 7-7 7',
    shortcut:'M13 4h7v7m0-7L10 14m0-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    ripple:'M4 13c-3 1.5-2 5 8 5s11-3.5 8-5M8 12c-3 1.6 0 3 4 3s7-1.4 4-3M12 3c-.8 1.3-2.3 3.1-2.3 4.6a2.3 2.3 0 0 0 4.6 0C14.3 6.1 12.8 4.3 12 3Z',
    speaker:'M3 9h4l5-4v14l-5-4H3ZM16 9a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12',
    silent:'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5',
    focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    undo:'M4 10h10a6 6 0 0 1 0 12H9M8 5l-5 5 5 5',
    redo:'M20 10H10a6 6 0 0 0 0 12h5M16 5l5 5-5 5',
    portrait:'M9 3H4v5m11-5h5v5M4 16v5h5m6 0h5v-5M8 17c1-4 7-4 8 0m-1-8a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    logo:'M11.9 12.1c-3-3-4.3-5-6.1-5a4.9 4.9 0 0 0 0 9.8c1.8 0 3.1-1.8 6.1-4.8 3.2-3.2 4.4-5 6.3-5a4.9 4.9 0 0 1 0 9.8c-1.9 0-3.1-1.8-6.3-4.8Z',
    speed:'M3 17h3l3-10 4 13 4-16 2 9h3',
    meter:'M5 19v-5m7 5V5m7 14V9',
    close:'M5.5 5.5l13 13m-13 0 13-13',
    show:'M2 12Q5.5 5 12 5t10 7q-3.5 7-10 7T2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    hide:'m3 3 18 18M5.8 6.8Q3.4 8.3 2 12q3.5 7 10 7c1.6 0 3-.3 4.2-.9M10 5.1C15.8 4 20 8 22 12q-.9 2-2.5 3.5M9 9a4 4 0 0 0 6 6',
    pair:'M14 10a4.5 4.5 0 0 0-6.4.1L4 13.7a4.6 4.6 0 0 0 6.5 6.5l2.3-2.3M10 14a4.5 4.5 0 0 0 6.4-.1l3.6-3.6a4.6 4.6 0 0 0-6.5-6.5l-2.3 2.3',
    protect:'M4 5 12 2l8 3v5c0 6-3 9-8 12-5-3-8-6-8-12ZM8 12l3 3 5-6',
    info:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5m0-9v.5',
    reset:'M3 11A9 9 0 1 1 5 18M3 4v7h7'
  };
  function el(tag,parent,cls='',text=''){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    parent.append(n);return n;
  }
  function icon(parent,k){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('aria-hidden','true');
    if(k==='rhine'){
      svg.setAttribute('viewBox','-2 -2 314 147');svg.setAttribute('class','rhine');
      path.setAttribute('d',rhineLoops().join(' '));path.setAttribute('stroke-width','26');
      const signs=document.createElementNS(svg.namespaceURI,'path');
      signs.setAttribute('d','M45 71H95M70 46V96M216 71H265');
      signs.setAttribute('stroke-width','16');
      svg.append(path,signs);
    }else{
      svg.setAttribute('viewBox','0 0 24 24');path.setAttribute('d',icons[k]);svg.append(path);
    }
    parent.append(svg);return path;
  }
  function heading(head,name,id){
    const title=el('div',head,'title');
    icon(el('span',title,'mark'),'rhine');
    const copy=el('div',title,'name');
    el('div',copy,'',name).id=id;
    el('span',copy,'code','RHINE LAB  /  ECO').setAttribute('aria-hidden','true');
    return title;
  }
  function button(parent,id,title,symbol='',show=false){
    const b=el('button',parent,symbol&&!show?'ico':'');b.id='lv-'+id;b.type='button';
    b.setAttribute('aria-label',title);
    if(symbol)icon(b,symbol);
    if(!symbol||show)b.append(title);else b.title=title;
    return b;
  }
  const trigger=button(root,'trigger','晨露设置','rhine');trigger.className='trigger';
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.removeAttribute('title');el('span',trigger,'','晨露设置');
  const dialog=el('dialog',root);
  dialog.setAttribute('aria-labelledby','title');
  const guide=[el('div',dialog,'guide'),el('div',dialog,'guide')];
  const titles={portrait:'档案',logo:'标志',meter:'读数'};
  const frames={},tabs={};
  for(const [k,title] of Object.entries(titles)){
    const n=frames[k]=el('div',dialog,'target');n.dataset.key=k;
    n.tabIndex=0;n.setAttribute('role','button');n.setAttribute('aria-label','移动'+title+'，方向键微调，按住 Shift 每次移动 10 像素');
    const label=el('div',n,'title',title);el('span',label);
    for(let i=0;i<4;i++)el('div',n,'handle').dataset.i=i;
  }
  const panel=el('div',dialog,'panel');
  const header=el('header',panel);
  heading(header,'窗口布局','title').title='拖动标题可移动面板';
  button(header,'undo','撤销 · Ctrl + Z','undo');
  button(header,'redo','重做 · Ctrl + Shift + Z','redo');
  el('span',header,'sep');
  button(header,'close','取消调整 · Esc','close');
  const content=el('div',panel,'content');
  const bar=el('div',content,'tabbar');
  const group=el('div',bar,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','选择图层');
  for(const [k,t] of Object.entries(titles))tabs[k]=button(group,'tab-'+k,t,k,true);
  const visible=button(bar,'visible','显示图层','show');
  const field=el('fieldset',content);field.setAttribute('aria-label','当前图层');
  const cap=el('div',field,'caption','位置偏移');
  button(cap,'center','位置归零');
  const xy=el('div',field,'xy');
  const numbers={},sliders={};
  function unit(parent,key,label,axis=''){
    const box=el('label',parent,'unit');
    if(axis)el('span',box,'axis',axis);
    const input=numbers[key]=el('input',box);
    input.id='lv-'+key;input.type='number';input.step='1';input.autocomplete='off';
    input.setAttribute('aria-label',label);input.dataset.prop=key;
    el('span',box,'suffix',axis?'px':'%');
  }
  unit(xy,'x','水平偏移','X');unit(xy,'y','垂直偏移','Y');
  for(const [k,t] of [['size','大小'],['opacity','不透明度']]){
    const row=el('div',field,'row');
    const label=el('label',row,'',t);
    const slider=sliders[k]=el('input',row);slider.type='range';slider.id='lv-'+k+'-slider';
    slider.dataset.prop=k;slider.step='1';label.htmlFor=slider.id;
    unit(row,k,t+'百分比');
  }
  el('hr',content);
  for(const [k,t] of [['pair','标志与读数一起移动'],['protect','保护正文区域']]){
    const row=el('label',content,'switch');icon(row,k);row.append(t);
    const check=el('input',row);check.type='checkbox';check.id='lv-'+k;check.setAttribute('role','switch');
  }
  const hint=el('div',content,'hint');hint.setAttribute('role','status');icon(hint,'info');
  const help=el('span',hint);
  // Keep the choice beside Save, outside the scrollable layout fields.
  const conflict=el('div',panel,'layout-conflict');
  conflict.hidden=true;
  conflict.style.cssText='flex:none;padding:8px 16px;background:var(--field);font-size:12px;line-height:1.5';
  el('div',conflict,'','另一窗口更新了布局。取消可采用新布局。').setAttribute('role','status');
  const overwriteLabel=el('label',conflict,'switch','允许用我的调整覆盖新布局');
  const overwrite=el('input',overwriteLabel);
  overwrite.type='checkbox';overwrite.id='lv-overwrite-layout';
  const footer=el('footer',panel);
  button(footer,'reset','恢复默认','reset',true);
  button(footer,'cancel','取消');button(footer,'save','保存布局');
  const get=id=>root.getElementById('lv-'+id);
  function eye(show){
    visible.querySelector('path').setAttribute('d',icons[show?'show':'hide']);
    visible.setAttribute('aria-pressed',String(show));
    visible.title=show?'隐藏这一层':'显示这一层';
  }
  return {root,get,trigger,panel,header,conflict,overwrite,field,numbers,sliders,hint,help,frames,tabs,guide,dialog,eye,el,icon,button,icons,heading};
}
function dewEditor(ui,host,options){
  const model=leafLayoutModel(),{clamp}=model
  const {root,get,dialog,trigger,header,panel,field,frames,tabs,numbers,sliders}=ui
  const px=n=>n+'px'
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const bounds=(n,x,y)=>{n.style.left=px(Math.round(x));n.style.top=px(Math.round(y))}
  const setPressed=(node,on)=>node.setAttribute('aria-pressed',String(on))
  let saved=model.read(options.current())||model.defaults(),live=saved,geo,fit,selected='portrait'
  let focusBefore=null,placing=null,moving=null,editing=null,external=false,undo=[],redo=[]
  function positionPanel(){
    const gap=10,W=panel.offsetWidth,H=panel.offsetHeight
    const x=placing?.x??(geo.left+(geo.w*geo.scale-W)/2)
    const y=placing?.y??(geo.top+(geo.h*geo.scale-H)/2)
    bounds(panel,clamp(x,gap,Math.max(gap,innerWidth-W-gap)),clamp(y,gap,Math.max(gap,innerHeight-H-gap)))
  }
    function hint(text,warn=false){
    ui.hint.classList.toggle('warning',warn);
    if(ui.help.textContent!==text)ui.help.textContent=text;
  }
  let paused=false
  function syncConflict(){
    ui.conflict.hidden=!external||paused
    get('save').disabled=paused||external&&!ui.overwrite.checked
  }
  ui.overwrite.onchange=syncConflict
  function pause(){
    if(paused||!dialog.open)return
    paused=true
    ui.overwrite.checked=false
    syncConflict()
    if(moving?.key){
      remember(moving.before)
      moving=null
    }
    commitEdit()
    for(const node of [...Object.values(frames),...ui.guide])node.hidden=true
    for(const node of panel.querySelectorAll('input,button')){
      if(node!==get('cancel')&&node!==get('close'))node.disabled=true
    }
    hint('壁纸已关闭，布局调整已暂停。重新开启壁纸后可以继续，取消将放弃本次调整。',true)
    ui.hint.scrollIntoView({block:'nearest'})
    get('cancel').focus({preventScroll:true})
  }
  function resume(){
    if(!paused)return
    paused=false
    // renderTools restores layer-specific limits on the next fitted frame.
    for(const node of panel.querySelectorAll('input,button'))node.disabled=false
  }
  function renderTools(){
    if(paused)return
    const active=fit[selected],ranges=model.axes(live,fit,selected);
    const {scale,left,top,w,h}=geo;
    for(const [i,line] of ui.guide.entries()){
      line.hidden=!live.protect||geo.leftEnd<30;
      bounds(line,left+(i?geo.rightStart:geo.leftEnd)*scale,top);
      line.style.height=px(h*scale);
    }
    for(const k of model.layers){
      const box=fit[k],n=frames[k],focus=k===selected;
      const on=box.show&&!box.missing;
      n.hidden=!on;
      if(on){
        // Keep the resize handles clear of both remaining percentages.
        const pad=k==='meter'?7:0;
        const x=Math.round(left+scale*box.left-pad),inside=top+scale*box.top<32;
        bounds(n,x,top+scale*box.top-pad);
        n.style.width=px(box.width*scale+2*pad);n.style.height=px(box.height*scale+2*pad);
        n.toggleAttribute('data-active',focus);
        n.toggleAttribute('data-inside',inside);
        n.toggleAttribute('data-below',k==='meter'&&box.top>=fit.logo.top&&
          top+scale*(box.top+box.height)+pad+32<innerHeight);
        // In translateX, 100% is the label's own width, including the digits.
        const title=n.querySelector('.title'),anchor=x+(inside?8:0);
        title.querySelector('span').textContent=box.size+'%';
        title.style.transform='translateX(clamp('+px(4-anchor)+',0px,calc('+px(innerWidth-4-anchor)+' - 100%)))';
        setPressed(n,focus);
      }
      setPressed(tabs[k],focus);
      tabs[k].classList.toggle('muted',!on);
    }
    ui.eye(active.show);
    field.disabled=active.missing||!active.show;
    get('visible').disabled=active.missing;
    get('pair').checked=live.pair;
    get('pair').disabled=fit.meter.missing||fit.logo.missing||!fit.logo.show||!fit.meter.show;
    get('protect').checked=live.protect;
    get('center').disabled=!active.x&&!active.y;
    get('undo').disabled=!undo.length;
    get('redo').disabled=!redo.length;
    for(const [prop,input] of Object.entries(numbers)){
      const [min,max]=ranges[prop];
      const value=active.missing?live[selected][prop]:active[prop];
      input.min=min;input.max=max;
      if(root.activeElement!==input||!editing)input.value=value;
      const slider=sliders[prop];
      if(slider){
        slider.min=min;slider.max=max;slider.value=value;
        slider.style.setProperty('--pct',(max>min?(value-min)*100/(max-min):0)+'%');
      }
    }
    syncConflict();
    if(selected==='meter'&&!geo.meter.width){
      hint('请开启剩余读数、输出速度或前台计时，并为左侧留出空间。',true);
    }else if(active.missing)hint('这里留给装饰的空间不够。试试放宽窗口，或收起侧栏。',true);
    else if(!active.show)hint('这一层已隐藏。点右上方的眼睛图标可重新显示。');
    else if(!live.protect)hint('正文保护已关闭。装饰可以移到文字下方，点“位置归零”可移回原处。',true);
    else if(active.limited)hint('已按窗口可用空间调整位置或大小。拉宽窗口可腾出更多空间。');
    else if(active.separated)hint('已为标志和读数留出间隔。取消一起移动后，可以单独排列。');
    else if(selected!=='portrait'&&ranges.keys.length===2)hint('移动时两层保持间距。调节大小或不透明度只影响选中的一层。');
    else hint('拖动图框或拉动四角。选中后可用方向键微调，按住 Shift 一次移动 10 像素。');
    positionPanel();
  }

  function fitPrint(area){
    geo=area
    fit=model.solve(live,geo)
    if(dialog.open){
      if(options.enabled())resume()
      renderTools()
    }
    return fit
  }
  function paint(){options.refresh()}
  function available(){return !!geo&&options.available()}
  function enable(){
    if(dialog.open||!available())return
    options.before()
    live=saved;focusBefore=root.activeElement||document.activeElement;placing=null
    undo=[];redo=[];moving=null;editing=null;external=false
    ui.overwrite.checked=false;syncConflict()
    host.setAttribute('data-editing','')
    trigger.hidden=true;dialog.showModal();paint()
    tabs[selected].focus({preventScroll:true})
  }
  function close(save){
    if(!dialog.open||save&&(paused||external&&!ui.overwrite.checked))return
    resume()
    if(save){commitEdit();saved=model.read(live)}else live=saved
    moving=null;editing=null;external=false
    dialog.close();host.removeAttribute('data-editing');trigger.hidden=false
    paint()
    if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})
    if(save)options.commit(saved)
  }
    function remember(prev){
    if(same(prev,live))return;
    undo.push(prev);if(undo.length>50)undo.shift();redo=[];
  }
  function commitEdit(){
    if(!editing)return;
    remember(editing.before);editing=null;
    if(dialog.open)renderTools();
  }
  function replace(next){
    const prev=live;live=next;remember(prev);paint();
  }
  function rewind(forward){
    commitEdit();
    const source=forward?redo:undo,target=forward?undo:redo;
    if(!source.length)return;
    target.push(live);live=source.pop();paint();
  }
  function choose(key){
    commitEdit();selected=key;paint();
  }
  for(const k of model.layers){
    tabs[k].onclick=()=>{choose(k);if(!frames[k].hidden)frames[k].focus({preventScroll:true})};
  }
  function nudge(dx,dy){
    const a=fit[selected];
    if(a.missing||!a.show)return;
    const change={};if(dx)change.x=a.x+dx;if(dy)change.y=a.y+dy;
    replace(model.edit(live,fit,selected,change));
    warnIfLimited(change);
  }
  function warnIfLimited(change){
    const bounds=model.axes(live,fit,selected);
    if(!Object.entries(change).some(([name,n])=>Math.round(n)<bounds[name][0]||Math.round(n)>bounds[name][1]))return;
    if(live.protect&&change.opacity===undefined&&!(change.size<40)){
      hint('已到正文保护线或窗口边缘。可先缩小图层，或关闭正文保护。',true);
    }else hint('到达可调范围的边界了。',true);
  }
  function beginMove(event,key){
    if(moving||event.button!==0||!event.isPrimary)return;
    if(!key && event.target.closest('button'))return;
    event.preventDefault();
    commitEdit();
    const target=key?frames[key]:header;
    if(key){choose(key);target.focus({preventScroll:true})}
    const pin=event.target.closest('.handle');
    const pr=panel.getBoundingClientRect();
    moving={key,target,before:live,fitted:fit,pointer:event.pointerId,sx:event.clientX,sy:event.clientY,
      panel:{x:pr.left,y:pr.top},corner:pin?Number(pin.dataset.i):null,scale:geo.scale||1};
    target.setPointerCapture(event.pointerId);
  }
  function drag(event){
    const m=moving;
    if(!m||event.pointerId!==m.pointer)return;
    const x=event.clientX-m.sx,y=event.clientY-m.sy;
    if(!m.key){placing={x:m.panel.x+x,y:m.panel.y+y};positionPanel();return}
    const a=m.fitted[m.key],dx=x/m.scale,dy=y/m.scale;
    const snap=n=>!event.altKey&&Math.abs(n)<3?0:n;
    const change={};
    if(m.corner===null){
      if(Math.abs(dx)>.5)change.x=snap(a.x+dx);
      if(Math.abs(dy)>.5)change.y=snap(a.y+dy);
    }else{
      // Project pointer motion onto the diagonal. The opposite axes always
      // scale by the same factor, including on a scaled workbench preview.
      const u=a.width*(m.corner%2?1:-1)/2,v=a.height*(m.corner>1?1:-1)/2;
      const next=a.size*(1+(dx*u+dy*v)/(u*u+v*v));
      change.size=!event.altKey&&Math.abs(next-100)<2?100:next;
    }
    live=model.edit(m.before,m.fitted,m.key,change);paint();
    warnIfLimited(change);
  }
  function endMove(event,cancel=false){
    if(!moving||event.pointerId!==moving.pointer)return;
    const m=moving;moving=null;
    if(m.key){
      if(cancel)live=m.before;else remember(m.before);
    }else if(cancel)placing=m.panel;
    if(m.target.hasPointerCapture(m.pointer))m.target.releasePointerCapture(m.pointer);
    paint();
  }
  header.onpointerdown=e=>beginMove(e,null);
  for(const k of model.layers)frames[k].onpointerdown=e=>beginMove(e,k);
  dialog.onpointermove=drag;
  dialog.onpointerup=e=>endMove(e);
  dialog.onpointercancel=e=>endMove(e,true);
  dialog.onlostpointercapture=e=>endMove(e,true);
  for(const input of [...Object.values(numbers),...Object.values(sliders)]){
    const k=input.dataset.prop;
    input.oninput=()=>{
      if(!editing)editing={before:live,fit,key:selected};
      if(!Number.isFinite(input.valueAsNumber)){live=editing.before;paint();return}
      live=model.edit(editing.before,editing.fit,editing.key,{[k]:input.valueAsNumber});
      paint();
      warnIfLimited({[k]:input.valueAsNumber});
    };
    input.onchange=commitEdit;
    input.onblur=commitEdit;
    if(input.type==='number')input.onfocus=()=>input.select();
  }
  get('undo').onclick=()=>rewind(false);get('redo').onclick=()=>rewind(true);
  get('center').onclick=()=>replace(model.edit(live,fit,selected,{x:0,y:0}));
  get('visible').onclick=()=>{
    const value=model.read(live);value[selected].show=!value[selected].show;replace(value);
  };
  for(const k of ['pair','protect'])get(k).onchange=()=>replace({...live,[k]:get(k).checked});
  get('reset').onclick=()=>replace(model.defaults());
  get('save').onclick=()=>close(true);
  get('cancel').onclick=get('close').onclick=()=>close(false);
  dialog.oncancel=e=>{e.preventDefault();close(false)};
  function keys(e){
    if(e.isComposing||e.defaultPrevented)return;
    const cmd=e.ctrlKey||e.metaKey,ctrlL=e.ctrlKey&&e.altKey&&!e.shiftKey&&e.code==='KeyL';
    if(!dialog.open){
      if(!ctrlL||e.repeat||!available()||document.querySelector('dialog[open]'))return;
      e.preventDefault();e.stopImmediatePropagation();enable();return;
    }
    const input=root.activeElement?.tagName==='INPUT'?root.activeElement:null;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};
    if(e.key==='Escape'||ctrlL){
      if(!e.repeat)close(false);
    }else if(paused)return;
    else if(cmd&&e.key==='Enter')close(true);
    else if(cmd&&['KeyZ','KeyY'].includes(e.code)&&!(editing&&input?.type==='number')){
      rewind(e.shiftKey||e.code==='KeyY');
    }else if(input?.type==='number'&&e.key==='Enter'){
      commitEdit();input.blur();
    }else if((root.activeElement===tabs[selected]||root.activeElement?.classList.contains('target'))&&
        Object.hasOwn(arrows,e.key)&&!cmd&&!e.altKey){
      if(root.activeElement?.classList.contains('target'))choose(root.activeElement.dataset.key);
      const [x,y]=arrows[e.key],n=e.shiftKey?10:1;nudge(x*n,y*n);
    }else if((e.key===' '||e.key==='Enter')&&root.activeElement?.classList.contains('target')){
      choose(root.activeElement.dataset.key);
    }else{
      // Keep native Tab, number, slider and button handling inside the editor.
      // Host keyboard shortcuts must not act on the conversation underneath.
      return;
    }
    e.preventDefault();e.stopImmediatePropagation();
  }
  dialog.addEventListener('keydown',e=>e.stopPropagation());

  return {fit:fitPrint,enable,keys,close,pause,open:()=>dialog.open,
    update:next=>{
      const value=model.read(next)||model.defaults()
      if(same(saved,value))return
      const pristine=!editing&&!moving?.key&&same(live,saved)
      saved=value
      ui.overwrite.checked=false
      if(!dialog.open||pristine){
        live=value;undo=[];redo=[];external=false
      }else external=!same(live,saved)
      syncConflict()
      paint()
    }}
}
function dewHostPrompt(){
  return [...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"],input[type="password"],[data-testid*="sign-in"],[data-testid*="login"]')].some(n=>n.clientWidth&&n.clientHeight&&getComputedStyle(n).visibility!=='hidden')
}
function dewWorkspace(ui,host,menu,opts){
  const {root,trigger,el}=ui
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const events=new AbortController()
  const on=(o,k,f,capture=true)=>o.addEventListener(k,f,{capture,signal:events.signal})
  const track=el('div',root,'thread-track')
  track.id='lv-switch-track'
  track.setAttribute('aria-hidden','true')
  const ray=el('div',track,'thread-ray')
  const local=el('div',menu.querySelector('header'),'thread-track')
  const localRay=el('div',local,'thread-ray')
  const titleSelector='[data-testid="home-greeting"]'
  let pane,editor,drop,title,prevKey,active,suspended,frame=0,gesture=false,pending=0,switchTimer=0,landing=0
  const visible=n=>n&&n.clientWidth>0&&n.clientHeight>0
  const controller=()=>globalThis[Symbol.for('rhine.dew.v1')]
  const allowed=()=>!reduced.matches&&!opts.quiet()&&!document.hidden&&!controller()?.status().active
  function motion(sample=false){
    if(!allowed()||(!sample&&!opts.current().switchMotion))return false
    const line=sample&&menu.open?localRay:ray
    const distance=line.parentElement.clientWidth
    if(distance<20)return false
    active?.cancel()
    const shift=line.clientWidth+25
    active=line.animate([{transform:'translateX(-'+shift+'px)',opacity:0},
      {opacity:.95,offset:.14},{opacity:.87,offset:.78},{transform:'translateX('+distance+'px)',opacity:0}],
      {duration:560,easing:'cubic-bezier(.34,.05,.35,1)'})
    return true
  }
  function sync(){
    const next=[...document.querySelectorAll('[data-main-content-body] .surface-composer')].find(visible)
    const section=next?.closest('[data-main-content-body]')
    if(!section||section.matches('[data-has-browser-hole="true"]')){
      trigger.hidden=true;track.hidden=true;opts.anchor(null)
      // When AGY embeds its browser, don't lose the notification that the
      // normal workspace is back. Limit the watch to that pane.
      const paused=section||document.querySelector('[data-main-content-body][data-has-browser-hole="true"]')
      if(pane||suspended!==paused){
        ro.disconnect();watcher.disconnect();pane=editor=drop=title=null
        suspended=paused
        if(paused)watcher.observe(paused,{attributes:true,attributeFilter:['data-has-browser-hole'],childList:true})
        opts.refresh()
      }
      return
    }
    const currentDrop=next.closest('[data-chat-drop-id]')||section.querySelector('[data-chat-drop-id]')
    const currentTitle=section.querySelector(titleSelector)
    // Navigation detection is entirely in memory. Neither the key nor any message leaves the page.
    const nowKey=currentDrop?.getAttribute('data-chat-drop-id')
    const swapped=(drop&&currentDrop&&drop!==currentDrop)||(nowKey&&prevKey&&nowKey!==prevKey)||(!!title!==!!currentTitle)
    if(pane&&swapped&&performance.now()<pending){
      pending=0;motion()
    }
    prevKey=nowKey
    if(section!==pane||editor!==next||drop!==currentDrop||title!==currentTitle){
      suspended=null;pane=section;editor=next;drop=currentDrop;title=currentTitle
      ro.disconnect();watcher.disconnect()
      ro.observe(pane);ro.observe(editor)
      if(title)ro.observe(title)
      watcher.observe(pane,{childList:true,attributes:true,attributeFilter:['data-has-browser-hole','style','class']})
      if(drop)watcher.observe(drop,{childList:true,attributes:true,attributeFilter:['data-chat-drop-id']})
      watcher.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-ag-theme-mode']})
      opts.refresh()
    }
    const rect=pane.getBoundingClientRect(),box=editor.getBoundingClientRect()
    const color=getComputedStyle(pane).backgroundColor.match(/[\d.]+/g)
    const dark=color&&color[3]!=='0'?(.21*color[0]+.72*color[1]+.07*color[2]<128):document.documentElement.matches('.dark,[data-ag-theme-mode="dark"]')
    opts.tone(dark)
    const side=Math.max(0,innerWidth-rect.right),bottom=Math.max(0,innerHeight-rect.bottom)
    const tight=rect.right-box.right<66
    trigger.hidden=ui.dialog.open||rect.width<180||rect.height<125
    trigger.toggleAttribute('data-small',tight)
    trigger.style.right=Math.round(side+(tight?0:18))+'px'
    let edge=tight?Math.min(box.top-9,rect.bottom-56):rect.bottom-17
    if(tight){
      const greeting=title?.getBoundingClientRect()
      if(greeting?.height&&greeting.right>rect.right-27&&greeting.top<edge&&greeting.bottom>edge-41)
        edge=greeting.top-7
      if(edge<rect.top+42)trigger.hidden=true
    }
    trigger.style.bottom=Math.round(innerHeight-edge)+'px'
    opts.anchor(trigger.hidden?null:rect,edge,Math.round(side+(tight?0:18)),tight,box)
    menu.style.setProperty('--dock-right',Math.max(10,Math.min(side+18,innerWidth-380))+'px')
    menu.style.setProperty('--dock-bottom',Math.max(10,Math.min(bottom+56,innerHeight-705))+'px')
    track.hidden=false
    Object.assign(track.style,{left:rect.left+'px',top:Math.max(0,rect.top-3)+'px',width:rect.width+'px'})
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync()})}
  const ro=new ResizeObserver(schedule),watcher=new MutationObserver(schedule)
  function navigated(e){
    if(!e.target?.closest?.('[data-testid="conversation-list-sidebar"],[data-testid="new-conversation-button"]'))return
    pending=performance.now()+1300
    clearTimeout(switchTimer)
    let n=0
    const check=()=>{sync();if(performance.now()<pending&&++n<8)switchTimer=setTimeout(check,146)}
    switchTimer=setTimeout(check,48)
  }
  // Only run for the first actual startup window, never a preview or refocus.
  function newChat(){
    if(opts.current().landing!=='new'||gesture||landing)return
    let tries=0
    const check=()=>{
      if(gesture||document.hidden||opts.current().landing!=='new'||menu.open||ui.dialog.open)return
      if(!pane?.isConnected||!editor?.isConnected){
        if(++tries<15){sync();landing=setTimeout(check,200)}
        return
      }
      if(pane.querySelector(titleSelector)||dewHostPrompt())return
      const fields=editor.querySelectorAll('[contenteditable="true"]')
      if(fields.length!==1||editor.querySelector('textarea')?.value?.trim())return
      const field=fields[0]
      if(!field||field.textContent.trim().length||editor.querySelector('img,video,audio,[data-attachment-id],[data-testid*="attachment"],[data-testid*="upload-preview"],[data-mention-id]'))return
      const buttons=[...document.querySelectorAll('[data-testid="new-conversation-button"]')].filter(n=>
        visible(n)&&!n.matches(':disabled')&&!n.closest('[inert],[hidden],[aria-hidden="true"],[aria-disabled="true"]')&&
        n.checkVisibility({visibilityProperty:true,opacityProperty:true})&&getComputedStyle(n).pointerEvents!=='none')
      if(buttons.length===1&&!gesture)buttons[0].click()
    }
    landing=setTimeout(check,1100)
  }
  function interacted(e){if(e.isTrusted)gesture=true}
  for(const name of ['pointerdown','keydown','beforeinput','paste','drop'])on(window,name,interacted)
  on(window,'click',navigated)
  on(window,'resize',schedule)
  on(window,'focus',schedule)
  on(document,'visibilitychange',()=>{if(document.hidden)active?.cancel();else schedule()})
  on(reduced,'change',()=>{if(reduced.matches)active?.cancel()})
  return {sync,motion,newChat,reduced,cancel:()=>active?.cancel(),dispose(){
    events.abort();ro.disconnect();watcher.disconnect();active?.cancel()
    clearTimeout(switchTimer);clearTimeout(landing);cancelAnimationFrame(frame)
  }}
}
// LeafVein studio/leaf-usage.js d35922c, MIT. See LICENSE-LeafVein.txt.
// The live estimate covers visible output only. Short Han words can be one
// token, while uncommon ideographs often span two. Use bounded lookahead;
// for a join across updates only the last incomplete word can change.
let leafHanWords;
function leafTokenWeight(text,edge={}){
  if(!text||text.length>16384){
    edge.tail='';edge.kind='';edge.run=0;
    return 0;
  }
  let count=0,kind=edge.kind||'',run=edge.run||0;
  if(edge.tail){
    if(/^[\u4e00-\u9fff]/.test(text)){
      count=-leafTokenWeight(edge.tail);
      text=edge.tail+text;
    }
    edge.tail='';
  }
  for(let i=0;i<text.length;){
    const c=text.codePointAt(i);
    if(c>=128&&kind==='space')count+=.6;
    if(c>=0x4e00&&c<=0x9fff){
      kind='han';
      const words=leafHanWords??=leafHanVocabulary();
      // Start at a word boundary, retaining at most three Han characters
      // in memory. No transcript or prefix scan for each new chunk.
      if(!edge.tail&&text.length-i<=3&&/^[\u4e00-\u9fff]+$/.test(text.slice(i)))edge.tail=text.slice(i);
      let end=Math.min(text.length,i+4);
      while(end>i+1&&!words.has(text.slice(i,end)))end--;
      count+=end>i+1||words.has(text[i])?1:2;
      i=end;
      continue;
    }
    // Estimate Latin words, camelCase, digit triples and punctuation runs.
    // Remember only the class and run length across split wire events.
    if(c>=128){
      count+=c>=0x1f000 ? 1.9 : c>=0x3000 ? .79 : .48;
      kind='other';
    }else if(c>=48&&c<=57){
      run=kind==='digit'?run+1:1;
      if(run%3===1)count+=kind==='space'?2:1;
      kind='digit';
    }else if(c>=65&&c<=90||c>=97&&c<=122){
      const next=c<=90?'upper':'lower';
      if(kind==='upper'||kind==='lower'&&next==='lower'){
        run++;
        count+=run>10 ? .25 : run>5 ? .075 : 0;
      }else{
        run=1;
        count+=kind==='join' ? .45 : kind==='punct' ? .7 : 1;
      }
      kind=next;
    }else if(c===10){
      count+=kind==='punct'||kind==='join' ? .2 : .65;
      kind='newline';
    }else if(c<=32){
      if(kind==='newline')count+=.72;
      kind='space';
    }else{
      count+=kind==='punct'||kind==='join' ? .22 : .85;
      kind='._-/('.includes(text[i])?'join':'punct';
    }
    i+=c>0xffff?2:1;
  }
  edge.kind=kind;edge.run=run;
  return Math.max(0,count);
}

/*
 * Short Han entries from o200k_base, js-tiktoken 1.0.21.
 * Regenerate with LeafVein tools/refresh-han.mjs. The license is included here
 * so it travels with both the desktop meter and the single-file preview.
 *
 * MIT License
 *
 * Copyright (c) 2022 OpenAI, Shantanu Jain
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
function leafHanVocabulary(){
  /* HAN:BEGIN */
  const data=`一 一下 一个 一些 一分彩 一分钟 一区 一区二区 一卡 一句 一天 一定 一家 一年 一扫 一期 一本 一本到 一本道 一样 一次 一步 一点 一直
一码 一种 一等奖 一级 一级毛片 一级片 一级特黄 一肖 一肖中特 一致 一般 一覧 一起 一路 一道 丁 丁目 丁香 丁香五月 七 七星彩 七码 万 万个
万人 万元 万円 万吨 万美元 万能 万辆 丈 丈夫 三 三个 三分彩 三区 三星 三码 三級 三级 三级片 三肖 上 上一 上一篇 上下 上传
上午 上市 上映 上海 上涨 上的 上线 上述 下 下一 下午 下来 下注 下載 下载 下载安装 下降 下面 不 不上 不中 不中反 不中返 不了
不了了 不仅 不会 不停 不像 不到 不到账 不卡 不卡无码 不卡的 不可 不同 不好 不存在 不少 不开 不得 不断 不是 不用 不知道 不给 不能 不能为空
不能提现 不要 不起 不足 不过 不错 不限 与 与你 与你同行 与此同时 专 专业 专区 专家 专项 专题 专题推荐 且 世 世界 世界杯 世纪 丘
业 业内 业务 东 东京 东京热 东北 东县 东方 东方心经 东西 丝 丝袜 两 两个 严 严格 严重 並 丨 个 个人 个位 个平台
个月 个百分点 中 中了 中了大奖 中华 中古 中国 中国特色 中國 中大奖 中央 中央値 中奖 中奖了 中奖彩票 中字 中彩票 中心 中心官网 中文 中文字 中文字幕 中文无码
中文日韩 中文版 中新 中新网 中旗 中特 中特网 中王 中的 中色 中过 丰 丰富 丰满 串 串一 临 丶 丸 丹 为 为了 为什么 为何
为空 主 主义 主人 主任 主体 主动 主席 主持 主播 主演 主管 主营 主要 主页 主题 丽 举 举办 举报 举行 乃 久 久久
久久久 久久久久 久久免费 久久国产 久久热 久久爱 久久精品 久久综合 久在线 久热 久草 么 义 之 之一 之前 之后 之外 之家 之间 乌 乎 乐 乐城
乐彩 乐彩票 乐透 乔 乗 乘 乙 九 九九 九龙 也 也是 习 习近平 乡 书 书记 买 买吗 买彩票 买法 买马 乱 乱子
乱子伦 乱码 乳 乾 亂 亂倫 了 了一 了一等奖 了吗 了承 了解 了解到 予 予定 予約 争 争锋 争霸 事 事业 事件 事务 事实
事实上 事情 事故 事項 事项 二 二分彩 二区 二等奖 二维 二维码 于 于是 亏 云 云南 互 互动 互联网 五 五分彩 五星 五月 五月丁香
五月天 五月婷婷 五码 井 井空 亚 亚洲 亚洲区 亚洲国产 亚洲日韩 亚洲欧美 亚洲精品 亚洲综合 亚洲色 亚洲视频 亚游 些 些什么 亞 亞洲 亡 交 交换 交換
交易 交流 交流群 交通 亦 产 产业 产品 产权 产生 亩 享 京 京都 亭 亮 亲 人 人与 人为 人人 人人摸 人人操 人人澡
人人爽 人人看 人人碰 人体 人口 人员 人在 人士 人大 人妻 人工 人工计划 人成 人才 人数 人格 人民 人民币 人民日报 人民网 人気 人氣 人物 人生
人的 人體 人體藝術 亿 亿元 亿美元 什 什么 什么意思 什么时候 仁 仅 今 今回 今天 今年 今日 今晚 介 介紹 介绍 仍 从 仓
仔 仕 仕事 仕事内容 仕様 他 他们 他的 他说 付 付款 仙 代 代引 代理 代理娱乐 代码 代表 令 令人 以 以上 以下 以下简称
以内 以前 以及 以后 以来 仪 们 仲 件 价 价值 价格 任 任何 任务 任选 份 企 企业 企業 企鹅 伊 伊人 伍
伏 休 休日 众 优 优势 优化 优惠 优秀 伙 伙伴 会 会上 会员 会社 会议 伝 伟 传 传奇 传媒 传播 传真 传统
伤 伦 伦理 伦理片 伦理电影 伯 伯温 估 伴 伸 似 但 但是 位 位置 低 住 住宅 住宿 住房 住所 佐 体 体彩
体现 体系 体育 体育在线 体育官网 体育彩票 体育投注 体验 体验金 何 余 余额 佛 作 作为 作品 作弊 作弊器 作文 作爱 作用 作者 你 你好
你懂 你的 佣 佩 佳 使 使命 使用 來 來源 例 例如 供 供应 依 依据 依法 侠 価 価格 侣 侧 侯 侵
侵犯 便 便利 係 促 促进 俄 俄罗斯 俊 俗 保 保存 保护 保持 保証 保证 保险 保障 信 信息 信用 信誉 修 修改
俱 俺 俺也 俺也去 俺去 俺去也 俺去啦 個 倍 倍投 倍率 們 倒 候 借 倡 値 倫 倫理 债 值 值得 倾 假
假吗 假的 偏 做 做人 做代理 做到 做好 做愛 做爰 做爰片 停 停售 停止 停车 健 健康 側 偶 偷 偷偷 偷拍 偷拍自拍 偷拍视频
偷窥 偿 傅 備 储 催 傳 傷 働 像 僕 價 價格 億 億元 優 優惠 儿 儿童 允 允许 元 元棋牌 元素
兄 充 充值 充分 兆 先 先生 先进 先锋 先锋影音 光 克 免 免費 免责 免责声明 免费 免费下载 免费人成 免费提现 免费播放 免费无码 免费的 免费看
免费线 免费网站 免费观看 免费视频 免费资料 免费高清 児 兑 兑奖 兑换 兑现 兒 兔 党 党中央 党员 党委 党建 党的 党组 入 入住 入力 入口
內 內容 全 全国 全天 全天计划 全年 全文 全民 全球 全过程 全部 全集 全面 兩 八 八码 公 公交 公众 公众号 公共 公务 公司
公司的 公告 公安 公布 公平 公开 公开视频 公式 公斤 公益 公网 公里 公開 六 六合 六合彩 六月 六码 六肖 兰 共 共中央 共产 共产党
共享 共同 共和 共和国 共有 关 关于 关注 关系 关联 关键 关键词 关闭 兴 兴趣 兵 其 其中 其他 其它 其实 其次 具 具体
具有 典 养 养老 养老金 兼 兼职 兽 内 内容 内幕 内部 円 冈 冊 册 再 再次 冒 写 写真 军 军事 农
农业 农村 冠 冠亚 冠军 冬 冰 冲 决 决定 况 冷 冷热 冻 冻结 净 准 准备 准确 凉 凌 凌晨 减 减少
凝 几 几个 几十 几年 几点 凡 凤 凤凰 凤凰大 処 凭 凯 凰 凸 出 出了 出去 出口 出台 出售 出处 出来 出演
出版 出版社 出现 出生 出的 出票 出租 击 函 函数 刀 分 分享 分享到 分分彩 分别 分彩 分快 分快三 分时时彩 分析 分类 分鐘 分钟
分钟前 分钱 分類 分页 切 刊 刑 划 列 列表 刘 则 刚 创 创业 创建 创新 创造 初 初始化 初心 删 删除 判
判断 別 利 利来 利润 利用 利益 别 别人 到 到了 到底 到账 制 制作 制定 制度 制服 制造 刷 刷新 刷水 刷流水 券
刺 刺激 刻 剂 則 削 前 前三 前年 前年差 前年比 剑 剤 剧 剧情 剩 剪 副 副书记 割 割合 創 劇 力
力度 力量 办 办公 办公室 办法 办理 功 功能 加 加入 加勒比 加坡 加工 加强 加拿大 加盟 加载 务 动 动作 动力 动态 动态图
动漫 动物 动画 动车 助 助手 助赢 助赢软件 努 努力 励 劲 劳 劳动 効 势 勇 勒 勒比 動 動漫 動画 動畫 務
勝 募 募集 勢 勤 勤務 勤務地 勿 包 包含 包括 包装 化 北 北京 北京市 北京快 北京时间 北京赛车 北海道 匙 匹 区 区别
区域 医 医保 医学 医生 医疗 医院 匿名 區 十 十一 十三 十九 十二 十五 十八 十分 十四 十大 千 千万 升 升级 午
午夜 午夜福利 午後 半 半年 华 协 协会 协议 协调 卒 卓 協 单 单位 单双 卖 南 南京 南县 単 博 博士 博娱乐
博客 博彩 博彩公司 占 卡 卢 卧 卫 卫生 印 印度 危 危险 即 即可 即时 却 卷 卸 厂 厂家 厅 历 历史
历山大发 厉 压 压力 厕 厕所 厘 厘米 厚 原 原则 原创 原因 原标题 厦 厨 厨房 去 去了 去哪 去年 县 参 参与
参加 参数 参考 參 又 又爽 又黄 叉 及 及时 友 友情 友情链接 双 双方 双色 双色球 反 反水 反馈 収 収納 发 发动
发展 发展的 发布 发布日期 发布时间 发彩票 发挥 发现 发生 发行 发表 发表于 发表评论 发财 发送 叔 取 取得 取消 受 受付 受到 变 变化
变态 变态另类 变量 口 口诀 古 句 句话 另 另一 另一方面 另外 另类 只 只是 只有 只有精品 只能 叫 叫什么 召 召开 可 可以
可以买 可信 可信吗 可是 可能 可靠 可靠吗 台 台湾 史 右 右旗 右翼 叶 号 号码 司 司机 司法 吃 吃奶 各 各种 合
合买 合作 合同 合彩 合法 合法么 合法吗 合法的吗 合理 合集 吉 吉林 吊 同 同志 同性 同时 同期 同步 同比 同行 名 名前 名单
名字 名称 名稱 后 后一 后三 后二 后台 后来 后的 吐 向 吕 吗 君 吞 吟 否 否则 吧 吨 含 听 启
启动 吴 吸 吹 吻 吾 呀 呈 告 告诉 员 员工 呢 周 周年 周期 味 呵 呻 呻吟 呼 命 咋 和
和值 和尚 和平 和彩 咖 咨 咨询 咪 品 品牌 品質 品质 哈 哈哈 哈尔 响 响应 員 哥 哥哥 哦 哪 哪个 哪个公司
哪个好 哪些 哪里 哪里的 哭 哲 唐 售 售价 唯 唯一 唱 商 商业 商务 商品 商城 啊 問 問題 啥 啦 啪 啪啪
啪啪啪 善 喊 喘 喜 喜欢 喝 單 営 営業 営業時間 喷 喷水 嗎 嗯 嘉 嘎 嘛 嘴 嘿 噜 噜噜 器 四
四不像 四六 四川 四色 回 回事 回复 回应 回来 回答 回血 因 因为 因此 因素 团 团队 団 园 困 困难 囲 図 围
固 固定 国 国产 国产精品 国产综合 国产自拍 国内 国务 国务院 国外 国家 国语 国际 国际娱乐 国际彩票 图 图区 图库 图片 图片区 图片大全 圆 圈
國 園 圖 圖片 團 土 土地 圣 在 在人 在人线 在哪 在哪里 在哪里买 在線 在線觀看 在线 在线不卡 在线国产 在线影院 在线播放 在线电影 在线看 在线看片
在线精品 在线观看 在线视频 在线计划 在线试听 在那里 地 地下 地主 地产 地产官网 地区 地图 地址 地域 地方 地点 圳 场 圾 址 坂 均 坊
坏 坐 坑 坑人 块 坚 坚定 坚持 坛 坝 坡 坦 坪 垃 垃圾 型 型号 埃 城 城乡 城区 城县 城市 埔
域 培 培养 培训 基 基地 基层 基本 基础 基金 堂 堡 報 場 場合 場所 堵 塑 塔 塘 塞 填 填写 境
墓 増 墙 增 增加 增强 增长 墨 壁 壇 士 壮 声 声明 声音 売 处 处分 处理 处理中 处罚 备 备案 备注
备用 备用网址 変 変更 复 复制 复式 复杂 夏 夕 外 外交 外围 外国 外挂 多 多个 多久 多久到账 多人 多少 多少期 多少钱 多年
多数 多野 多野结 多野结衣 夜 夜夜 夜夜啪 够 夢 大 大乐透 大仙 大众 大会 大全 大利 大厅 大发 大发官网 大发展 大发彩票 大发快 大发快三 大发电
大型 大奖 大奖吗 大学 大家 大小 大小单双 大小规律 大师 大战 大片 大的 大神 大神推荐 大胆 大道 大量 大阪 大陆 大香 大香线蕉 大香蕉 大香蕉网 天
天下 天下彩 天地 天堂 天堂网 天天 天天中奖 天天啪 天天好 天天好彩 天天射 天天彩票 天天爱 天天看 天天送 天气 天津 天然 天空 天空彩票 太 太阳 太阳城 夫
夫妻 央 央视 失 失败 头 头像 夹 夺 奇 奇米 奇米影视 奈 奉 奋 奋斗 奏 契 奔 奔驰 奖 奖励 奖金 套
套利 套路 套餐 奥 女 女人 女优 女士 女子 女孩 女性 女生 奴 奶 奶头 奷 奸 她 好 好了 好友 好吗 好多 好爽
好的 好运 如 如下 如今 如何 如果 如此 妇 妈 妈妈 妓 妖 妙 妞 妮 妹 妹妹 妻 姆 始 始化 姐 姐妹
姐姐 姑 姑娘 姓 姓名 委 委员 委员会 姚 姜 姨 姿 威 威尼斯人 娃 娇 娘 娛 娛樂 娜 娱 娱乐 娱乐下载 娱乐主管
娱乐代理 娱乐国际 娱乐场 娱乐城 娱乐官网 娱乐平台 娱乐开号 娱乐开户 娱乐彩票 娱乐总代 娱乐招商 娱乐注册 娱乐登录 娱乐登陆 娱乐直属 娱乐网 娱乐网址 娱乐网站 娱乐赚钱 婆 婚 婦 婷 婷婷
婷婷五月 媒 媒体 媳 媽 媽媽 嫁 嫂 嫌 嫩 嬉 子 子的 孔 孕 字 字体 字号 字幕 字段 字符 字符串 存 存在
孙 孟 季 季度 孤 学 学习 学历 学校 学生 学院 孩 孩子 學 學生 宁 宁县 宁市 它 宅 宇 守 安 安全
安全吗 安卓 安卓版 安县 安市 安徽 安心 安排 安装 宋 完 完全 完善 完成 完整 完整版 宏 宗 官 官方 官方下载 官方网 官方网址 官方网站
官方群 官网 官网下载 官网吗 官网娱乐 官网开户 官网登录 官网群 定 定义 定位 定位胆 定胆 宜 宝 宝典 宝宝 宝马 实 实体 实例 实力 实名 实名认证
实施 实时 实现 实行 实践 实际 实际上 实验 実 実況 宠 审 审批 审核 客 客户 客户端 客服 客服电话 客服联系 客様 客邦 宣 宣传
宣布 室 宫 宮 害 宴 家 家乐 家公司 家具 家婆 家庭 家的 容 容易 容量 宽 宾 宿 寄 密 密码 富 寒
寓 寝 察 實 寨 寫 寶 寸 对 对于 对刷 对子 对应 对此 对白 对象 寺 寻 寻找 导 导师 导演 导致 导航
対 対応 対象 寿 封 専 専門 射 将 将在 將 專 尊 尋 對 導 導航 小 小姐 小学 小时 小时前 小游戏 小游戲
小說 小说 少 少女 少妇 少婦 少年 尔 尔沁 尖 尚 尝 尤 尤其 尤物 就 就业 就在 就是 就是说 尸 尺 尺寸 尺度
尼 尼姑 尼斯 尼斯人 尽 尾 尿 局 屁 屁股 层 居 居民 届 屋 屏 展 展开 展示 属 属于 属性 履 屯
山 山东 山区 山县 山大发 山市 岁 岁的 岗 岗位 岛 岛国 岡 岩 岭 岳 岸 峡 峰 島 崎 川 川县 川県
州 州市 州扑克 巡 巡视 工 工业 工作 工作人员 工作的 工具 工商 工程 工资 左 左右 左旗 巧 巨 巨大 差 己 已 已有
已经 巴 巴黎 巻 币 市 市场 市場 市委 布 布局 帅 师 希 希望 帐 帐号 帖 帖子 帝 带 带一路 師 席
帮 帮助 帯 帰 帳 帶 常 常委 帽 幅 幕 幕后 干 干部 平 平刷 平县 平台 平台主管 平台代理 平台官网 平台开号 平台开户 平台总代
平台招商 平台注册 平台直属 平均 平成 平方 平方米 平特 平特一肖 平码 年 年代 年以上 年以来 年份 年前 年底 年度 年月 年来 年的 年第 年至 年轻
年間 年龄 并 幸 幸福 幸运 幸运飞艇 幻 幻想 幼 幽 广 广东 广告 广大 广州 广播 广西 広 広告 庄 庆 床 序
库 库存 应 应用 应该 底 店 店舗 府 废 度 座 庫 庭 康 廉 廣 延 延期 廷 建 建立 建筑 建议
建设 开 开什么 开发 开号 开号地址 开号网址 开号链接 开启 开奖 开奖号 开奖号码 开奖吗 开奖现场 开奖直播 开奖结果 开奖记录 开始 开展 开彩 开心 开户 开户地址 开户注册
开户网址 开户链接 开放 开的 异 异常 弃 弄 弊 式 式会社 引 引用 弗 弘 弟 张 弱 張 強 強奸 弹 强 强化
强奷 强调 归 当 当前 当前位置 当地 当天 当然 录 录像 形 形式 形成 彦 彩 彩乐 彩争霸 彩图 彩在线 彩堂 彩娱乐 彩平台 彩彩票
彩注册 彩神 彩神争霸 彩票 彩票下载 彩票主管 彩票代理 彩票吗 彩票天天 彩票娱乐 彩票官网 彩票平台 彩票开号 彩票开奖 彩票开户 彩票总代 彩票招商 彩票注册 彩票登录 彩票直属 彩票站 彩票网 彩票网址 彩票网站
彩票计划 彩票论坛 彩票软件 彩经彩票 彩网 彩金 彰 影 影响 影片 影视 影院 影音 影音先锋 役 彻 彼 往 征 径 待 待遇 很 很多
很好 律 律宾 律师 後 徐 徒 徒歩 得 得到 從 御 復 循 循环 微 微信 微信提现 微信群 微信零钱 微博 微软 微软雅黑 徳
徴 德 德国 徽 心 心得 心水 心水论坛 心理 心经 必 必中 必要 必赢 必须 忆 忍 志 忘 忘初心 忙 応 応募 忠
忧 快 快三 快乐 快捷 快播 快速 念 忽 怀 态 怎 怎么 怎么下载 怎么买 怎么办 怎么样 怎么玩 怎么看 怎么算 怎么领 怎么领取 怎么领奖 怎样
怒 怕 怖 思 思思 思想 怡 急 性 性交 性愛 性感 性爱 性生活 性的 性能 性色 性质 怪 总 总书记 总代 总代理 总体
总站 总结 总统 总部 恋 恐 恐縮 恒 恢 恢复 恩 息 恶 悉 悟 悠 悠悠 患 患者 悦 您 您好 您的 悪
悲 情 情侣 情况 情况下 情報 情色 惊 惑 惜 惠 惨 惯 想 想到 想着 意 意义 意味 意味着 意思 意见 意识 愛
感 感染 感觉 感谢 愿 慈 態 慎 慢 慧 慰 懂 應 戀 戏 成 成为 成交 成人 成人电影 成人视频 成功 成员 成年
成年人 成本 成果 成熟 成立 成绩 成都 成长 我 我们 我们的 我們 我国 我是 我的 我要 戒 或 或者 战 战争 战略 戦 截
截图 截止 截至 戰 戲 戴 戶 户 戸 戻 房 房地产 所 所以 所在 所在地 所属 所得 所有 所谓 手 手机 手机下载 手机号
手机在线 手机官网 手机版 手机看片 手機 手游 手游官网 手续 手续费 才 才能 扎 扑 扑克 扒 扒开 打 打一 打一肖 打不开 打印 打开 打法 打造
払 托 扣 执 执行 扩 扩大 扫 扫一扫 扫描 扫码 扬 扰 扱 扶 扶贫 批 批准 找 找到 承 承担 技 技巧
技术 技能 把 抓 投 投入 投注 投注平台 投注技巧 投注站 投稿 投稿日 投诉 投资 抗 折 抜 択 抢 护 护士 护理 报 报价
报名 报告 报码 报警 报记者 报道 报道称 披 抱 抵 押 抽 担 担当 拆 拉 拉特 拍 拍拍 拒 拓 拔 拖 拘
招 招商 招商主管 招商总代 招生 招聘 拜 拟 拥 拥有 拨 择 括 拳 拼 拾 拿 拿大 持 持续 挂 挂机 挂牌 指
指出 指南 指定 指导 指数 指标 按 按摩 按照 按钮 挑 挑战 挡 挣 挣钱 挥 振 挺 捕 捕鱼 损 换 据 据了解
捷 掃 授 授权 掉 掌 排 排列 排名 排序 排行 排行榜 掛 採 探 探索 接 接受 接口 控 控制 推 推出 推动
推广 推荐 推薦 推进 措 措施 掲 掲載 揉 描 描述 提 提交 提供 提出 提前 提升 提款 提现 提现吗 提示 提醒 提高 插
插件 換 握 揭 揭秘 援 搏 搜 搜尋 搜狐 搜索 搞 搬 搭 携 摄 摄影 摆 摇 摘 摘要 摩 摸 撃
撑 撒 撞 撤 播 播播 播放 播放器 撮 撸 擊 操 操作 據 擦 攝 支 支付 支付宝 支持 收 收入 收到 收益
收藏 收费 改 改单 改变 改善 改革 攻 攻击 攻略 放 放心 政 政协 政府 政治 政策 故 故事 效 效果 效率 敌 敏
救 救世 敗 教 教学 教师 教師 教授 教材 教程 教育 敢 散 敦 敬 数 数字 数学 数据 数据库 数据显示 数组 数量 整
整个 整体 整改 整数 整理 敵 數 文 文件 文化 文字 文学 文明 文本 文章 文章来源 斗 斗地主 料 料理 料金 斤 断 斯
新 新人 新区 新华 新华社 新品 新增 新时代 新浪 新版 新疆 新的 新聞 新能源 新闻 新闻网 方 方便 方向 方式 方案 方法 方面 於
施 施工 施設 旁 旅 旅游 旅行 旋 族 族自治 旗 旗下 旗舰 旗舰厅 无 无人 无法 无码 无码不卡 无码专区 无码亚洲 无码视频 无码高清 无线
无遮 无遮挡 无限 无需 既 日 日上午 日下午 日产 日前 日在 日志 日报 日报道 日日 日日啪 日時 日晚 日期 日本 日消息 日电 日至 日讯
日起 日韩 日韩在线 日韩欧美 旦 旧 旨 早 早点 早点加盟 早餐 早餐加盟 旬 旭 时 时代 时候 时报 时时 时时彩 时期 时间 旺 昂
昆 昌 昌县 明 明星 明显 明确 易 昔 星 星彩 星期 映 映画 春 春节 昨 昨天 昨日 昭 是 是一 是不 是不是
是什么 是假 是否 是否合法 是哪 是在 是多少 是多少钱 是真 是真是假 是真的 是真的么 是真的吗 是谁 昵称 昼 显 显示 時 時計 時間 晋 晒 晒单
晓 晚 晚上 晨 普 普通 景 晰 晴 晶 智 智慧 智能 暂 暂停 暂无 暇 暑 暖 暗 暨 暮 暴 曜
曜日 曝 曝光 曰 曲 更 更加 更多 更新 更新时间 書 曹 曼 曾 曾道人 替 最 最低 最佳 最准 最后 最多 最大 最大的
最好 最後 最快 最新 最新地址 最新版 最新网址 最新评论 最终 最近 最长 最高 會 會員 月 月份 月底 月至 有 有人 有什么 有关 有哪些 有所
有效 有没有 有码 有限 有限公司 朋 朋克 朋友 朋友圈 服 服务 服务器 服务热线 服務 朗 朗普 望 朝 期 期六合 期开 期开什么 期开奖 期待
期必中 期期 期特码 期资料 期間 期间 期限 期香港 木 未 未来 未知 未经 末 本 本人 本文 本港台 本科 本站 本网 本道 本金 札
术 朱 机 机会 机关 机制 机动车 机器 机器人 机场 机官网 机构 机械 杀 杀号 杀码 杂 权 权益 权限 杆 杉 李 杏
材 材料 村 杜 束 条 条件 条例 来 来也 来了 来到 来源 来的 来看 来自 来说 来越 杨 杭 杭州 杯 杰 東
東京 東京都 松 板 极 极品 极速 构 析 林 枚 果 枝 枪 架 柄 柏 某 染 柔 柜 查 查看 查看更多
查询 柱 柳 柴 柴油 査 标 标准 标签 标题 栋 栏 栏目 树 树林 栗 校 校园 株 株式会社 样 核 核心 根
根据 格 格式 桂 桃 框 案 案件 案例 桌 桑 档 桥 桶 梁 梅 條 梦 梦想 梨 梯 械 检 检查
检测 棋 棋牌 棋牌官网 棋牌游戏 棒 棚 森 森林 植 植物 植物百科 椒 検 検索 楚 業 極 楼 楽 楽天 概 概率 概要
榜 構 様 槽 樂 樓 標 模 模块 模型 模式 模拟 模板 樣 横 橋 機 橹 橾 權 欠 次 次数 欢
欢乐 欢迎 欣 欧 欧洲 欧美 欧美日韩 欲 欺 款 歉 歌 歌曲 歌词 歓 歓迎 歡 止 正 正在 正常 正式 正文 正版
正确 正规 正规吗 正规的 正规的吗 此 此前 此同时 此外 此次 步 步骤 武 武汉 歩 歲 歳 歴 歷 死 死亡 死人 殊 残
残局 殖 段 殺 毁 毅 母 毎 每 每天 每日 毒 比 比例 比分 比如 比赛 比較 比较 毕 毕业 毛 毛片 毫
毫米 氏 民 民主 民族 气 気 氣 氧 水 水县 水平 水果 永 永久 永久免费 永利 汁 求 求人 汇 汉 汗 江
江县 江市 江苏 江苏快 江西 池 污 污染 汤 決 汽 汽车 沁 沃 沈 沉 沒 沒有 沖 沙 沟 没 没人 没有
沢 沪 河 河北 河南 河县 油 治 治理 治疗 沿 況 泄 泉 泊 法 法人 法国 法律 法规 法院 泛 泡 波
泥 注 注册 注册地址 注册码 注册网址 注册送 注册链接 注意 注文 注明 注销 泰 泳 泽 洁 洋 洗 洛 洞 津 洪 洲 活
活动 活動 派 派奖 派奖中 流 流水 流程 浅 浆 测 测试 测速 济 浏览 浓 浙江 浜 浦 浩 浩特 浪 浮 浴
海 海南 海外 海道 消 消息 消费 消费者 消防 涉 涉及 涉嫌 涓 涙 涛 润 涨 涩 涯 液 涵 淘 淘宝 淡
淫 深 深入 深化 深圳 深爱 混 添 添加 清 済 渐 減 渠 渠道 渡 温 測 港 港台 游 游客 游戏 游戏下载
游戏官网 游戏平台 游戲 湖 湖北 湖南 湘 湾 湿 満 源 源县 源码 準 溪 溪县 滋 滑 滚 滚球 满 满意 满足 滤
滨 滴 滿 漂 漂亮 漏 漏洞 演 演员 漢 漫 漫画 漫畫 潔 潘 潜 潭 潮 澡 澳 澳门 激 激情 灣
火 灭 灯 灰 灵 灾 炉 炎 炒 炮 炸 炸金花 点 点击 点评 点赞 為 炼 烈 烟 烦 烧 热 热点
热线 热视频 热门 無 無料 焦 然 然后 然而 焼 煌 煙 煤 照 照片 熊 熟 熟女 熟妇 熱 熱門 燃 燕 營
爆 爆乳 爰 爱 爱彩票 爱情 爱的 爵 父 爷 爸 爸爸 爽 爽爽 片 版 版本 版权 版权所有 牌 牙 牛 牛牛 牡
牢 牢记 牧 物 物业 物流 牲 牲交 特 特别 特徴 特朗普 特殊 特点 特码 特色 特马 特黄 犬 犯 犯法 犯法吗 犯罪 状
状态 状態 狂 狐 狐狸 狗 狠 狠狠 狠狠干 狠狠爱 独 独胆 狸 狼 狼人 猎 猛 猛烈 猜 猜你 猜你喜欢 猪 猫 献
猴 獸 玄 玄机 玄机图 率 玉 王 王中王 玖 玖玖 玛 玩 玩吗 玩家 玩法 玩的 环 环亚 环保 环境 环球 现 现代
现在 现场 现场直播 现实 现金 现金网 玲 玻 珍 珠 班 現 現在 球 球队 理 理念 理由 理解 理论 琪 琪琪 琳 琴
瑞 璃 環 瓜 瓣 瓦 瓶 甘 甚 甚至 甜 生 生产 生命 生命周期 生态 生成 生日 生活 生肖 產 產品 産 用
用了 用于 用品 用户 用户名 用途 田 由 由于 甲 申 申博 申请 电 电子 电子游戏 电影 电影网 电影网站 电影院 电玩 电玩城 电竞 电脑
电脑版 电视 电视剧 电话 电话号码 男 男人 男人天堂 男女 男子 男性 甸 町 画 画像 畅 界 留 留下 留言 略 番 番号 畫
異 當 疆 疑 疗 疫 疫情 疯 疯狂 疲 疼 疾 疾病 病 病例 病毒 症 痛 療 癌 発 発売 発送 登
登入 登录 登记 登録 登陆 發 發布 白 白小姐 白浆 白菜 百 百万 百分 百分点 百家乐 百度 百科 百科通 的 的一 的不 的人 的位置
的信息 的发展 的吗 的大 的天堂 的天天 的小 的平台 的彩票 的数据 的新 的方法 的时候 的是 的网址 的网站 的视频 的话 的软件 的邀请码 的重要 的钱 的问题 皆
皇 皇冠 皇家 皮 盆 盈 盈利 盈彩票 益 盐 监 监听 监听页面 监察 监督 监管 盒 盒彩 盖 盗 盘 盘口 盛 盟
監 盤 目 目前 目录 目标 目的 直 直到 直属 直接 直播 直营 直营网 直选 相 相信 相关 相关推荐 相关文章 相关新闻 相关阅读 相比 相談
相關 盾 省 省委 眉 看 看到 看来 看片 看的 看看 県 真 真人 真假 真实 真实吗 真实性 真正 真的 真的假的 真的吗 真钱 眠
眼 着 睛 睡 督 瞬 知 知乎 知识 知道 矩 短 短信 石 矿 码 码中特 砂 研 研发 研究 砖 破 破解
破解器 破解版 础 硕 硬 确 确保 确定 确认 碍 碎 碑 碰 碰碰 確 確認 碼 磁 磨 示 礼 礼包 社 社会
社会主义 社区 社員 祖 祝 神 神器 神算 神马 祥 祥云 票 祭 禁 禁止 福 福利 福利彩票 福利视频 福建 福彩 福彩快 禧 离
禽 禾 秀 私 私人 私彩 秋 种 种彩票 科 科学 科学院 科技 科研 秒 秒速 秘 秘书 秘密 秘籍 秘诀 租 秦 积
积分 积极 称 移 移动 程 程序 程序集 程度 稍 税 税込 種 種類 稱 稳 稳定 稳赚 稳赢 稿 穆 積 穴 究
空 空彩票 空气 空间 穿 突 突出 突然 突破 窍 窗 窗口 窝 窥 立 立即 站 竞 竞争 竞彩 竞彩足球 竞技 竞猜 竟
章 章节 童 端 競 竹 笑 笔 符 符合 第 第一 第一次 第一页 第三 第二 第五 第四 第四色 筆 等 等奖 等待 等等
等级 筋 筑 答 答案 策 策略 筛 筹 签 签到 简 简介 简单 简称 算 算法 算盘 管 管家婆 管理 管理员 箭 箱
節 篇 築 篮 篮球 簡 籍 米 米奇 米奇影视 类 类似 类别 类型 粉 粉嫩 粒 粗 粤 粮 精 精准 精准计划 精品
精品国产 精品视频 精彩 精神 精选 糕 糖 系 系列 系统 紀 約 紅 納 純 紙 級 素 素材 索 紧 紫 累 累计
細 紹 紹介 終 終了 組 経 経験 結 結果 絡 給 給与 統 絲 絲襪 絶 經 続 維 網 網址 網站 総
緒 線 締 編 編集 縄 縮 總 績 繁 續 纠 红 红包 红姐 红鹰 红黑大战 约 级 级毛片 纪 纪委 纪录 纪律
纬 纯 纲 纳 纵 纷 纸 纹 纽 纽约 线 线上 线上娱乐 线程 线蕉 线观看 线路 练 组 组三 组件 组六 组合 组成
组织 组选 细 织 终 终于 绍 经 经典 经典三级 经历 经彩票 经济 经理 经营 经过 经验 绑 绑定 结 结合 结束 结构 结果
绕 绘 给 给主人 给予 给吗 络 绝 统 统一 统计 继 继续 绩 绪 续 维 维修 维护 综 综合 综合久久 综合在线 综合网
综合色 综合色啪 绿 绿色 缓 缓存 编 编号 编码 编辑 缘 缩 缩水 缴 缴情 缺 网 网上 网友 网址 网址大全 网彩票 网投 网易
网站 网络 网赌 网页 网页版 网页登录 罗 罗斯 罚 罩 罪 置 署 羅 羊 美 美元 美国 美女 美容 羞 群 群众 義
羽 翁 翌 習 翔 翠 翻 翼 耀 老 老人 老司机 老太 老妇 老婆 老师 老師 老时时彩 老板 老熟妇 老虎机 考 考虑 考试
者 而 而言 耐 耗 耳 聊 聊天 聊天室 职 职业 职位 职责 联 联合 联盟 联系 联系人 联系客服 联系我们 联系方式 联系电话 联网 聘
聚 聞 聪 聯 聯系 聲 職 肃 肉 肌 肖 肖中特 股 股份 股票 肤 肥 肩 肯 育 肺 胃 胆 胆拖
胆码 背 背景 胎 胖 胜 胞 胡 胶 胸 能 能买吗 能力 能够 能提现 能提现吗 能源 脂 脑 脚 脱 脸 腐 腕
腰 腳 腹 腾 腾讯 腿 膜 膽 臀 臣 自 自主 自产 自产拍 自动 自在 自己 自己的 自慰 自拍 自拍偷拍 自拍视频 自治 自治区
自然 自由 自行 自身 臭 至 至尊 至少 致 臺 與 興 舍 舒 舒服 舔 舗 舞 舟 航 航空 般 舰 船
艇 良 色 色情 色情网 色综合 色综合网 色色 色视频 艳 艷 艺 艺术 艾 节 节点 节目 芝 芬 芯 花 芳 芸 芽
苍 苏 苑 苗 若 苦 英 英国 英文 英语 英雄 苹果 苹果版 范 范围 茶 茸 草 荐 荒 荡 荣 荣耀 药
荷 莉 莎 莓 莞 莫 莱 莲 获 获取 获得 菌 菜 菜单 菠菜 華 菲 菲律宾 萄 萌 萝 营 营业 营销
萨 萬 萬元 落 落实 葉 著 葛 葡 葡京 董 董事 蒂 蒙 蒙古 蒲 蓝 蔡 蕉 蕩 薄 薦 薪 薬
藏 藏宝 藝 藝術 藤 虎 虎机 虐 虑 處 虚 號 虫 虹 虽 虽然 蛇 蛋 蛋蛋 蛛 蜂 蜘蛛 蜘蛛词 蜜
蝶 融 融合 融资 血 行 行业 行为 行动 行情 行政 術 街 衛 衡 衣 补 表 表现 表示 表达 袋 袖 袜
被 被冻结 被骗 袭 裁 裂 装 装修 装备 裏 裕 裙 補 裝 裤 裸 裸体 裸體 製 襪 西 西亚 西游 要
要求 覆 覆盖 見 規 視 視頻 覚 覧 親 観 覽 觀 觀看 见 观 观察 观点 观看 规 规划 规则 规定 规律
规格 规模 规范 视 视觉 视讯 视频 视频免费 视频在线 视频大全 视频精品 视频网站 览 觉 觉得 角 角色 解 解决 解析 解绑 解释 解除 触
言 訂 計 訊 討 記 記事 訪 設 設備 設定 許 訳 診 証 評 評価 評論 詞 詢 試 話 詳 詳細
誉 誌 認 誘 誘惑 語 說 説 説明 読 誰 課 調 談 請 論 論壇 講 謝 證 識 警 警方 議
護 護士 讀 變 讓 计 计划 计划网 计划群 计划软件 计算 订 订单 认 认为 认可 认真 认证 认识 讨 讨论 让 让我 训
训练 议 讯 讯网 记 记录 记者 讲 讲话 许 许可 许可证 论 论坛 论文 设 设备 设施 设置 设计 访 访问 诀 诀窍
证 证券 证明 评 评价 评分 评级 评论 识 诈 诈骗 诉 诊 词 译 试 试听 试玩 试看 诗 诚 诚信 话 询
该 详 详情 详细 语 语言 误 诱 说 说明 说道 请 请求 请输入 请选择 诸 诺 读 读取 课 课堂 课程 谁 调
调整 调查 调用 谈 谋 谓 谜 谢 谢谢 谨 谱 谷 豆 豊 象 豪 豹 豹子 貌 負 財 財布 貨 販
販売 責 買 貸 費 貼 賀 資 資料 資格 資訊 賞 質 質問 購 購入 贝 负 负责 负责人 贡 贡献 财 财富
财政 财神 财经 责 责任 责任编辑 责编 贤 败 账 账号 账户 货 质 质量 贫 购 购买 购彩 购彩官网 购彩平台 购彩票 购物 贯
贯彻 贴 贴吧 贵 贵州 贷 贷款 贸 贸易 费 费用 赁 资 资产 资料 资料大全 资本 资格 资源 资源站 资源网 资讯 资金 赋
赌 赌博 赌场 赌球 赏 赔 赔率 赖 赚 赚钱 赚钱吗 赛 赛事 赛车 赛车场 赛马会 赞 赠 赢 赢家 赢彩票 赢钱 赤 赫
走 走势 走势图 赴 赵 赶 起 起来 超 超碰 超碰在线 超级 超过 越 越来越 趋 趋势 趣 足 足彩 足球 跃 跌 跑
跑狗 跑狗图 跑路 距 距离 跟 跨 跨度 路 路径 路线 跳 践 踏 踩 踪 躁 身 身份 身份证 身体 車 軍 転
転載 軽 較 載 輪 輯 輸 轉 车 车型 车辆 轨 轩 转 转换 转载 转载请 轮 软 软件 软件下载 轴 轻 载
较 辅 辅助 辆 辉 辑 输 输了 输入 输出 输钱 辖 辛 辞 辣 辦 辨 辰 辱 農 边 辺 込 辽
辽宁 达 达人 达到 迁 迅 迅雷 过 过去 过滤 过程 过程中 迈 迎 运 运动 运营 运行 运输 近 近平 近年来 近日 近期
返 返信 返品 返回 返水 返点 返钱 还 还是 还是假的 还有 还能 这 这一 这个 这么 这些 这是 这样 这样的 这种 这里 这里只 这里只有
进 进一步 进入 进去 进口 进行 进行了 远 违 违反 违法 违法吗 违规 连 连接 连续 迟 迪 迫 述 迷 迹 追 追加
追号 追回 退 退休 退出 退款 送 送彩金 送料 送料無料 送钱 适 逃 逆 选 选五 选号 选四 选择 逊 透 透明 透露 逐
递 途 途中 這 通 通信 通常 通知 通讯 通販 通过 速 速報 速度 造 造成 連 週 週間 進 逸 逻 逼 遂
遂宁市 遇 遊 運 遍 過 道 道人 道路 達 違 遗 遗漏 遠 遣 遥 適 遭 遮 遵 選 避 避免 邀
邀请 邀请码 還 邑 那 那个 那么 那些 那里 邦 邪 邮 邮件 邮箱 邻 郎 郑 部 部分 部署 部联系 部长 部门 郭
郵 都 都会 都市 都是 都有 配 配置 配送 酒 酒店 酷 酸 醉 醒 醫 采 采取 采用 采访 采购 释 释放 里
里的 里面 重 重复 重大 重庆 重新 重点 重要 重量 野 量 金 金币 金沙 金花 金融 金额 鉄 鉴 銀 銀行 錄 錯
録 鍵 鏈 鐘 鑫 针 针对 钟 钢 钥 钮 钱 钱包 钱怎么 钻 铁 铁算盘 铁路 铃 铜 铭 银 银河 银行
银行卡 铺 链 链接 销 销售 销量 锁 锅 锋 锐 错 错误 锡 锦 键 镇 镜 長 长 长度 长期 长沙 长龙
門 閉 開 開催 開始 間 関 関連 関連記事 閱 閱讀 閲 關 门 门户 闪 闭 问 问题 闲 间 闻 阁 阅
阅读 阅读全文 队 阪 防 阳 阳县 阳市 阴 阵 阶 阶段 阻 阿 附 附件 附近 际 陆 陈 陌 降 降低 限
限制 限定 陕西 院 除 除了 除此 险 陪 陰 陵 陶 陷 険 陽 隆 隊 階 随 随后 随机 随着 隐 隐藏
隔 際 障 难 雀 雄 雅 雅黑 集 集中 集合 集团 集团官网 雑 雕 雙 雞 離 難 雨 雪 雪球 零 零钱
雷 電 電子 電影 電話 需 需求 需要 震 霍 霞 露 露脸 霸 霸王 青 青年 青春 青草 青青 青青草 青青草原 青青青 靖
静 非 非常 非法 靠 靠谱 靠谱不 靠谱么 靠谱吗 面 面对 面的 面积 革 革命 鞋 韓 韩 韩国 音 音乐 響 頁 頂
頃 項 順 順位 須 預 領 頭 頻 頼 題 額 顔 願 類 页 页面 顶 顶部 项 项目 顺 须 顾
顿 预 预测 预测软件 预算 预约 预计 领 领先 领取 领域 领奖 领导 频 频道 颖 颗 题 颜 颜色 额 额度 風 風吹
风 风险 飛 飞 飞机 飞艇 食 食品 飯 飲 養 餐 館 饭 饮 饰 饰官网 馆 馈 首 首先 首次 首頁 首页
香 香港 香港马会 香蕉 馨 馬 駅 験 驗 马 马上 马会 马克 马报 驰 驱 驶 驻 驾 驾驶 验 验证 验证码 骑
骗 骗人 骗人的 骗人的吗 骗子 骗局 骗局吗 骗局揭秘 骚 骤 骨 骰 體 高 高中 高度 高手 高手论坛 高校 高清 高清免费 高清在线 高清无码 高清毛片
高清视频 高潮 高级 高速 鬼 魂 魅 魏 魔 魚 鱼 鱼儿 鲁 鲁夜夜啪 鲜 鲸 鳥 鸟 鸡 鸣 鸭 鸿 鹅 鹏
鹰 鹿 麗 麟 麦 麻 麻将 麻豆 麼 黃 黃色 黄 黄大仙 黄片 黄网站 黄色 黄色录像 黄金 黎 黑 黑人 黑大战 黑平台 黑彩
黑钱 黒 默 默认 點 鼎 鼓 鼠 鼻 齐 齢 龄 龍 龙 龙江 龙虎`;
  /* HAN:END */
  return new Set(data.split(/\s+/));
}
// Local AGY display adapter. Rate presentation and text weighting adapted from
// LeafVein d35922c (MIT, LICENSE-LeafVein.txt). Nothing is sent to the sidecar.
function dewSpeedClock(){
  const samples=[]
  let settled=null
  function pause(){samples.length=0}
  function clear(){pause();settled=null}
  function add(tokens,now){
    if(!Number.isFinite(tokens)||tokens<=0||!Number.isFinite(now))return
    const last=samples.at(-1)
    if(!last||now-last.at>=3000){
      // The first chunk may be an already visible prefix with no start time.
      pause();samples.push({at:now,count:0});return
    }
    if(now<=last.at)return
    if(samples.length>1&&Math.floor(last.at/100)===Math.floor(now/100))samples.pop()
    samples.push({at:now,count:last.count+tokens})
    while(samples.length>2&&samples[1].at<=now-3000)samples.shift()
  }
  function finish(rate,now,history=false){
    if(!Number.isFinite(rate)||rate<=0||rate>99999||!Number.isFinite(now))return false
    pause();settled={rate,at:history?now-6000:now}
    return true
  }
  function read(now){
    const prev=settled&&{mode:now-settled.at>=6000?'held':'measured',rate:settled.rate}
    const last=samples.at(-1)
    if(!last||now-last.at>=3000){pause();return prev}
    const first=samples[0],span=Math.min(3000,now-first.at)
    if(last.at-first.at<200||span<600)return prev||{mode:'waiting'}
    const next=samples[1]
    const before=first.count+(next.count-first.count)*Math.max(0,now-3000-first.at)/(next.at-first.at)
    const rate=(last.count-before)*1000/span
    return rate>0&&Number.isFinite(rate)?{mode:'live',rate}:prev
  }
  return {read,finish,add,clear,pause,forget(){settled=null},pending:()=>!!samples.length}
}
function dewReading(view){
  const {mode='idle',rate}=view||{}
  const shown=Number.isFinite(rate)&&rate>0
  const value=!shown?'—':(mode==='live'?'≈':'')+(rate<.1?'<0.1':rate>=1000?(rate/1000).toFixed(1)+'k':rate.toFixed(rate<100&&(mode==='live'||!Number.isInteger(rate))?1:0))
  const note=({live:'近 3 秒估算',measured:'分段均速',held:'上段均速',waiting:'采样中',idle:'等待输出'})[mode]
  return {mode,value,note,rate:shown?rate:null}
}
// A single, already rendered model-call rate. The optional statistics module's
// aggregate billedOut includes child agents and cannot measure this conversation.
function dewRateNode(composer,id){
  const pills=composer.querySelectorAll('[data-ag-metrics-pill="1"]')
  const pill=pills[0]
  if(pills.length!==1||pill.hasAttribute('data-ag-pending')||
      pill.dataset.agCascadeId!==id||pill.dataset.agRenderedCid!==id)return null
  const nodes=pill.querySelectorAll('[data-ag-metrics-text="1"] > .ag-ring-after')
  const el=nodes[0]
  if(nodes.length!==1||el.childElementCount||el.closest('[hidden],[inert],[aria-hidden=true],[contenteditable=true]'))return null
  const m=/^\s*(\d{1,5}(?:\.\d{1,2})?)\s*tok\/s\s*$/.exec(el.textContent)
  if(!m||Number(m[1])<=0||Number(m[1])>99999)return null
  return {rate:Number(m[1]),node:el}
}
// Only measure the newly visible suffix. UI labels and duplicate hidden code
// are excluded. Retain lengths, the tokenizer's <=3 Han chars, and timing only.
function dewAssistantTail(md,seen){
  const skip='[hidden],[inert],[aria-hidden=true],button,input,textarea,select,script,style,svg,[role=button],.sr-only,[data-find-ignore],[data-step-rows],[data-testid="user-message"],[data-testid="thinking-collapsible-content"],[contenteditable=true]'
  const walker=document.createTreeWalker(md,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
    acceptNode(node){
      if(node.nodeType===3)return NodeFilter.FILTER_ACCEPT
      return node.matches(skip)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP
    }
  })
  let count=0,text='',node
  while((node=walker.nextNode())){
    const start=Math.max(0,seen-count)
    count+=node.length
    if(count>seen&&count-seen<=16384)text+=node.substringData(start,node.length-start)
  }
  return {count,text:count-seen>16384?'':text}
}
function dewSpeedMonitor(draw){
  const clock=dewSpeedClock()
  let on=false,view,composer,cid='',turn,step='',seen=0,mark=null,busy=false,old=false
  let edge={},entered=false,participated=false
  let timer=0,expiry=0,refresh=0,ra=0,watched
  const route=()=>/^\/c\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(location.pathname)?.[1]||''
  const same=()=>cid&&route()===cid&&view?.isConnected&&view.dataset.cascadeId===cid&&
    view.contains(composer)&&!view.closest('[hidden],[inert],[aria-hidden=true],[data-has-browser-hole=true]')
  const generating=()=>!!composer.querySelector('[data-testid="input-cancel-button"]:not([hidden],[disabled])')
  const show=()=>{
    const reading=clock.read(performance.now())
    draw(dewReading(reading||(busy?{mode:'waiting'}:null)))
  }
  function stopText(){
    clearTimeout(timer);timer=0;watched=null;output.disconnect()
    mounting.disconnect();seen=0;step='';edge={};clock.pause()
  }
  function reset(){
    stopText();identity.disconnect();controls.disconnect();rates.disconnect()
    cancelAnimationFrame(ra);ra=0;clearTimeout(expiry);clearTimeout(refresh);refresh=0
    view=composer=turn=mark=null;cid='';busy=old=false
    entered=participated=false
    clock.clear();show()
  }
  function bindRate(){
    rates.disconnect()
    const pill=composer.querySelector('[data-ag-metrics-pill="1"]')
    if(pill)rates.observe(pill,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['data-ag-cascade-id','data-ag-rendered-cid','data-ag-pending']})
  }
  function status(){
    if(!same()){sync(on);return}
    const now=performance.now()
    const running=generating()
    const latest=running?view.querySelector('[data-turn-content="latest"]'):null
    const start=running&&(!busy||turn&&latest&&turn!==latest)
    if(start){
      stopText();clearTimeout(expiry);clock.clear()
      old=!!mark
    }
    busy=running
    if(busy)participated=true
    turn=latest
    const metric=dewRateNode(composer,cid)
    if(!metric){
      if(!old){mark=null;clock.forget()}
    }else if(!entered&&busy){
      // Joining a running response must not attribute the previous call to it.
      mark=metric;old=true
    }else if(!mark||mark.rate!==metric.rate||(!busy&&old&&mark.node!==metric.node)){
      const history=!participated
      clock.finish(metric.rate,now,history)
      clearTimeout(expiry)
      if(!history)expiry=setTimeout(()=>{if(same())show();else sync(on)},6005)
      mark=metric;old=false
    }else if(!old)mark=metric
    entered=true
    if(!busy||document.hidden)stopText()
    else if(start||!watched||!watched.isConnected)sample()
    show()
  }
  function request(){
    if(on&&!refresh)refresh=setTimeout(()=>{refresh=0;bindRate();status()},48)
  }
  const controls=new MutationObserver(request),rates=new MutationObserver(request)
  const identity=new MutationObserver(()=>sync(on))
  function schedule(){
    if(!timer&&busy&&!document.hidden)timer=setTimeout(sample,360)
  }
  const output=new MutationObserver(schedule)
  // The Stop button can mount before the answer, and a new turn can replace
  // the old tree without changing the composer. Watch structure, never text,
  // until the newest assistant container exists. Then watch only its ancestors.
  const mounting=new MutationObserver(()=>{
    if(!watched?.isConnected||!turn?.contains(watched)||turn.dataset.turnContent!=='latest')schedule()
  })
  function watchAnswer(answer){
    mounting.disconnect();output.disconnect();watched=answer
    if(!answer){
      const viewport=view.querySelector('[data-testid="autoscroll-viewport"]')||view
      mounting.observe(viewport,{childList:true,subtree:true,attributes:true,attributeFilter:['data-turn-content']})
      return
    }
    output.observe(answer,{subtree:true,childList:true,characterData:true})
    for(let node=answer.parentElement;node&&node!==view;node=node.parentElement)
      mounting.observe(node,{childList:true,attributes:true,attributeFilter:['data-turn-content']})
    mounting.observe(view,{childList:true})
  }
  function sample(){
    clearTimeout(timer);timer=0
    if(!same()){sync(on);return}
    if(!busy||document.hidden)return
    if(!generating()){status();return}
    const latest=view.querySelector('[data-turn-content="latest"]')
    if(latest&&turn&&latest!==turn){status();return}
    if(latest)turn=latest
    const answer=latest?.querySelector('[data-testid="agent-response"]')
    if(!answer||answer!==watched)watchAnswer(answer)
    // Direct answer steps only. No transcript traversal, editor, user, tool
    // detail, hidden copies of code, or collapsible thought sections.
    const tail=answer?.querySelector(':scope > [data-step-list]')?.lastElementChild
    const id=tail?.dataset.stepIndex
    const md=tail?.querySelector('[data-markdown-root]')
    if(md&&/^\d{1,10}$/.test(id)&&!md.closest('[hidden],[inert],[aria-hidden=true],[data-step-rows],[data-find-ignore],[contenteditable=true],[data-testid="user-message"],[data-testid="thinking-collapsible-content"],[data-testid="worked-for-collapsible"]')&&
       md.checkVisibility({visibilityProperty:true,opacityProperty:true})){
      if(id!==step){seen=0;step=id;edge={};clock.pause()}
      const delta=dewAssistantTail(md,seen)
      if(delta.count>seen){
        if(delta.text)clock.add(leafTokenWeight(delta.text,edge),performance.now())
        else {edge={};clock.pause()}
        seen=delta.count
      }
    }
    show()
    if(clock.pending())schedule()
    else edge={}
  }
  function sync(enabled){
    if(on!==enabled){
      on=enabled
      const method=on?'addEventListener':'removeEventListener'
      document[method]('visibilitychange',visible)
      window[method]('popstate',navigated)
      window.navigation?.[method]('currententrychange',navigated)
      if(!on){reset();return}
    }
    if(!on)return
    const next=route()
    const candidates=next?[...document.querySelectorAll('[data-main-content-body] [data-testid="conversation-view"][data-cascade-id]')].filter(n=>
      n.dataset.cascadeId===next&&!n.closest('[inert],[hidden],[aria-hidden=true],[data-has-browser-hole=true]')):[]
    const area=candidates.length===1?candidates[0]:null
    const input=area?.querySelector('.surface-composer')
    if(!input||input.closest('[data-testid="conversation-view"]')!==area){if(view)reset();return}
    if(view!==area||composer!==input||cid!==next){
      reset();view=area;composer=input;cid=next
      identity.observe(view,{attributes:true,attributeFilter:['data-cascade-id','data-chat-drop-id','hidden','aria-hidden','inert']})
      controls.observe(input,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
      bindRate()
    }
    status()
  }
  function navigated(){
    if(!same())reset()
    if(!ra)ra=requestAnimationFrame(()=>{ra=0;sync(on)})
  }
  function visible(){stopText();sync(on)}
  return {sync,dispose(){sync(false)}}
}
// The same component is used in the settings pane and on the print.
function dewSpeedUI(ui,parent){
  const {el}=ui
  const box=el('div',parent,'dew-speed')
  box.setAttribute('role','group')
  const line=el('div',box,'speed-line')
  el('span',line,'speed-title','输出速度')
  const value=el('strong',line,'speed-value','—')
  el('span',line,'speed-unit','t/s')
  const foot=el('div',box,'speed-foot')
  const note=el('span',foot,'speed-note')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 64 14');svg.setAttribute('aria-hidden','true')
  const plot=document.createElementNS(svg.namespaceURI,'polyline')
  svg.appendChild(plot);foot.appendChild(svg)
  const bars=[]
  let last
  function paint(reading){
    if(last===reading||!reading)return
    const {mode,note:caption,value:text,rate}=reading
    if(mode!=='live')bars.length=0
    else {
      bars.push(rate)
      if(bars.length>16)bars.shift()
    }
    last=reading
    box.dataset.mode=mode
    box.setAttribute('aria-label','输出速度 '+text+' t/s · '+caption)
    value.textContent=text
    note.textContent=caption
    const peak=Math.max(1,...bars)
    plot.setAttribute('points',bars.length<2?'0,12 64,12':bars.map((v,i)=>
      (i*64/(bars.length-1)).toFixed(2)+','+(12-v/peak*10).toFixed(1)).join(' '))
  }
  return {box,paint}
}
/* Offline city index · public-wheels/china-cities · adapted by LeafVein
MIT License

Copyright (c) 2017 Drfish

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Chinese city, province, search keys, representative latitude and longitude.
// public-wheels/china-cities, MIT, Copyright (c) 2017 Drfish. License above.
// Keep city-level rows, use Yuzhong for central Chongqing, add search aliases, round to 0.01°.
function leafCities(){
  return [
    ["北京","北京","beijing",39.9,116.41],
    ["东城","北京","dongcheng",39.92,116.42],
    ["西城","北京","xicheng",39.92,116.37],
    ["上海","上海","shanghai",31.23,121.47],
    ["黄浦","上海","huangpu",31.22,121.49],
    ["长宁","上海","changning",31.22,121.42],
    ["静安","上海","jingan",31.23,121.45],
    ["普陀","上海","putuo",31.24,121.39],
    ["虹口","上海","hongkou",31.26,121.49],
    ["杨浦","上海","yangpu",31.27,121.52],
    ["天津","天津","tianjin",39.13,117.19],
    ["和平","天津","heping",39.12,117.2],
    ["河东","天津","hedong",39.12,117.23],
    ["河西","天津","hexi",39.1,117.22],
    ["南开","天津","nankai",39.12,117.16],
    ["河北","天津","hebei",39.16,117.2],
    ["红桥","天津","hongqiao",39.18,117.16],
    ["重庆","重庆","chongqing",29.56,106.56],
    ["渝中","重庆","yuzhong",29.56,106.56],
    ["大渡口","重庆","dadukou",29.48,106.49],
    ["江北","重庆","jiangbei",29.58,106.53],
    ["沙坪坝","重庆","shapingba",29.54,106.45],
    ["九龙坡","重庆","jiulongpo",29.52,106.48],
    ["南岸","重庆","nanan",29.52,106.56],
    ["开州","重庆","kaizhou",31.17,108.41],
    ["哈尔滨","黑龙江","haerbin harbin",45.76,126.64],
    ["齐齐哈尔","黑龙江","qiqihaer",47.34,123.96],
    ["牡丹江","黑龙江","mudanjiang",44.58,129.62],
    ["佳木斯","黑龙江","jiamusi",46.81,130.36],
    ["绥化","黑龙江","suihua",46.64,126.99],
    ["黑河","黑龙江","heihe",50.25,127.5],
    ["大兴安岭","黑龙江","daxinganling",52.34,124.71],
    ["伊春","黑龙江","yichun",47.73,128.9],
    ["大庆","黑龙江","daqing",46.59,125.11],
    ["七台河","黑龙江","qitaihe",45.77,131.02],
    ["鸡西","黑龙江","jixi",45.3,130.98],
    ["鹤岗","黑龙江","hegang",47.33,130.28],
    ["双鸭山","黑龙江","shuangyashan",46.64,131.16],
    ["长春","吉林","changchun",43.89,125.32],
    ["吉林","吉林","jilin",43.84,126.55],
    ["延边","吉林","yanbian",42.9,129.51],
    ["四平","吉林","siping",43.17,124.37],
    ["通化","吉林","tonghua",41.72,125.94],
    ["白城","吉林","baicheng",45.62,122.84],
    ["辽源","吉林","liaoyuan",42.9,125.15],
    ["松原","吉林","songyuan",45.12,124.82],
    ["白山","吉林","baishan",41.94,126.43],
    ["沈阳","辽宁","shenyang",41.8,123.43],
    ["大连","辽宁","dalian",38.91,121.62],
    ["鞍山","辽宁","anshan",41.11,123],
    ["抚顺","辽宁","fushun",41.92,124.1],
    ["本溪","辽宁","benxi",41.3,123.77],
    ["丹东","辽宁","dandong",40.12,124.38],
    ["锦州","辽宁","jinzhou",41.12,121.14],
    ["营口","辽宁","yingkou",40.67,122.24],
    ["阜新","辽宁","fuxin",42.06,121.74],
    ["辽阳","辽宁","liaoyang",41.27,123.18],
    ["铁岭","辽宁","tieling",42.22,123.73],
    ["朝阳","辽宁","chaoyang",41.58,120.45],
    ["盘锦","辽宁","panjin",41.12,122.07],
    ["葫芦岛","辽宁","huludao",40.76,120.86],
    ["呼和浩特","内蒙古","huhehaote",40.82,111.67],
    ["包头","内蒙古","baotou",40.66,109.84],
    ["乌海","内蒙古","wuhai",39.67,106.83],
    ["乌兰察布","内蒙古","wulanchabu",41.03,113.11],
    ["通辽","内蒙古","tongliao",43.62,122.26],
    ["赤峰","内蒙古","chifeng",42.28,118.96],
    ["鄂尔多斯","内蒙古","eerduosi",39.82,109.99],
    ["巴彦淖尔","内蒙古","bayannaoer",40.76,107.42],
    ["锡林郭勒","内蒙古","xilinguole",43.94,116.09],
    ["呼伦贝尔","内蒙古","hulunbeier",49.22,119.76],
    ["兴安盟","内蒙古","xinganmeng",46.08,122.07],
    ["阿拉善盟","内蒙古","alashanmeng",38.84,105.71],
    ["石家庄","河北","shijiazhuang",38.05,114.5],
    ["保定","河北","baoding",38.87,115.48],
    ["张家口","河北","zhangjiakou",40.81,114.88],
    ["承德","河北","chengde",40.98,117.94],
    ["唐山","河北","tangshan",39.64,118.18],
    ["廊坊","河北","langfang",39.52,116.7],
    ["沧州","河北","cangzhou",38.31,116.86],
    ["衡水","河北","hengshui",37.74,115.67],
    ["邢台","河北","xingtai",37.05,114.56],
    ["邯郸","河北","handan",36.61,114.49],
    ["秦皇岛","河北","qinhuangdao",39.94,119.59],
    ["太原","山西","taiyuan",37.86,112.55],
    ["大同","山西","datong",40.09,113.3],
    ["阳泉","山西","yangquan",37.86,113.58],
    ["晋中","山西","jinzhong",37.7,112.74],
    ["长治","山西","changzhi",36.19,113.11],
    ["晋城","山西","jincheng",35.5,112.85],
    ["临汾","山西","linfen",36.08,111.52],
    ["运城","山西","yuncheng",35.02,111],
    ["朔州","山西","shuozhou",39.33,112.43],
    ["忻州","山西","xinzhou",38.42,112.73],
    ["吕梁","山西","lvliang",37.52,111.13],
    ["西安","陕西","xian",34.26,108.95],
    ["咸阳","陕西","xianyang",34.33,108.71],
    ["延安","陕西","yanan",36.6,109.49],
    ["榆林","陕西","yulin",38.29,109.74],
    ["渭南","陕西","weinan",34.5,109.5],
    ["商洛","陕西","shangluo",33.87,109.94],
    ["安康","陕西","ankang",32.69,109.03],
    ["汉中","陕西","hanzhong",33.08,107.03],
    ["宝鸡","陕西","baoji",34.37,107.14],
    ["铜川","陕西","tongchuan",34.92,108.98],
    ["杨凌","陕西","yangling",34.28,108.07],
    ["济南","山东","jinan",36.68,117],
    ["青岛","山东","qingdao",36.08,120.36],
    ["淄博","山东","zibo",36.81,118.05],
    ["德州","山东","dezhou",37.45,116.31],
    ["烟台","山东","yantai",37.54,121.39],
    ["潍坊","山东","weifang",36.71,119.11],
    ["济宁","山东","jining",35.42,116.59],
    ["泰安","山东","taian",36.19,117.13],
    ["临沂","山东","linyi",35.07,118.33],
    ["菏泽","山东","heze",35.25,115.47],
    ["滨州","山东","binzhou",37.38,118.02],
    ["东营","山东","dongying",37.46,118.51],
    ["威海","山东","weihai",37.51,122.12],
    ["枣庄","山东","zaozhuang",34.86,117.56],
    ["日照","山东","rizhao",35.43,119.46],
    ["莱芜","山东","laiwu",36.21,117.68],
    ["聊城","山东","liaocheng",36.46,115.98],
    ["乌鲁木齐","新疆","wulumuqi urumqi",43.79,87.62],
    ["克拉玛依","新疆","kelamayi",45.6,84.87],
    ["石河子","新疆","shihezi",44.31,86.04],
    ["昌吉","新疆","changji",44.01,87.3],
    ["吐鲁番","新疆","tulufan",42.95,89.18],
    ["巴音郭楞","新疆","bayinguoleng",41.77,86.15],
    ["阿拉尔","新疆","alaer",40.54,81.29],
    ["阿克苏","新疆","akesu",41.17,80.27],
    ["喀什","新疆","kashi",39.47,75.99],
    ["伊犁","新疆","yili",43.92,81.32],
    ["塔城","新疆","tacheng",46.75,82.98],
    ["哈密","新疆","hami",42.83,93.51],
    ["和田","新疆","hetian",37.11,79.93],
    ["阿勒泰","新疆","aletai",47.85,88.14],
    ["克州","新疆","kezhou",39.71,76.18],
    ["博尔塔拉","新疆","boertala",44.9,82.07],
    ["图木舒克","新疆","tumushuke",39.87,79.08],
    ["五家渠","新疆","wujiaqu",44.17,87.53],
    ["铁门关","新疆","tiemenguan",41.83,85.5],
    ["拉萨","西藏","lasa lhasa",29.66,91.13],
    ["日喀则","西藏","rikaze",29.27,88.89],
    ["山南","西藏","shannan",29.24,91.77],
    ["林芝","西藏","linzhi",29.65,94.36],
    ["昌都","西藏","changdu",31.14,97.18],
    ["那曲","西藏","naqu",31.48,92.06],
    ["阿里","西藏","ali",32.5,80.11],
    ["西宁","青海","xining",36.62,101.78],
    ["海东","青海","haidong",36.5,102.1],
    ["黄南","青海","huangnan",35.52,102.02],
    ["海南","青海","hainan",36.28,100.62],
    ["果洛","青海","guoluo",34.47,100.24],
    ["玉树","青海","yushu",33,97.01],
    ["海西","青海","haixi",37.85,95.36],
    ["海北","青海","haibei",36.96,100.9],
    ["兰州","甘肃","lanzhou",36.06,103.82],
    ["定西","甘肃","dingxi",35.58,104.63],
    ["平凉","甘肃","pingliang",35.54,106.68],
    ["庆阳","甘肃","qingyang",35.73,107.64],
    ["武威","甘肃","wuwei",37.93,102.63],
    ["金昌","甘肃","jinchang",38.51,102.19],
    ["张掖","甘肃","zhangye",38.93,100.46],
    ["酒泉","甘肃","jiuquan",39.74,98.51],
    ["天水","甘肃","tianshui",34.58,105.72],
    ["陇南","甘肃","longnan",33.39,104.93],
    ["临夏","甘肃","linxia",35.6,103.21],
    ["甘南","甘肃","gannan",34.99,102.91],
    ["白银","甘肃","baiyin",36.55,104.17],
    ["嘉峪关","甘肃","jiayuguan",39.79,98.28],
    ["银川","宁夏","yinchuan",38.47,106.28],
    ["石嘴山","宁夏","shizuishan",39.01,106.38],
    ["吴忠","宁夏","wuzhong",37.99,106.2],
    ["固原","宁夏","guyuan",36,106.29],
    ["中卫","宁夏","zhongwei",37.51,105.19],
    ["郑州","河南","zhengzhou",34.76,113.67],
    ["安阳","河南","anyang",36.1,114.35],
    ["新乡","河南","xinxiang",35.19,113.81],
    ["许昌","河南","xuchang",34.02,113.83],
    ["平顶山","河南","pingdingshan",33.74,113.31],
    ["信阳","河南","xinyang",32.12,114.08],
    ["南阳","河南","nanyang",33,112.54],
    ["开封","河南","kaifeng",34.8,114.34],
    ["洛阳","河南","luoyang",34.66,112.43],
    ["商丘","河南","shangqiu",34.44,115.65],
    ["焦作","河南","jiaozuo",35.24,113.24],
    ["鹤壁","河南","hebi",35.75,114.3],
    ["濮阳","河南","puyang",35.77,115.04],
    ["周口","河南","zhoukou",33.62,114.65],
    ["漯河","河南","luohe",33.58,114.03],
    ["驻马店","河南","zhumadian",32.98,114.02],
    ["三门峡","河南","sanmenxia",34.78,111.19],
    ["济源","河南","jiyuan",35.09,112.59],
    ["南京","江苏","nanjing",32.04,118.77],
    ["无锡","江苏","wuxi",31.57,120.3],
    ["镇江","江苏","zhenjiang",32.2,119.45],
    ["苏州","江苏","suzhou",31.3,120.62],
    ["南通","江苏","nantong",32.02,120.86],
    ["扬州","江苏","yangzhou",32.39,119.42],
    ["盐城","江苏","yancheng",33.38,120.14],
    ["徐州","江苏","xuzhou",34.26,117.18],
    ["淮安","江苏","huaian",33.6,119.02],
    ["连云港","江苏","lianyungang",34.6,119.18],
    ["常州","江苏","changzhou",31.77,119.95],
    ["泰州","江苏","taizhou",32.48,119.92],
    ["宿迁","江苏","suqian",33.96,118.28],
    ["武汉","湖北","wuhan",30.58,114.3],
    ["襄阳","湖北","xiangyang",32.04,112.14],
    ["鄂州","湖北","ezhou",30.4,114.89],
    ["孝感","湖北","xiaogan",30.93,113.93],
    ["黄冈","湖北","huanggang",30.45,114.88],
    ["黄石","湖北","huangshi",30.22,115.08],
    ["咸宁","湖北","xianning",29.83,114.33],
    ["荆州","湖北","jingzhou",30.33,112.24],
    ["宜昌","湖北","yichang",30.7,111.29],
    ["恩施","湖北","enshi",30.28,109.49],
    ["十堰","湖北","shiyan",32.65,110.79],
    ["神农架","湖北","shennongjia",31.74,110.67],
    ["随州","湖北","suizhou",31.72,113.37],
    ["荆门","湖北","jingmen",31.04,112.2],
    ["天门","湖北","tianmen",30.65,113.17],
    ["仙桃","湖北","xiantao",30.36,113.45],
    ["潜江","湖北","qianjiang",30.42,112.9],
    ["杭州","浙江","hangzhou",30.29,120.15],
    ["湖州","浙江","huzhou",30.87,120.1],
    ["嘉兴","浙江","jiaxing",30.76,120.75],
    ["宁波","浙江","ningbo",29.87,121.55],
    ["绍兴","浙江","shaoxing",30,120.58],
    ["台州","浙江","taizhou",28.66,121.43],
    ["温州","浙江","wenzhou",28,120.67],
    ["丽水","浙江","lishui",28.45,119.92],
    ["金华","浙江","jinhua",29.09,119.65],
    ["衢州","浙江","quzhou",28.94,118.87],
    ["舟山","浙江","zhoushan",30.02,122.11],
    ["合肥","安徽","hefei",31.86,117.28],
    ["蚌埠","安徽","bengbu",32.94,117.36],
    ["芜湖","安徽","wuhu",31.33,118.38],
    ["淮南","安徽","huainan",32.65,117.02],
    ["马鞍山","安徽","maanshan",31.69,118.51],
    ["安庆","安徽","anqing",30.51,117.04],
    ["宿州","安徽","suzhou",33.63,116.98],
    ["阜阳","安徽","fuyang",32.9,115.82],
    ["亳州","安徽","bozhou",33.87,115.78],
    ["黄山","安徽","huangshan",29.71,118.32],
    ["滁州","安徽","chuzhou",32.3,118.32],
    ["淮北","安徽","huaibei",33.97,116.79],
    ["铜陵","安徽","tongling",30.93,117.82],
    ["宣城","安徽","xuancheng",30.95,118.76],
    ["六安","安徽","luan",31.75,116.51],
    ["池州","安徽","chizhou",30.66,117.49],
    ["福州","福建","fuzhou",26.08,119.31],
    ["厦门","福建","xiamen",24.49,118.11],
    ["宁德","福建","ningde",26.66,119.53],
    ["莆田","福建","putian",25.43,119.01],
    ["泉州","福建","quanzhou",24.91,118.59],
    ["漳州","福建","zhangzhou",24.51,117.66],
    ["龙岩","福建","longyan",25.09,117.03],
    ["三明","福建","sanming",26.27,117.64],
    ["南平","福建","nanping",26.64,118.18],
    ["钓鱼岛","福建","diaoyudao",25.73,123.46],
    ["南昌","江西","nanchang",28.68,115.89],
    ["九江","江西","jiujiang",29.71,115.99],
    ["上饶","江西","shangrao",28.44,117.97],
    ["抚州","江西","fuzhou",27.98,116.36],
    ["宜春","江西","yichun",27.8,114.39],
    ["吉安","江西","jian",27.11,114.99],
    ["赣州","江西","ganzhou",25.85,114.94],
    ["景德镇","江西","jingdezhen",29.29,117.21],
    ["萍乡","江西","pingxiang",27.62,113.85],
    ["新余","江西","xinyu",27.81,114.93],
    ["鹰潭","江西","yingtan",28.24,117.03],
    ["长沙","湖南","changsha",28.19,112.98],
    ["湘潭","湖南","xiangtan",27.83,112.94],
    ["株洲","湖南","zhuzhou",27.84,113.15],
    ["衡阳","湖南","hengyang",26.9,112.61],
    ["郴州","湖南","chenzhou",25.79,113.03],
    ["常德","湖南","changde",29.04,111.69],
    ["益阳","湖南","yiyang",28.57,112.36],
    ["娄底","湖南","loudi",27.73,112.01],
    ["邵阳","湖南","shaoyang",27.24,111.47],
    ["岳阳","湖南","yueyang",29.37,113.13],
    ["张家界","湖南","zhangjiajie",29.13,110.48],
    ["怀化","湖南","huaihua",27.55,109.98],
    ["永州","湖南","yongzhou",26.43,111.61],
    ["湘西","湖南","xiangxi",28.31,109.74],
    ["贵阳","贵州","guiyang",26.58,106.71],
    ["遵义","贵州","zunyi",27.71,106.94],
    ["安顺","贵州","anshun",26.25,105.93],
    ["黔南","贵州","qiannan",26.26,107.52],
    ["黔东南","贵州","qiandongnan",26.58,107.98],
    ["铜仁","贵州","tongren",27.72,109.19],
    ["毕节","贵州","bijie",27.3,105.29],
    ["六盘水","贵州","liupanshui",26.58,104.85],
    ["黔西南","贵州","qianxinan",25.09,104.9],
    ["成都","四川","chengdu",30.66,104.07],
    ["攀枝花","四川","panzhihua",26.58,101.72],
    ["自贡","四川","zigong",29.35,104.77],
    ["绵阳","四川","mianyang",31.46,104.74],
    ["南充","四川","nanchong",30.8,106.08],
    ["达州","四川","dazhou",31.21,107.5],
    ["遂宁","四川","suining",30.51,105.57],
    ["广安","四川","guangan",30.46,106.63],
    ["巴中","四川","bazhong",31.86,106.75],
    ["泸州","四川","luzhou",28.89,105.44],
    ["宜宾","四川","yibin",28.76,104.63],
    ["内江","四川","neijiang",29.59,105.07],
    ["资阳","四川","ziyang",30.12,104.64],
    ["乐山","四川","leshan",29.58,103.76],
    ["眉山","四川","meishan",30.05,103.83],
    ["凉山","四川","liangshan",27.89,102.26],
    ["雅安","四川","yaan",29.99,103],
    ["甘孜","四川","ganzi",30.05,101.96],
    ["阿坝","四川","aba",31.9,102.22],
    ["德阳","四川","deyang",31.13,104.4],
    ["广元","四川","guangyuan",32.43,105.83],
    ["广州","广东","guangzhou",23.13,113.28],
    ["韶关","广东","shaoguan",24.8,113.59],
    ["惠州","广东","huizhou",23.08,114.41],
    ["梅州","广东","meizhou",24.3,116.12],
    ["汕头","广东","shantou",23.37,116.71],
    ["深圳","广东","shenzhen",22.55,114.09],
    ["珠海","广东","zhuhai",22.22,113.55],
    ["佛山","广东","foshan",23.03,113.12],
    ["肇庆","广东","zhaoqing",23.05,112.47],
    ["湛江","广东","zhanjiang",21.27,110.36],
    ["江门","广东","jiangmen",22.59,113.09],
    ["河源","广东","heyuan",23.75,114.7],
    ["清远","广东","qingyuan",23.69,113.05],
    ["云浮","广东","yunfu",22.93,112.04],
    ["潮州","广东","chaozhou",23.66,116.63],
    ["东莞","广东","dongguan",23.05,113.75],
    ["中山","广东","zhongshan",22.52,113.38],
    ["阳江","广东","yangjiang",21.86,111.98],
    ["揭阳","广东","jieyang",23.54,116.36],
    ["茂名","广东","maoming",21.66,110.92],
    ["汕尾","广东","shanwei",22.77,115.36],
    ["昆明","云南","kunming",25.04,102.71],
    ["大理","云南","dali",25.59,100.23],
    ["红河","云南","honghe",23.37,103.38],
    ["曲靖","云南","qujing",25.5,103.8],
    ["保山","云南","baoshan",25.11,99.17],
    ["文山","云南","wenshan",23.37,104.24],
    ["玉溪","云南","yuxi",24.35,102.54],
    ["楚雄","云南","chuxiong",25.04,101.55],
    ["普洱","云南","puer",22.78,100.97],
    ["昭通","云南","zhaotong",27.34,103.72],
    ["临沧","云南","lincang",23.89,100.09],
    ["怒江","云南","nujiang",25.85,98.85],
    ["迪庆","云南","diqing",27.83,99.71],
    ["丽江","云南","lijiang",26.87,100.23],
    ["德宏","云南","dehong",24.44,98.58],
    ["西双版纳","云南","xishuangbanna",22,100.8],
    ["南宁","广西","nanning",22.82,108.32],
    ["崇左","广西","chongzuo",22.4,107.35],
    ["柳州","广西","liuzhou",24.31,109.41],
    ["来宾","广西","laibin",23.73,109.23],
    ["桂林","广西","guilin",25.27,110.3],
    ["梧州","广西","wuzhou",23.47,111.3],
    ["贺州","广西","hezhou",24.41,111.55],
    ["贵港","广西","guigang",23.09,109.6],
    ["玉林","广西","yulin",22.63,110.15],
    ["百色","广西","baise",23.9,106.62],
    ["钦州","广西","qinzhou",21.97,108.62],
    ["河池","广西","hechi",24.7,108.06],
    ["北海","广西","beihai",21.47,109.12],
    ["防城港","广西","fangchenggang",21.61,108.35],
    ["海口","海南","haikou",20.03,110.33],
    ["三亚","海南","sanya",18.25,109.51],
    ["东方","海南","dongfang",19.1,108.65],
    ["临高","海南","lingao",19.91,109.69],
    ["澄迈","海南","chengmai",19.74,110.01],
    ["儋州","海南","danzhou",19.52,109.58],
    ["昌江","海南","changjiang",19.26,109.05],
    ["白沙","海南","baisha",19.22,109.45],
    ["琼中","海南","qiongzhong",19.04,109.84],
    ["定安","海南","dingan",19.68,110.35],
    ["屯昌","海南","tunchang",19.36,110.1],
    ["琼海","海南","qionghai",19.25,110.47],
    ["文昌","海南","wenchang",19.61,110.75],
    ["保亭","海南","baoting",18.64,109.7],
    ["万宁","海南","wanning",18.8,110.39],
    ["陵水","海南","lingshui",18.51,110.04],
    ["乐东","海南","ledong",18.75,109.18],
    ["五指山","海南","wuzhishan",18.78,109.52],
    ["三沙","海南","sansha",16.83,112.35],
    ["香港","香港","xianggang hongkong",22.31,114.18],
    ["澳门","澳门","aomen macao macau",22.2,113.54],
    ["台北","台湾","taibei taipei",25.04,121.52],
    ["高雄","台湾","gaoxiong kaohsiung",22.62,120.28],
    ["台中","台湾","taizhong taichung",24.14,120.67]
  ];
}
// Apparent sunrise at a level horizon. Solar coordinates from USNO
// https://aa.usno.navy.mil/faq/sun_approx and the 90.833° zenith from
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF. Longitude is east-positive.
function leafSolar(now,latitude,longitude){
  const rad=Math.PI/180,day=86400000;
  const sinLat=Math.sin(latitude*rad),cosLat=Math.cos(latitude*rad);
  const horizon=Math.sin(.833*rad);
  function above(ms){
    const d=ms/day-10957.5; // Days from J2000 noon UTC.
    const g=(357.529+.98560028*d)*rad,mean=280.459+.98564736*d;
    const e=(23.439-.00000036*d)*rad;
    const l=(mean+1.915*Math.sin(g)+.020*Math.sin(2*g))*rad;
    const rightAscension=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l));
    const declinationSin=Math.sin(e)*Math.sin(l);
    const angle=((ms%day)/240000-180+longitude+mean)*rad-rightAscension;
    return sinLat*declinationSin+cosLat*Math.sqrt(1-declinationSin**2)*Math.cos(angle)+horizon;
  }

  // Crossings use UTC instants. Only the calendar labels and end of day
  // depend on the device time zone (local days can be 23 or 25 hours).
  const date=new Date(now);
  const midnight=offset=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+offset).getTime();
  const start=midnight(0),tomorrow=midnight(1),end=midnight(2);
  const step=30*60000,events=[];
  function segment(a,b){
    const before=above(a)>=0;
    if(before===(above(b)>=0))return;
    while(b-a>1){
      const mid=Math.floor((a+b)/2);
      if((above(mid)>=0)===before)a=mid;else b=mid;
    }
    if(b>=start&&b<end)events.push({at:b,tone:before?'dark':'light'});
  }
  // A very short polar day or night can fit between two samples. Split
  // at each local maximum/minimum before bracketing the two crossings.
  let left=start-step;
  for(let t=start;t<=end+step;t+=step){
    const prev=above(t-step),cur=above(t),next=above(t+step);
    const sign=cur>prev&&cur>=next?1:cur<prev&&cur<=next?-1:0;
    if(!sign)continue;
    let a=t-step,b=t+step;
    while(b-a>2){
      const third=Math.floor((b-a)/3);
      if(sign*above(a+third)<sign*above(b-third))a+=third;else b-=third;
    }
    segment(left,a+1);
    left=a+1;
  }
  if(left<end)segment(left,end);
  return {tone:above(now)>=0?'light':'dark',tomorrow,
    today:events.filter(e=>e.at<tomorrow),next:events.find(e=>e.at>now)};
}
// Adapted from LeafVein studio/appearance.js (MIT).
// Device positions use integer tenths of a degree. Only the label uses
// the offline city catalog, never the schedule itself.
function leafDevicePoint(place){
  return place?.source==='device'&&Number.isInteger(place.lat10)&&Math.abs(place.lat10)<=900&&
    Number.isInteger(place.lon10)&&Math.abs(place.lon10)<=1800;
}
function leafNearbyLabel(cities,lat,lon){
  let label='定位地点',best=30**2;
  const scale=Math.cos(lat*Math.PI/180);
  for(const [city,,,y,x] of cities){
    const distance=((y-lat)*111)**2+((x-lon)*111*scale)**2;
    if(distance<best){best=distance;label=city+'附近'}
  }
  return label;
}

function leafPlaceEditor(ui,body,catalog,getPlace,choose,onOpen,cancel){
  const {el,button,get}=ui;
  const panel=el('section',body,'place-editor');
  panel.id='lv-location';panel.hidden=true;panel.setAttribute('aria-label','日照位置');
  const solar=get('tone-solar'),change=get('location-change');
  function expanded(on){
    for(const b of [solar,change]){
      b.setAttribute('aria-controls',panel.id);
      b.setAttribute('aria-expanded',String(on));
    }
  }
  expanded(false);
  const header=el('div',panel,'place-header');
  const title=el('strong',header);
  const method=button(header,'location-method','输入经纬度');
  const back=button(header,'location-cancel','取消');
  const location=leafLocationChoice(ui,panel,choose);
  const picker=el('div',panel);
  const query=el('input',picker);
  query.id='lv-city';query.type='text';query.autocomplete='off';query.spellcheck=false;
  query.maxLength=40;query.placeholder='输入城市或拼音';query.setAttribute('aria-label','搜索城市');
  const results=el('div',picker,'city-list');
  const noMatch=el('div',picker,'place-error');
  noMatch.setAttribute('role','status');
  const custom=el('div',panel);
  const fields=el('div',custom,'place-fields');
  const coordinate=(id,label,max)=>{
    const row=el('label',fields,'',label);
    const input=el('input',row);
    input.type='number';input.step='any';input.min=-max;input.max=max;
    input.id='lv-'+id;input.required=true;input.placeholder=-max+' 至 '+max;
    input.setAttribute('aria-label',label);input.autocomplete='off';
    return input;
  };
  const lat=coordinate('latitude','纬度',90),lon=coordinate('longitude','经度',180);
  const footer=el('div',custom,'place-footer');
  el('span',footer,'','南纬、西经用负数');
  const confirm=button(footer,'location-apply','使用此位置');
  const error=el('div',panel,'place-error');error.setAttribute('role','alert');
  const bottom=el('div',panel,'place-footer');
  el('span',bottom,'','手动选址无需定位权限。');
  const forget=button(bottom,'location-forget','清除位置');
  forget.title='清除位置并跟随 AGY';
  forget.onclick=()=>choose(null);
  back.onclick=cancel;

  function search(){
    const input=query.value.toLowerCase().replace(/[\s'’·-]/g,'').replace(/省|自治区/g,'').replace(/[市县区]$/,'');
    const common=['北京','上海','广州','深圳','杭州','成都'];
    const cities=catalog();
    const exact=input?cities.filter(([name,province,keys])=>
      name===input||province+name===input||keys.split(' ').includes(input)):[];
    const matches=!input?common.map(name=>cities.find(c=>c[0]===name)):exact.length?exact:
      cities.filter(([name,province,keys])=>(province+name).includes(input)||keys.split(' ').some(k=>k.startsWith(input)));
    results.replaceChildren();
    results.hidden=!matches.length;
    noMatch.hidden=!!matches.length;
    noMatch.textContent=matches.length?'':'未找到城市。可选附近城市，或输入经纬度。';
    for(const [name,province] of matches){
      const b=el('button',results,'',name);b.type='button';
      if(name!==province)el('small',b,'',province);
      b.onclick=()=>choose(name);
    }
    results.scrollTop=0;
  }
  query.oninput=search;
  query.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){
      e.preventDefault();
      if(results.childElementCount===1)results.firstElementChild.click();
      else results.firstElementChild?.focus();
    }else if(e.key==='ArrowDown'){e.preventDefault();results.firstElementChild?.focus()}
  };
  results.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const columns=matchMedia('(max-width:294px)').matches?1:2;
    const step={ArrowUp:-columns,ArrowDown:columns,ArrowLeft:-1,ArrowRight:1}[e.key];
    const index=Array.from(results.children).indexOf(e.target)+step;
    (index<0?query:results.children[index])?.focus();
  };
  confirm.onclick=()=>{
    for(const coord of [lat,lon]){
      if(!coord.validity.valid||!Number.isFinite(coord.valueAsNumber)){
        error.textContent='请填写'+coord.min+' 至 '+coord.max+' 之间的'+(coord===lat?'纬度':'经度')+'。';
        coord.focus();return;
      }
    }
    choose([lat,lon].map(i=>Number(i.valueAsNumber.toFixed(2))));
  };
  custom.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();confirm.click()}
  };
  custom.oninput=()=>{error.textContent=''};
  function switchMethod(coords){
    title.textContent=coords?'自定位置':getPlace()?'更换位置':'选择位置';
    method.textContent=coords?'搜索城市':'输入经纬度';
    method.setAttribute('aria-label',method.textContent);
    picker.hidden=coords;custom.hidden=!coords;
    error.textContent='';
    if(!coords)search();
    (coords?lat:query).focus({preventScroll:true});
  }
  method.onclick=()=>{location.reset();switchMethod(custom.hidden)};
  function open(){
    onOpen();
    const place=getPlace();
    location.prepare(leafDevicePoint(place));
    forget.hidden=!place;
    panel.hidden=false;expanded(true);
    if(Array.isArray(place))[lat.value,lon.value]=place;
    switchMethod(Array.isArray(place));
  }
  function close(){
    if(panel.hidden)return;
    location.reset();
    panel.hidden=true;expanded(false);
    query.value=lat.value=lon.value='';
    results.replaceChildren();error.textContent='';
  }
  return {open,close,active:()=>!panel.hidden,location:location.bridge};
}

// User gestures only open the native prompt. A one-use ID binds its reply
// to the same picker, including when the renderer was replaced mid-request.
function leafLocationChoice(ui,panel,choose){
  const {el,icon,get}=ui;
  const action=el('button',panel,'locate-device');
  action.type='button';action.id='lv-location-device';
  action.setAttribute('aria-haspopup','dialog');
  icon(action,'locate');
  const label=el('span',action);
  const hint=el('small',action,'','询问后使用一次');
  icon(action,'next');
  const notice=el('div',panel,'locate-notice');
  notice.id='lv-location-feedback';notice.setAttribute('role','status');
  action.setAttribute('aria-describedby',notice.id);
  const failures={
    notShown:'定位窗口未能显示。请重试，或在下方手动选择城市。',
    denied:'Windows 未授权定位。可手动选址，或在系统的「隐私和安全性 → 位置」中检查权限。',
    cancelled:'已取消定位，可以直接选择城市。',
    busy:'另一扇窗口正在请求定位，请稍后重试。',
    timeout:'定位超时，请重试或手动选择城市。',
    unavailable:'暂时无法获取位置，请检查 Windows 定位服务，或手动选址。'
  };
  let pending=null,timer=0;
  function visible(){
    return !panel.closest('[hidden]')&&get('settings')?.open&&panel.isConnected;
  }
  function reset(cancel=true){
    clearTimeout(timer);
    const previous=pending;
    pending=null;
    action.disabled=false;
    hint.textContent='询问后使用一次';
    notice.textContent='';
    if(cancel&&previous){
      try{globalThis.__rhineDewEvent1?.(JSON.stringify({action:'location-cancel'}))}catch{}
    }
  }
  function expired(){
    const shown=pending?.phase==='waiting';
    reset();
    if(visible())notice.textContent=shown?failures.timeout:failures.notShown;
  }
  action.onclick=e=>{
    if(!e.isTrusted||!navigator.userActivation?.isActive||!visible()||pending)return;
    if(typeof globalThis.__rhineDewEvent1!=='function'){
      notice.textContent=failures.unavailable;return;
    }
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    pending={id,until:performance.now()+3000,phase:'requested'};
    action.disabled=true;
    hint.textContent='正在打开…';notice.textContent='';
    timer=setTimeout(expired,5500);
    try{globalThis.__rhineDewEvent1(JSON.stringify({action:'location'}))}
    catch{reset(false);notice.textContent=failures.unavailable}
  };
  function take(){
    if(pending?.phase!=='requested'||!visible()||document.hidden||!document.hasFocus()||
       !navigator.userActivation?.isActive||performance.now()>pending.until)return;
    pending.phase='claimed';
    return {id:pending.id,dark:panel.getRootNode().host.hasAttribute('data-dark')};
  }
  function finish(id,result){
    if(!pending||pending.id!==id||!visible())return false;
    if(pending.phase==='claimed'&&result?.status==='opening'){
      pending.phase='opening';
      clearTimeout(timer);
      timer=setTimeout(expired,8500);
      return true;
    }
    if(pending.phase==='opening'&&result?.status==='waiting'){
      pending.phase='waiting';
      clearTimeout(timer);
      timer=setTimeout(expired,145000);
      hint.textContent='等待确认…';
      notice.textContent='请在晨露定位窗口里选择是否允许。';
      return true;
    }
    if(pending.phase!=='waiting'&&!(pending.phase==='claimed'&&result?.status==='busy')&&
       !(pending.phase==='opening'&&['cancelled','notShown'].includes(result?.status)))return false;
    reset(false);
    const point={source:'device',lat10:result?.lat10,lon10:result?.lon10};
    if(result?.status==='ok'&&leafDevicePoint(point)){
      choose(point);
      return true;
    }
    notice.textContent=Object.hasOwn(failures,result?.status)?failures[result.status]:failures.unavailable;
    return false;
  }
  return {bridge:{take,finish},reset,prepare(previous){
    label.textContent=previous?'重新定位':'使用当前位置';
    action.setAttribute('aria-label',label.textContent);
  }};
}
// The AGY desktop sets its colour tokens inline. Overlay them while a Dew
// mode is selected. Do not persist host preferences, rewrite native classes
// or pin the palette that happened to be active when this window opened.
function dewWorkspaceTone(){
  const root=document.documentElement
  const attr='data-rhine-dew-tone'
  const style=document.createElement('style')
  style.id='rhine-dew-workspace-tone'
  style.textContent=`
    :root[data-rhine-dew-tone="dark"]{
      color-scheme:dark!important;
      --background:#191919!important;--foreground:#ebeae6!important;
      --sidebar:#151515!important;--shell:#151515!important;--content:#191919!important;
      --card:#242424!important;--card-border:#393937!important;
      --primary:#96bff5!important;--primary-foreground:#101921!important;
      --secondary:#30302f!important;--secondary-foreground:#dededa!important;
      --muted:#262625!important;--muted-foreground:#afafaa!important;--placeholder:#a4a49f!important;
      --border:#383836!important;--sidebar-secondary:#30302e!important;--sidebar-muted:#232322!important;
      --glass:#222221!important;--glass-border:#444441!important;--glass-highlight:#ffffff0d!important;
      --scrim:#0008!important;--onyx-frame:#191919!important;--onyx-well:#30302e!important;
      --onyx-raised:#2a2a29!important;--onyx-key:#383836!important;
      --error:#ff9390!important;--warning:#f4c078!important;--success:#9ecf89!important;--link:#99c5f6!important;
      --code-foreground:#e3d0a4!important;--editor-selection-background:#74adfa55!important;
      --editor-comment-selection-background:#74adfa38!important;
      --dew-syntax-keyword:#d5a9f5;--dew-syntax-value:#b6d99b;--dew-syntax-name:#a3cff8;
    }
    :root[data-rhine-dew-tone="light"]{
      color-scheme:light!important;
      --background:#fffefa!important;--foreground:#272923!important;
      --sidebar:#f6f5ef!important;--shell:#f6f5ef!important;--content:#fffefa!important;
      --card:#fffefa!important;--card-border:#deded5!important;
      --primary:#285f93!important;--primary-foreground:#fff!important;
      --secondary:#eeeee7!important;--secondary-foreground:#45473f!important;
      --muted:#f4f4ee!important;--muted-foreground:#656860!important;--placeholder:#74766f!important;
      --border:#e0e1d8!important;--sidebar-secondary:#e6e7df!important;--sidebar-muted:#eeeee8!important;
      --glass:#fffefa!important;--glass-border:#dcded4!important;--glass-highlight:#fff!important;
      --scrim:#20221c47!important;--onyx-frame:#f6f5ef!important;--onyx-well:#edeee6!important;
      --onyx-raised:#fffefa!important;--onyx-key:#fff!important;
      --error:#b83330!important;--warning:#91670b!important;--success:#416b39!important;--link:#225989!important;
      --code-foreground:#59472d!important;--editor-selection-background:#3672b74d!important;
      --editor-comment-selection-background:#3672b733!important;
      --dew-syntax-keyword:#784594;--dew-syntax-value:#406b34;--dew-syntax-name:#215e95;
    }
    :root[data-rhine-dew-tone]{
      --body-background:var(--background)!important;--dsw-alias-bg-layer-1:var(--background)!important;
      --onyx-selected:color-mix(in srgb,var(--foreground) 10%,var(--sidebar))!important;
      --cta:var(--primary)!important;--cta-foreground:var(--primary-foreground)!important;
    }
    :root[data-rhine-dew-tone] body{
      background-color:var(--background)!important;color:var(--foreground)!important;
      --syntax-default-fg:var(--foreground)!important;--syntax-comment:var(--muted-foreground)!important;
      --syntax-punctuation:var(--secondary-foreground)!important;--syntax-keyword:var(--dew-syntax-keyword)!important;
      --syntax-builtin:var(--dew-syntax-keyword)!important;--syntax-operator:var(--dew-syntax-keyword)!important;
      --syntax-tag:var(--dew-syntax-keyword)!important;--syntax-string:var(--dew-syntax-value)!important;
      --syntax-attr-value:var(--dew-syntax-value)!important;--syntax-number:var(--dew-syntax-value)!important;
      --syntax-function:var(--dew-syntax-name)!important;--syntax-property:var(--dew-syntax-name)!important;
      --syntax-variable:var(--foreground)!important;--syntax-class-name:var(--dew-syntax-name)!important;
      --syntax-attr-name:var(--dew-syntax-name)!important;--syntax-regex:var(--dew-syntax-value)!important;
      --syntax-constant:var(--dew-syntax-name)!important;--syntax-deleted:var(--error)!important;
      --syntax-inserted:var(--success)!important;
    }
    :root[data-rhine-dew-tone] [data-main-content-body]{
      background-color:var(--content)!important;color:var(--foreground)!important;
    }
    :root[data-rhine-dew-tone] .surface-composer{
      --ag-composer-card-bg:var(--card)!important;--ag-composer-tray-bg:var(--onyx-well)!important;
    }`
  return tone=>{
    if(!tone){
      root.removeAttribute(attr)
      style.remove()
      return
    }
    if(!style.isConnected)(document.head||root).append(style)
    if(root.getAttribute(attr)!==tone)root.setAttribute(attr,tone)
  }
}
function dewAppearance(ui,host,body,options){
  const {el,button,get}=ui
  let timer=0,signature='',tone=null,nativeDark=false,disposed=false,cities
  const catalog=()=>cities??=leafCities()
  const controller=new AbortController()
  const workspaceTone=dewWorkspaceTone()
  const choices={follow:'跟随 AGY',light:'浅色',dark:'深色',solar:'日出日落'}
  const caption=el('div',body,'caption','晨露外观')
  const status=el('span',caption,'tone-status')
  status.setAttribute('role','status')
  const tabs=el('div',body,'tabs tones')
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','晨露外观')
  for(const [id,title] of Object.entries(choices)){
    const b=button(tabs,'tone-'+id,title)
    b.onclick=()=>{
      const {place}=options.read()
      if(id==='solar'&&!place){editor.open();return}
      choose(id,place)
    }
  }
  const info=el('section',body,'daylight')
  const row=el('div',info,'skyline')
  const city=el('strong',row)
  const hours=el('span',row)
  const change=button(row,'location-change','更换')
  change.setAttribute('aria-label','更换位置')
  const hint=el('div',info,'solar-note')
  hint.setAttribute('role','status')
  const scope=el('div',body,'frame-hint')
  const editor=leafPlaceEditor(ui,body,catalog,()=>options.read().place,
    place=>choose(place?'solar':'follow',place),()=>{info.hidden=true},cancel)
  change.onclick=editor.open
  function choose(look,place){
    const editing=editor.active()
    editor.close()
    options.commit(look,place)
    if(editing)get('tone-'+look).focus({preventScroll:true})
  }
  function cancel(){
    if(!editor.active())return false
    editor.close()
    info.hidden=options.read().look!=='solar'
    ;(info.hidden?get('tone-solar'):change).focus({preventScroll:true})
    return true
  }
  function clock(ms){
    const t=new Date(ms)
    return [t.getHours(),t.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
  }
  function apply(dark=nativeDark){
    nativeDark=dark
    const current=tone===null?dark:tone==='dark'
    host.toggleAttribute('data-dark',current)
    const label=current?'当前深色':'当前浅色'
    if(status.textContent!==label)status.textContent=label
    const note=options.read().custom?'整个工作区跟随明暗，自定义壁纸保持原色。':'整个工作区、内置壁纸和晨露面板一起切换。'
    if(scope.textContent!==note)scope.textContent=note
    scope.hidden=tone===null
  }
  function render(){
    clearTimeout(timer)
    if(disposed)return
    const {look,place}=options.read()
    tone=look==='follow'?null:look
    info.hidden=look!=='solar'||editor.active()
    if(look==='solar'){
      const [name,lat,lon]=Array.isArray(place)?['自定位置',...place]:(()=>{
        if(leafDevicePoint(place)){
          const a=place.lat10/10,b=place.lon10/10
          return [leafNearbyLabel(catalog(),a,b),a,b]
        }
        const [label,,,a,b]=catalog().find(row=>row[0]===place)
        return [label,a,b]
      })()
      const {today,tomorrow,next,tone:daylight}=leafSolar(Date.now(),lat,lon)
      tone=daylight
      city.textContent=name
      hours.textContent=today.length?today.map(e=>(e.tone==='light'?'日出 ':'日落 ')+clock(e.at)).join('  '):
        tone==='light'?'全天日照':'全天无日出'
      hint.textContent=next?((next.at<tomorrow?'今天':'明天')+' '+clock(next.at)+' 转为'+choices[next.tone]+' · 设备时间'):
        '明天没有日出日落，保持'+choices[tone]
      const due=Math.min(tomorrow,next?.at??Infinity)
      timer=setTimeout(recheck,Math.max(1,Math.min(1800000,due-Date.now())))
    }else{
      city.textContent=hours.textContent=hint.textContent=''
    }
    workspaceTone(tone)
    if(!tone&&document.body){
      const bg=getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)
      nativeDark=bg&&bg[3]!=='0'?(.21*bg[0]+.72*bg[1]+.07*bg[2]<128):
        document.documentElement.matches('.dark,[data-ag-theme-mode="dark"]')||document.body.matches('.dark,.theme-dark')
    }
    for(const id of Object.keys(choices))get('tone-'+id).setAttribute('aria-pressed',String(look===id))
    apply()
  }
  function sync(){
    const {look,place}=options.read()
    const next=JSON.stringify([look,place])
    if(signature===next){apply();return}
    signature=next
    if(editor.active())editor.close()
    render()
  }
  function recheck(){
    if(!disposed&&options.read().look==='solar'){
      render()
      options.refresh()
    }
  }
  for(const key of ['pageshow','focus'])window.addEventListener(key,recheck,{signal:controller.signal})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck()},{signal:controller.signal})
  return {sync,apply,cancel,open:recheck,mode:()=>tone,location:editor.location,
    close(){editor.close();info.hidden=options.read().look!=='solar'},
    dispose(){disposed=true;clearTimeout(timer);controller.abort();editor.close();workspaceTone(null)}}
}
// Both editions carry captions. Only the multilingual pack includes local MP3s.
// No page text, input values, conversation identifiers or server events.
// One monotonic clock per workspace window. Only the accumulated durations
// survive a reapplication of the print. Nothing is written to disk.
function leafWhisperClock(due,paint,active){
  const idle=180000,rest=600000;
  const key=Symbol.for('rhine.dew.foreground.v1');
  const state=document[key]??={total:0,progress:0,last:null,limit:0};
  let start=null,timer=0,quietUntil=0;
  function settle(now){
    if(start!==null){
      const delta=Math.max(0,Math.min(now,state.last+idle)-start);
      state.total+=delta;
      if(state.limit)state.progress+=delta;
      start=null;
    }
    if(state.last!==null&&now-state.last>=rest)state.progress=0;
  }
  function render(status){
    paint(Math.floor(state.total/1000),Math.ceil(Math.max(0,state.limit-state.progress)/1000),status);
  }
  function pause(reason='后台暂停'){
    clearTimeout(timer);timer=0;
    settle(performance.now());
    render(reason);
  }
  function run(){
    timer=0;
    if(!active())return pause();
    const now=performance.now();
    settle(now);
    const gap=now-state.last;
    if(gap>=idle){
      render('空闲暂停');
      if(state.progress&&gap<rest)timer=setTimeout(run,Math.ceil(rest-gap));
      return;
    }
    if(state.limit&&state.progress>=state.limit&&now>=quietUntil){
      if(due())state.progress=0;
      else quietUntil=now+1000; // Settings or an app dialog still has focus.
    }
    start=now;
    render('');
    const remaining=state.limit-state.progress;
    const next=state.limit?(remaining>0?remaining:quietUntil-now):Infinity;
    timer=setTimeout(run,Math.ceil(Math.min(1000-state.total%1000,idle-gap,next)));
  }
  function setLimit(minutes){
    settle(performance.now());
    clearTimeout(timer);timer=0;
    const limit=minutes*60000;
    if(state.limit!==limit){state.limit=limit;state.progress=0;quietUntil=0}
  }
  function touch(typing=false){
    const now=performance.now();
    if(typing)quietUntil=now+2500;
    // Key repeat and wheel bursts do not write to the DOM or reset a timer.
    if(start!==null&&now-state.last<idle){state.last=now;return}
    clearTimeout(timer);timer=0;
    settle(now);state.last=now;
    run();
  }
  return {setLimit,touch,pause};
}

// AGY keeps settings in the plugin's local preference file. The panel can
// outlive a print when the workspace changes. Never pin the previous print.
function leafWhispers({ui,body,menu,read,commit,blocked,close,audioBusy}){
  const events=new AbortController();
  const watch=(host,key,fn,capture=false)=>host.addEventListener(key,fn,{capture,signal:events.signal});
  const pack=/*__LOCAL_WHISPERS__*/null;
  const {el,button}=ui;
  const intervals=[30,45,50,60,90],languages={zh:'中配',ja:'日配',en:'英配'};
  let prefs,clips,room=false,current=null,cursor=-1,repeatOnTry=false;
  let order=[],previous=-1;
  function sync(){
    const p=read();
    const voice=p.voice??'ja';
    const enabled=p.whispers===true,timer=p.showTimer===true;
    const minutes=intervals.includes(p.whisperMinutes)?p.whisperMinutes:50;
    const volume=Number.isInteger(p.whisperVolume)&&p.whisperVolume>=0&&p.whisperVolume<=100?p.whisperVolume:35;
    if(prefs&&prefs.voice===voice&&prefs.enabled===enabled&&prefs.timer===timer&&prefs.minutes===minutes&&prefs.volume===volume)return;
    apply({voice,enabled,timer,minutes,volume});
  }
  const group=el('section',body,'whispers');
  const row=el('div',group,'switch whisper-head');
  const options=button(row,'whisper-options','缪缪的悄悄话','ripple',true);
  const summary=el('span',options);
  const test=button(row,'whisper-try',effectsOnly?'预览':'试听','play',true);
  const toggle=el('input',row);
  toggle.type='checkbox';toggle.setAttribute('role','switch');toggle.id='lv-whispers';
  toggle.setAttribute('aria-label','缪缪的悄悄话');
  const controls=el('div',group,'audio');
  controls.id='lv-whisper-controls';options.setAttribute('aria-controls',controls.id);
  function expand(show){
    controls.hidden=!show;
    options.setAttribute('aria-expanded',String(show));
  }
  expand(false);
  options.onclick=()=>expand(controls.hidden);
  const timerRow=el('label',controls,'switch whisper-timer','显示前台计时');
  const showTimer=el('input',timerRow);
  showTimer.type='checkbox';showTimer.setAttribute('role','switch');showTimer.id='lv-show-timer';
  const counters=el('div',controls,'whisper-times');
  const total=el('span',counters,'','前台累计 ');
  const elapsed=el('strong',total,'','00:00');
  const until=el('span',counters);
  const readout=el('div',document.createDocumentFragment(),'rl09-clock');
  const top=el('div',readout,'rl09-line');
  el('span',top,'rl09-caption','前台累计');
  const number=el('span',top,'rl09-number','00:00');
  const footer=el('div',readout,'rl09-line rl09-reset');
  const status=el('span',footer,'','下次提醒');
  const remaining=el('span',footer,'','50:00');
  function duration(s){
    const two=n=>String(n).padStart(2,'0');
    return (s>=3600?Math.floor(s/3600)+':':'')+two(Math.floor(s/60)%60)+':'+two(s%60);
  }
  function paint(seconds,left,paused){
    const message=paused||(!prefs.enabled?'提醒已关':left?'下次提醒':'稍后提醒');
    const time=duration(seconds),next=prefs.enabled&&left?duration(left):'';
    // Fixed-width numbers. Text updates don't disturb the artwork or its measurements.
    const write=(node,text)=>{if(node.textContent!==text)node.textContent=text};
    write(number,time);number.toggleAttribute('data-long',seconds>=3600);write(status,message);write(remaining,next);
    readout.toggleAttribute('data-paused',!!paused);
    write(elapsed,time);write(until,message+(next?' '+next:''));
  }
  const times=el('div',controls,'framing','提醒间隔');
  const choices=el('div',times,'tabs');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','提醒间隔（分钟）');
  for(const n of intervals){
    const b=button(choices,'whisper-'+n,String(n));
    b.setAttribute('aria-label',n+' 分钟');b.title=n+' 分钟';
    b.onclick=()=>{if(prefs.minutes!==n)commit({whisperMinutes:n})};
  }
  el('span',times,'','分钟');
  let slider,value;
  if(!effectsOnly){
    const level=el('div',controls,'row');
    const label=el('label',level,'','提醒音量');
    slider=el('input',level);
    slider.id='lv-whisper-volume';label.htmlFor=slider.id;
    slider.type='range';slider.min=0;slider.max=100;slider.step=1;
    value=el('span',level,'number');
  }
  const hint=el('div',controls,'note');
  const playRow=el('div',controls,'whisper-launch');
  const onPrint=button(playRow,'whisper-print',effectsOnly?'窗内预览':'窗内播放','portrait',true);
  const where=el('span',playRow);
  const result=el('div',controls,'note whisper-result');
  const reportKey=Symbol.for(effectsOnly?'rhine.dew.reminder.captions.result.v1':'rhine.dew.reminder.result.v1');
  result.setAttribute('role','status');
  function report(clip,message){
    const t=new Date();
    const time=[t.getHours(),t.getMinutes(),t.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
    result.textContent=document[reportKey]=time+'  '+clip.name+' · '+message;
    result.hidden=false;
  }
  result.textContent=document[reportKey]||'';result.hidden=!result.textContent;
  hint.id='lv-whisper-hint';toggle.setAttribute('aria-describedby',hint.id);
  const sample=el('div',group,'whisper-sample');
  const words=el('span',sample);words.setAttribute('role','status');
  const next=button(sample,'whisper-next','换一句');
  sample.hidden=true;

  // Keep captions in AGY's floating controls, above the native chat canvas.
  // The print itself sits behind the client's opaque content and can be clipped.
  const note=el('div',ui.root,'rl09-whisper');
  note.hidden=true;note.setAttribute('role','status');
  const first=el('span',note),second=el('span',note);
  const retry=effectsOnly?null:button(note,'whisper-retry','点此播放','speaker',true);
  if(retry)retry.hidden=true;
  let compact='',art='',mounted=false,frameReady=false;
  function position(){
    const before=room;
    room=!!(art&&!read().custom&&read().wallpaper!==false);
    const corner=!room||retry?.hidden===false;
    note.toggleAttribute('data-compact',corner);
    const style=corner?compact:art;
    if(note.getAttribute('style')!==style)note.setAttribute('style',style);
    if(before!==room&&menu.open)describe();
  }
  function visibility(){
    const ready=mounted&&!blocked();
    if(ready===frameReady)return;
    frameReady=ready;
    if(ready)resume();else suspend();
  }
  function anchor(rect,edge,right,tight,composer){
    mounted=!!rect;
    if(rect){
      // Float above the trigger. On very small panes the composer covers
      // the entire bottom row, so reserve its full width and height.
      let inset=Math.max(4,right);
      const side=innerWidth-inset-composer.right-8;
      const safe=Math.min(edge-(tight?47:43),side<224?composer.top-9:Infinity);
      // When there is no space above both controls, keep the bubble beside
      // the trigger and end it above the input. All dimensions are viewport px.
      const beside=safe-rect.top<104&&rect.width>=245;
      if(beside)inset+=48;
      const bottom=innerHeight-(beside?Math.min(edge,composer.top-9):safe);
      const width=Math.min(224,Math.max(1,innerWidth-inset-rect.left-6));
      compact='right:'+inset+'px;bottom:'+bottom+'px;max-width:'+width+'px';
    }
    position();visibility();
  }
  function place(geo,v,dark){
    art='';
    if(geo&&v?.show&&!v.missing&&v.opacity>0&&!ui.dialog.open){
      // AGY handles cover the inner 99% x 98% of the print. Respect
      // per-workspace offsets, client zoom, and the protected text column.
      const w=v.width/.99,h=v.height/.98;
      const x=v.left+v.width/2-.3924*w,y=v.top+v.height/2+.3062*h;
      const size=Math.min(16,Math.max(12,w*.035));
      if(w>=204&&x>=geo.rightStart&&x+w*.788<=geo.w&&y>size*2&&y+size*2<=geo.band){
        const s=geo.scale||1;
        art='left:'+(geo.left+x*s)+'px;top:'+(geo.top+y*s)+'px;width:'+w*.788*s+'px;font-size:'+size*s+'px';
      }
    }
    note.toggleAttribute('data-night',!!dark);
    position();visibility();
  }
  function describe(){
    onPrint.disabled=blocked()||!mounted;
    const clip=clips[Math.max(0,cursor)];
    const caption=(!effectsOnly&&prefs.volume?'窗内播放':'窗内预览')+' · '+clip.name;
    onPrint.lastChild.textContent=caption;
    onPrint.setAttribute('aria-label',caption);
    hint.textContent=blocked()?'提醒已暂停，有声试听暂不可用。':
      !prefs.enabled?(effectsOnly?'定时提醒已关闭，仍可预览字幕。':'定时提醒已关闭，仍可试听。'):
      '空闲 3 分钟暂停，10 分钟后重算提醒间隔。';
    where.textContent=room?'生态科上方':'双环旁';
  }
  function output(){
    const n=slider.valueAsNumber;
    slider.style.setProperty('--pct',n+'%');
    value.textContent=n?n+'%':'字幕';
    slider.setAttribute('aria-valuetext',n?n+'%':'仅字幕');
    if(current?.audio)current.audio.volume=n/100;
    if(current?.gain)current.gain.gain.value=n/100;
    if(!current)playLabel(false);
  }
  function refresh(){
    toggle.checked=prefs.enabled;showTimer.checked=prefs.timer;
    summary.textContent=prefs.enabled?prefs.minutes+' 分钟':'';
    const interval='提醒间隔 '+prefs.minutes+' 分钟';
    const title=effectsOnly?interval+'，仅字幕':languages[prefs.voice]+'，'+interval+'，'+(prefs.volume?'音量 '+prefs.volume+'%':'仅字幕');
    options.title=title;options.setAttribute('aria-label','缪缪的悄悄话设置，'+title);
    if(slider){slider.value=prefs.volume;output()}
    if(menu.open)describe();
    for(const b of choices.children)b.setAttribute('aria-pressed',String(+b.textContent===prefs.minutes));
  }
  function apply(p){
    const changed=!effectsOnly&&prefs&&p.voice!==prefs.voice;
    const reset=!prefs||p.enabled!==prefs.enabled||p.minutes!==prefs.minutes;
    const clockChanged=reset||p.timer!==prefs.timer;
    if(reset||changed)stop();
    if(changed){
      // All packs share the same order. Compare the same line on the next
      // explicit audition without restarting the clock or playing on switch.
      repeatOnTry=cursor>=0;
      words.textContent=first.textContent=second.textContent='';
      delete document[reportKey];result.textContent='';result.hidden=true;
    }
    if(!prefs||changed){
      clips=effectsOnly?pack.clips:pack[p.voice].clips;
      if(retry){
        retry.lastChild.textContent='点此播放'+languages[p.voice];
        retry.setAttribute('aria-label',retry.lastChild.textContent);
      }
    }
    prefs=p;
    if(clockChanged)clock.setLimit(p.enabled?p.minutes:0);
    refresh();
    if(clockChanged)resume();
  }
  function playLabel(playing){
    test.toggleAttribute('data-playing',playing);
    const action=playing?'停止':effectsOnly||prefs?.volume===0?'预览':'试听';
    test.lastChild.textContent=action;
    test.setAttribute('aria-label',action+'缪缪的悄悄话'+(effectsOnly?' · 仅字幕':prefs?' · '+languages[prefs.voice]:''));
  }
  function release(job){
    clearTimeout(job.watchdog);
    if(job.audio){
      const a=job.audio;job.audio=null;
      a.onended=a.onerror=a.onplaying=a.ontimeupdate=null;
      a.pause();a.removeAttribute('src');a.load();
    }
    if(job.ctx){
      job.ctx.close().catch(()=>{});job.ctx=job.gain=null;
    }
    if(job.url){URL.revokeObjectURL(job.url);job.url=null}
  }
  function stop(){
    const job=current;current=null;
    if(job){
      if(!job.fallback&&!job.done)report(job.clip,'已停止');
      clearTimeout(job.finish);clearTimeout(job.cue);release(job);
    }
    if(retry)retry.hidden=true;
    note.hidden=sample.hidden=true;position();
    playLabel(false);
  }
  function speak(clip,manual){
    stop();
    const voice=languages[prefs.voice];
    const job=current={manual,clip};
    if(manual){
      playLabel(true);
      sample.hidden=false;words.textContent=clip.first+(clip.second||'');
    }else{
      first.textContent=clip.first;second.textContent=clip.second||'';
      second.hidden=!clip.second;second.style.visibility=effectsOnly&&!clip.cue?'visible':'hidden';
      note.hidden=false;
    }
    const showSecond=()=>{if(job===current)second.style.visibility='visible'};
    function cue(){
      clearTimeout(job.cue);
      if(!manual&&clip.cue)job.cue=setTimeout(showSecond,clip.cue);
    }
    function after(ms){
      clearTimeout(job.finish);
      job.finish=setTimeout(()=>{if(current===job)stop()},ms);
    }
    function captionOnly(reason){
      if(current!==job||job.fallback)return;
      job.fallback=true;release(job);
      if(reason){
        report(clip,'未能播放'+voice+'，'+reason);
        if(manual)words.textContent+='（未能播放'+voice+'）';
        else if(retry){retry.hidden=false;position()}
      }else report(clip,'仅字幕');
      after(reason?10500:Math.max(4400,(clip.cue||0)+3500));
    }
    // Captions have their own deadline even if the audio device stalls.
    cue();
    if(effectsOnly||!prefs.volume){captionOnly('');return}
    function playing(){
      if(current!==job||job.fallback)return;
      clearTimeout(job.watchdog);cue();report(clip,voice+'播放中');
    }
    function ended(){
      if(current!==job||job.fallback)return;
      clearTimeout(job.watchdog);job.done=true;showSecond();report(clip,voice+'已播完');
      after(manual?600:2400);
    }
    report(clip,'正在准备'+voice);
    after(10500);
    job.watchdog=setTimeout(()=>captionOnly('音频未就绪'),1800);
    let bytes;
    // Some desktop builds have no usable media element for local MP3s.
    // Decode the same local clip once. Never retry a denied autoplay.
    async function decode(){
      if(current!==job||job.fallback||job.decoding)return;
      job.decoding=true;
      release(job);
      job.watchdog=setTimeout(()=>captionOnly('音频未就绪'),1500);
      try{
        const ctx=job.ctx=new AudioContext();
        const [buffer]=await Promise.all([ctx.decodeAudioData(bytes.buffer),ctx.resume()]);
        if(job!==current||job.fallback||ctx!==job.ctx)return;
        const source=ctx.createBufferSource();
        const gain=job.gain=ctx.createGain();
        gain.gain.value=prefs.volume/100;
        source.buffer=buffer;source.connect(gain);gain.connect(ctx.destination);
        source.onended=ended;source.start();playing();
      }catch{captionOnly('音频不可用')}
    }
    try{
      bytes=Uint8Array.from(atob(clip.mp3),ch=>ch.charCodeAt(0));
      job.url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      const a=job.audio=new Audio(job.url);
      a.volume=prefs.volume/100;
      a.onerror=decode;
      a.onplaying=playing;a.onended=ended;
      if(!manual&&clip.cue)a.ontimeupdate=()=>{
        if(a.currentTime*1000>=clip.cue){showSecond();a.ontimeupdate=null}
      };
      a.play().catch(e=>{
        if(job.audio!==a)return;
        if(e.name==='NotAllowedError')captionOnly('请点按播放');
        else decode();
      });
    }catch{captionOnly('音频不可用')}
  }
  if(retry)retry.onclick=()=>{
    if(current&&!current.manual&&foreground()&&!blocked())speak(current.clip,false);
  };
  function preview(nextLine=false){
    if(!menu.open||!foreground())return;
    if(!effectsOnly&&prefs.volume&&blocked()){explainMute();return}
    if(audioBusy()){showExtToast('preview',effectsOnly?'提示音正在播放，稍后再预览字幕。':'提醒正在播放，稍后再试听。');return}
    if(nextLine||!repeatOnTry)cursor=(cursor+1)%clips.length;
    repeatOnTry=false;
    describe();speak(clips[cursor],true);
  }
  test.onclick=()=>current?stop():preview();
  next.onclick=()=>preview(true);
  onPrint.onclick=()=>{
    if(!menu.open||!foreground()||audioBusy()||blocked()||dewHostPrompt())return;
    const clip=clips[Math.max(0,cursor)];
    close();speak(clip,false);
  };
  toggle.onchange=()=>{
    expand(toggle.checked);
    commit({whispers:toggle.checked});
  };
  showTimer.onchange=()=>commit({showTimer:showTimer.checked});
  if(slider){
    slider.oninput=output;
    slider.onchange=()=>commit({whisperVolume:slider.valueAsNumber});
  }
  function remind(){
    if(!prefs.enabled||menu.open||current||audioBusy()||!active()||dewHostPrompt())return false;
    for(const popup of document.querySelectorAll('dialog[open],[aria-modal=true],[role=menu]')){
      if(popup.getClientRects().length&&popup.getAttribute('aria-hidden')!=='true')return false;
    }
    if(!order.length){
      order=Array.from(clips.keys());
      for(let i=order.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [order[i],order[j]]=[order[j],order[i]];
      }
      if(order[0]===previous)[order[0],order[1]]=[order[1],order[0]];
    }
    previous=order.shift();
    speak(clips[previous],false);
    return true;
  }
  const clock=leafWhisperClock(remind,paint,active);
  function foreground(){
    return mounted&&ui.trigger.isConnected&&!document.hidden&&document.hasFocus();
  }
  function active(){
    return (prefs.enabled||prefs.timer)&&foreground()&&!blocked();
  }
  function resume(){
    if(active())clock.touch();
    else clock.pause(!prefs.enabled&&!prefs.timer?'计时已关':mounted&&blocked()?'暂停计时':'后台暂停');
  }
  function suspend(){
    clock.pause(mounted&&blocked()?'暂停计时':'后台暂停');stop();
  }
  sync();
  watch(window,'blur',suspend);
  watch(window,'focus',resume);
  watch(document,'visibilitychange',()=>document.hidden?suspend():resume());
  watch(window,'pagehide',suspend);
  watch(window,'pageshow',resume);
  function activity(e){
    if(e.isTrusted&&active())clock.touch(e.type==='keydown'&&!menu.open);
  }
  for(const type of ['keydown','pointerdown','wheel'])watch(window,type,activity,true);
  return {
    place,anchor,suspend(){frameReady=false;suspend()},visibility,describe,sync,
    busy:()=>!!current&&!current.done&&!current.fallback,
    timer:()=>prefs.timer?readout:null,
    dispose(){events.abort();suspend();readout.remove();note.remove();mounted=false},
    open(){stop();cursor=-1;repeatOnTry=false;expand(false);describe()},
    cancelPreview(){if(current?.manual)stop()},
    close(){stop()}
  };
}
const key=Symbol.for('rhine.dew.panel.v1'), film=Symbol.for('rhine.dew.v1'), print=Symbol.for('rhine.dew.print.v1'), extKey=Symbol.for('rhine.dew.ext.v1')
if(globalThis[key])return true
const ext=globalThis[extKey]||null
if(ext)prefs.ext=ext.normalizeExt(prefs.ext)
let settingsReady=false,quiet=false,snoozeUntilMs=0,snoozeTimer=0,toastTimer=0,last=performance.now(),timer,ack,disposed=false
const host=document.createElement('rhine-dew-settings')
host.setAttribute('data-ag-plugin-ui','rhine-dew')
const ui=leafLayoutUI(host,ext?css+'\n'+ext.EXT_CSS:css)
const {root,trigger,button,icon,get,el}=ui
const menu=el('dialog',root,'menu')
menu.id='lv-settings';menu.setAttribute('aria-labelledby','lv-settings-title')
trigger.setAttribute('aria-controls',menu.id)
const dock=el('section',menu,'dock')
const head=el('header',dock)
ui.heading(head,'晨露设置','lv-settings-title')
el('span',head,'section-code','AGY / 09')
button(head,'dismiss','关闭设置 · Esc','close')
const body=el('div',dock,'content')
const tabs=ext?ext.createSettingsTabs({doc:document,container:body,initialTab:prefs.ext.activeTab,onChange:id=>{
  if(!settingsReady)return
  if(id!=='appearance')appearance.close()
  if(id!=='alerts'){
    whispers.cancelPreview()
    turnCompletion?.cancelPreview()
  }
  prefs.ext.activeTab=id
  save()
}}):null
const wsBody=tabs?tabs.panel('workspace'):body
const apBody=tabs?tabs.panel('appearance'):body
const alBody=tabs?tabs.panel('alerts'):body
const readingSurface=ext?ext.createReadingSurface({doc:document}):null
const homeGreeting=ext?.createHomeGreeting?.({doc:document})||null
const extToast=el('div',root,'agy-ext-toast')
extToast.hidden=true;extToast.setAttribute('role','status')
function showExtToast(kind,text){
  clearTimeout(toastTimer)
  const surface=menu.open?dock:ui.dialog.open?ui.dialog:root
  surface.append(extToast)
  extToast.setAttribute('role',kind==='save-error'?'alert':'status')
  extToast.style.borderLeftColor=kind==='save-error'?'var(--accent)':''
  extToast.dataset.kind=kind
  extToast.textContent=text
  extToast.hidden=false
  toastTimer=setTimeout(()=>{extToast.hidden=true},6500)
}
menu.addEventListener('pointerdown',()=>{if(extToast.parentNode===dock)extToast.hidden=true},true)
const isQuietBlocked=()=>!!ext?.quietHours.isBlocked(prefs.ext,snoozeUntilMs,Date.now())
function explainMute(){
  const reason=quiet?'专注模式已开启，暂时无法试听。':
    snoozeUntilMs>Date.now()?'提醒已延后，可点「取消延后」解除临时静音。':'当前处于免打扰时段，暂时无法试听。'
  showExtToast('preview',reason)
}
const turnCompletion=ext?ext.createTurnCompletionController({
  readExt:()=>prefs.ext,
  // No matching voice in the FX edition. The controller uses its built-in chimes.
  readVoice:()=>effectsOnly?null:(prefs.voice??'ja'),
  isAudioBusy:()=>!!globalThis[film]?.status()?.active||whispers.busy(),
  isBlocked:()=>disposed||quiet||isQuietBlocked(),
  onToast:showExtToast
}):null
function check(parent,id,name,symbol){
  const row=el('label',parent,'switch')
  icon(row,symbol);row.append(name)
  const control=el('input',row)
  control.type='checkbox';control.setAttribute('role','switch');control.id='lv-'+id
  return control
}
function choices(parent,tag,rows,label){
  const group=el('div',parent,'tabs')
  group.setAttribute('role','group');group.setAttribute('aria-label',label)
  const items={}
  for(const [id,name] of Object.entries(rows)){
    const b=items[id]=button(group,tag+'-'+id,name)
    b.onclick=()=>{prefs[tag]=id;if(tag==='mode')prefs.enabled=id!=='off';save()}
  }
  return value=>{for(const [id,b] of Object.entries(items))b.setAttribute('aria-pressed',String(id===value))}
}
function extChoices(parent,prop,rows,label,cls='tabs'){
  const group=el('div',parent,cls)
  group.setAttribute('role','group');group.setAttribute('aria-label',label)
  const items={}
  for(const [id,name] of Object.entries(rows)){
    const b=items[id]=button(group,'ext-'+prop+'-'+id,name)
    b.onclick=()=>{if(!ext)return;prefs.ext[prop]=id;readingSurface?.apply(prefs.ext);save()}
  }
  return value=>{for(const [id,b] of Object.entries(items))b.setAttribute('aria-pressed',String(id===value))}
}

// === Tab 2: 外观排版 ===
const appearance=dewAppearance(ui,host,apBody,{read:()=>prefs,
  commit:(look,place)=>{prefs.look=look;prefs.place=place;save()},
  refresh:()=>{workspace.sync();refresh()}})
el('hr',apBody)
const apply=check(apBody,'wallpaper','叶脉壁纸 · 跟随界面明暗','portrait')
const art=el('div',apBody,'art-row')
const artInfo=el('small',art,'','内置 · 明暗两套')
const chooseArt=button(art,'import','导入 4K PNG')
const restoreArt=button(art,'restore','恢复内置')
const file=el('input',art)
file.type='file';file.accept='.png,image/png';file.hidden=true
chooseArt.title='选择一张工坊导出的 3840 × 2160 PNG，最大 10 MiB'
const greetSwitch=ext?check(apBody,'muelsyse-greeting','缪缪首页问候 · 隐藏原生图标','portrait'):null
let greetNameRow=null,greetNameInput=null
if(greetSwitch){
  greetNameRow=el('div',apBody,'agy-name-row')
  const gLbl=el('label',greetNameRow,'','呼号')
  greetNameInput=el('input',greetNameRow)
  greetNameInput.id='lv-greeting-name';gLbl.htmlFor=greetNameInput.id
  Object.assign(greetNameInput,{type:'text',maxLength:24,placeholder:'留空自动识别 · 显示为 Dr. 呼号'})
  greetSwitch.onchange=()=>{prefs.ext.muelsyseGreeting=greetSwitch.checked;greetNameRow.hidden=!greetSwitch.checked;homeGreeting?.sync(prefs.ext.muelsyseGreeting&&!quiet,prefs.ext.greetingName||'');save()}
  greetNameInput.oninput=()=>{
    prefs.ext.greetingName=greetNameInput.value.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,24)
    homeGreeting?.sync(prefs.ext.muelsyseGreeting!==false&&!quiet,prefs.ext.greetingName)
  }
  greetNameInput.onchange=()=>{
    prefs.ext.greetingName=greetNameInput.value.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,24)
    greetNameInput.value=prefs.ext.greetingName
    save()
  }
}
let pendingImage=null,abortImage
function failed(importing){
  if(importing)note('请检查 4K PNG 或保存权限',true)
  else note('无法保存，已恢复上次设置。请检查写入权限。',true)
  if(importing)finishImage()
}
function finishImage(){
  pendingImage=null;chooseArt.disabled=restoreArt.disabled=false;clearTimeout(abortImage)
}
chooseArt.onclick=()=>file.click()
restoreArt.onclick=()=>notify('restore')
file.onchange=async()=>{
  const selected=file.files?.[0];file.value=''
  if(!selected)return
  chooseArt.disabled=restoreArt.disabled=true
  note('正在检查图片')
  try{
    if(selected.size<64||selected.size>10*1024*1024)throw Error('size')
    const head=new DataView(await selected.slice(0,24).arrayBuffer())
    if(head.getBigUint64(0)!==0x89504e470d0a1a0an||head.getUint32(16)!==3840||head.getUint32(20)!==2160)throw Error('image')
    const image=await createImageBitmap(selected)
    const valid=image.width===3840&&image.height===2160
    image.close()
    if(!valid||disposed)throw Error('image')
    pendingImage=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=reject
      reader.readAsDataURL(selected)
    })
    abortImage=setTimeout(()=>failed(true),11000)
    if(disposed||!notify('import'))throw Error('disconnected')
  }catch{failed(true)}
}
let setBodyFont=()=>{},setCodeFont=()=>{},typoSliders={}
if(ext){
  el('hr',apBody)
  const typoCap=el('div',apBody,'caption','阅读排版')
  const typoReset=button(typoCap,'typo-reset','恢复默认')
  typoReset.onclick=()=>{
    Object.assign(prefs.ext,{bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0})
    readingSurface?.apply(prefs.ext);save()
  }
  const typoBlock=el('div',apBody,'agy-typo-block')
  function fontChoices(prop,rows,label,cls){
    const caption=el('div',typoBlock,'agy-typo-label',label)
    const hint=el('span',caption)
    hint.setAttribute('role','status')
    const select=extChoices(typoBlock,prop,rows,label,cls)
    let current
    return id=>{
      if(id===current)return
      current=id
      select(id)
      hint.textContent=''
      if(id==='default'||!ext.hasLocalFont)return
      ext.hasLocalFont(id).then(found=>{
        if(!disposed&&id===current&&found===false)hint.textContent=rows[id]+'不可用，已使用后备字体'
      })
    }
  }
  setBodyFont=fontChoices('bodyFont',ext.BODY_FONT_PRESETS,'正文字体','tabs')
  setCodeFont=fontChoices('codeFont',ext.CODE_FONT_PRESETS,'代码字体','tabs code-fonts')
  for(const [prop,label,min,max,suffix] of [
    ['fontScale','阅读字号',90,125,'%'],
    ['chatBacking','对话底板',0,100,'%'],
    ['codeBacking','代码底板',0,100,'%']
  ]){
    const r=el('div',typoBlock,'agy-slider-row')
    const l=el('label',r,'',label)
    const inp=el('input',r);inp.type='range';inp.id='lv-ext-'+prop;l.htmlFor=inp.id
    Object.assign(inp,{min:String(min),max:String(max),step:'5'})
    const num=el('span',r,'','0%')
    inp.oninput=()=>{
      prefs.ext[prop]=inp.valueAsNumber
      num.textContent=inp.valueAsNumber+suffix
      inp.style.setProperty('--pct',((inp.valueAsNumber-min)*100/(max-min))+'%')
      readingSurface?.apply(prefs.ext)
    }
    inp.onchange=save
    typoSliders[prop]={inp,num,min,max,suffix}
  }
  el('div',apBody,'frame-hint','修改立即生效，仅调整对话内容，输入框、侧栏和弹窗保持原样。')
}

// === Tab 1: 工作区 ===
const layout=button(wsBody,'edit','窗口布局','tune',true)
layout.className='action';el('kbd',layout,'','Ctrl + Alt + L');icon(layout,'next')
const overviewAvoid=ext?check(wsBody,'overview-avoid','概览浮窗自动避让','focus'):null
if(overviewAvoid)overviewAvoid.onchange=()=>{prefs.ext.overviewAvoidance=overviewAvoid.checked?'avoid':'keep';save()}
const focus=check(wsBody,'focus','专注模式','focus')
const meter=check(wsBody,'quota','显示剩余额度','meter')
const usageBox=el('section',wsBody,'usage-box')
usageBox.id='lv-usage'
const usageHead=el('div',usageBox,'usage-head')
const meterNoteWrap=el('div',usageHead,'note')
meterNoteWrap.setAttribute('role','status')
const meterNote=el('span',meterNoteWrap)
const tierBadge=el('span',meterNoteWrap,'agy-tier-badge')
tierBadge.hidden=true
const checkUsage=button(usageHead,'usage-refresh','刷新额度')
const usageList=el('div',usageBox,'usage-list')
const tierRow=ext?el('div',usageBox,'agy-tier-row'):null
let setPlanTier=()=>{}
if(tierRow){
  el('span',tierRow,'','套餐等级')
  setPlanTier=extChoices(tierRow,'planTier',ext.PLAN_TIER_OPTIONS||{auto:'自动',free:'Free',pro:'Pro',ultra:'Ultra',team:'Team'},'套餐等级','tabs')
}
const speedSwitch=check(wsBody,'speed','显示输出速度','speed')
const speedBox=el('section',wsBody,'usage-box velocity')
const speedView=dewSpeedUI(ui,speedBox)
el('div',speedBox,'note','≈ 为近 3 秒估算。上段均速来自本机会话统计。')
const landing=el('div',wsBody,'framing landing','启动后')
const setLanding=choices(landing,'landing',{resume:'保留上次页面',new:'进入新聊天'},'启动后')
el('div',wsBody,'frame-hint','沿用 AGY 的入口与托盘。遇到草稿时保留原页面。')

let healthToggle=null,healthBody=null,healthList=null,healthCopy=null
function refreshHealth(){
  if(!ext||!healthList)return
  const st=paper()?.state?.()||{}
  const ageMs=sample?.phase==='ready'&&sample.at?Date.now()-sample.at:null
  const card=ext.buildHealthCard({
    connected:!!st.connected,
    wallpaperEnabled:prefs.wallpaper,
    clearedCanvases:st.clearedCanvases||0,
    leftGutter:st.leftGutter||0,
    rightGutter:st.rightGutter||0,
    overviewAvoided:!!st.overviewAvoided,
    quotaPhase:prefs.quota?measurement().phase:'off',
    quotaAgeMs:ageMs,
    effectsOnly,hasClips:!!turnCompletion?.hasClips?.()
  })
  healthList.replaceChildren()
  for(const item of card.items){
    const row=el('div',healthList,'agy-health-item')
    el('span',row,'',item.label)
    const val=el('b',row,'',item.value)
    val.dataset.level=item.level
  }
  return card.text
}
if(ext){
  el('hr',wsBody)
  const hFold=el('div',wsBody,'agy-fold')
  const hHead=el('div',hFold,'agy-fold-head')
  healthToggle=button(hHead,'health-toggle','快捷键与状态诊断','tune',true)
  healthToggle.className='agy-fold-toggle'
  healthToggle.setAttribute('aria-expanded','false')
  healthCopy=button(hHead,'health-copy','复制诊断')
  healthCopy.className='agy-mini-btn'
  healthBody=el('div',hFold,'agy-fold-body')
  healthBody.hidden=true
  healthList=el('div',healthBody,'agy-health-list')
  const hKeys=el('div',healthBody,'agy-hotkey-grid')
  for(const [k,desc] of [['Alt + Shift + D','打开/关闭晨露设置'],['Ctrl + Alt + L','调整壁纸与读数布局'],['M','开屏播放时静音'],['Esc','跳过开屏或关闭面板']]){
    el('kbd',hKeys,'',k);el('span',hKeys,'',desc)
  }
  healthToggle.onclick=()=>{
    const open=healthBody.hidden
    healthBody.hidden=!open
    healthToggle.setAttribute('aria-expanded',String(open))
    if(open)refreshHealth()
  }
  healthCopy.onclick=async()=>{
    const txt=refreshHealth()||''
    let message
    try{await navigator.clipboard.writeText(txt);message='已复制无隐私诊断摘要'}
    catch{message='复制失败，请检查剪贴板权限'}
    if(!disposed)showExtToast('clipboard',message)
  }
}

// === Tab 3: 提醒开屏 ===
const voiceRow=effectsOnly?null:el('div',alBody,'framing','配音语言')
const setVoice=voiceRow?choices(voiceRow,'voice',{zh:'中文',ja:'日语',en:'英语'},'配音语言'):null
const voiceHint=el('div',alBody,'frame-hint')
voiceHint.id=effectsOnly?'lv-effects-hint':'lv-voice-hint'
voiceHint.setAttribute('role','status')
if(voiceRow)voiceRow.querySelector('.tabs').setAttribute('aria-describedby',voiceHint.id)
el('hr',alBody)
let quietToggle=null,quietOptions=null,quietSummary=null,quietBody=null,quietSnooze=null,quietStatus=null,quietPresetBtns={}
if(ext){
  const qFold=el('div',alBody,'agy-fold')
  const qHead=el('div',qFold,'agy-fold-head')
  quietOptions=button(qHead,'quiet-options','免打扰时段','silent',true)
  quietOptions.className='agy-fold-toggle'
  quietOptions.setAttribute('aria-expanded','false')
  quietSummary=el('span',quietOptions,'','关闭')
  quietSnooze=button(qHead,'quiet-snooze','延后15分')
  quietSnooze.className='agy-mini-btn'
  quietToggle=el('input',qHead);quietToggle.type='checkbox';quietToggle.id='lv-ext-quiet';quietToggle.setAttribute('role','switch');quietToggle.setAttribute('aria-label','免打扰时段')
  quietBody=el('div',qFold,'agy-fold-body')
  quietBody.hidden=true
  const qTabs=el('div',quietBody,'tabs')
  qTabs.classList.add('quiet-presets')
  qTabs.setAttribute('role','group');qTabs.setAttribute('aria-label','免打扰时段预设')
  for(const p of ext.quietHours.PRESETS){
    const b=quietPresetBtns[p.startMinute+'-'+p.endMinute]=button(qTabs,'qpreset-'+p.startMinute,p.label)
    b.onclick=()=>{prefs.ext.quietHoursStart=p.startMinute;prefs.ext.quietHoursEnd=p.endMinute;save()}
  }
  quietStatus=el('div',quietBody,'note')
  quietOptions.onclick=()=>{
    const open=quietBody.hidden
    quietBody.hidden=!open
    quietOptions.setAttribute('aria-expanded',String(open))
  }
  function setSnooze(on){
    clearTimeout(snoozeTimer)
    snoozeUntilMs=on?Date.now()+15*60000:0
    if(on)snoozeTimer=setTimeout(()=>setSnooze(false),15*60000)
    turnCompletion?.syncAudio()
    whispers.visibility()
    redraw()
  }
  quietToggle.onchange=()=>{
    prefs.ext.quietHoursEnabled=quietToggle.checked
    if(!quietToggle.checked&&snoozeUntilMs)setSnooze(false)
    save()
  }
  quietSnooze.onclick=()=>setSnooze(snoozeUntilMs<=Date.now())
  el('hr',alBody)
}
const whispers=leafWhispers({
  ui,body:alBody,menu,read:()=>prefs,
  audioBusy:()=>!!turnCompletion?.busy(),
  commit:values=>{Object.assign(prefs,values);save()},
  blocked:()=>disposed||quiet||isQuietBlocked()||ui.dialog.open||!!globalThis[film]?.status().active,
  close
})
let compToggle=null,compOptions=null,compSummary=null,compTry=null,compBody=null,compBg=null,compSound=null,compVol=null,compVolNum=null,compStatus=null,compDurBtns={}
if(ext){
  el('hr',alBody)
  const cFold=el('div',alBody,'agy-fold')
  const cHead=el('div',cFold,'agy-fold-head')
  compOptions=button(cHead,'comp-options','任务完成提醒','speaker',true)
  compOptions.className='agy-fold-toggle'
  compOptions.setAttribute('aria-expanded','false')
  compSummary=el('span',compOptions,'','15 秒')
  compTry=button(cHead,'comp-try','试听')
  compTry.setAttribute('aria-label','试听任务完成提醒')
  compTry.className='agy-mini-btn'
  compToggle=el('input',cHead);compToggle.type='checkbox';compToggle.id='lv-ext-comp';compToggle.setAttribute('role','switch');compToggle.setAttribute('aria-label','任务完成与审批提醒')
  compBody=el('div',cFold,'agy-fold-body')
  compBody.hidden=true
  const durRow=el('div',compBody,'row')
  el('label',durRow,'','最小耗时')
  const durTabs=el('div',durRow,'tabs')
  for(const sec of [15,30,60]){
    const b=compDurBtns[sec]=button(durTabs,'comp-dur-'+sec,sec+' 秒')
    b.onclick=()=>{prefs.ext.completionMinSec=sec;save()}
  }
  compBg=check(compBody,'ext-comp-bg','仅后台触发','focus')
  compSound=check(compBody,'ext-comp-sound',effectsOnly?'播放提示音':'播放语音提醒','speaker')
  const examples=el('div',compBody,'tabs')
  examples.setAttribute('role','group')
  examples.setAttribute('aria-label',effectsOnly?'任务提示音试听':'任务语音试听')
  const tryComplete=button(examples,'comp-complete','试听完成')
  const tryApproval=button(examples,'comp-approval','试听审批')
  tryComplete.onclick=()=>compTry.click()
  tryApproval.onclick=()=>testAlert('approval')
  const vr=el('div',compBody,'row')
  el('label',vr,'','音量')
  compVol=el('input',vr);compVol.id='lv-comp-volume';compVol.setAttribute('aria-label','任务提醒音量');compVol.type='range';compVol.min='0';compVol.max='100';compVol.step='5'
  compVolNum=el('span',vr,'num','30%')
  compStatus=el('div',compBody,'note')
  compOptions.onclick=()=>{
    const open=compBody.hidden
    compBody.hidden=!open
    compOptions.setAttribute('aria-expanded',String(open))
  }
  function testAlert(kind){
    if(isQuietBlocked()||quiet){explainMute();return}
    if(!prefs.ext.completionVolume){showExtToast('preview','请先调高任务提醒音量。');return}
    turnCompletion?.preview(kind)
  }
  compTry.onclick=()=>testAlert('complete')
  compToggle.onchange=()=>{prefs.ext.completionEnabled=compToggle.checked;save()}
  compBg.onchange=()=>{prefs.ext.completionBackgroundOnly=compBg.checked;save()}
  compSound.onchange=()=>{prefs.ext.completionSound=compSound.checked;save()}
  compVol.oninput=()=>{
    prefs.ext.completionVolume=compVol.valueAsNumber
    turnCompletion?.syncAudio()
    compVolNum.textContent=compVol.valueAsNumber+'%'
    compVol.style.setProperty('--pct',compVol.valueAsNumber+'%')
  }
  compVol.onchange=save
  el('hr',alBody)
}
const motionRow=el('div',alBody,'motion-row')
const motion=check(motionRow,'switch-motion','切换对话动效','switch')
const attempt=button(motionRow,'switch-preview','试播','play',true)
el('hr',alBody)
const cap=el('div',alBody,'caption','开屏动效')
const preview=button(cap,'preview','预览','play',true)
const setMode=choices(alBody,'mode',{off:'关闭',trace:'双环',short:'6 秒',full:'14 秒'},'开屏动效')
const summary=el('div',alBody,'summary')
const audio=el('div',alBody,'audio')
const framing=el('div',audio,'framing','画幅')
const setFrame=choices(framing,'frame',{auto:'自适应',contain:'完整',cover:'铺满'},'画幅')
const hint=el('div',audio,'frame-hint')
const ripple=check(audio,'live','水波展开当前工作区','ripple')
const sound=check(audio,'sound',effectsOnly?'播放开屏音效':'播放开屏配音和环境音','speaker')
const level=el('div',audio,'row')
const label=el('label',level,'','音量')
const slider=el('input',level);slider.id='lv-volume';label.htmlFor=slider.id
Object.assign(slider,{type:'range',min:'1',max:'100',step:'1'})
const value=el('span',level,'number')

const speedChip=el('strong',trigger,'speed-chip')
speedChip.hidden=true
let reading=dewReading(null)
const monitor=dewSpeedMonitor(next=>{
  if(disposed||reading.mode===next.mode&&reading.rate===next.rate)return
  reading=next
  speedView.paint(next)
  paper()?.speed?.(next)
  badge()
})
const usageChip=el('strong',trigger,'usage-chip')
const triggerTip=trigger.querySelector('span')
usageChip.hidden=true
let sample=null,lastGood=null,lastAuto=0,expires=0,viewKey='',shownInPrint=false
const usageIds=['gemini-5h','gemini-weekly','3p-5h','3p-weekly']
const usageNames=['Gemini · 5 小时','Gemini · 每周','Claude / GPT · 5 小时','Claude / GPT · 每周']
const two=v=>String(v).padStart(2,'0')
function usageTime(ms,day=false){
  const t=new Date(ms)
  return (day?(t.getMonth()+1)+'/'+t.getDate()+' ':'')+two(t.getHours())+':'+two(t.getMinutes())
}
function percent(n){return n>0&&n<1?'<1%':n+'%'}
function measurement(){
  const now=Date.now()
  let phase=sample?.phase||'waiting'
  const source=(phase==='loading'&&lastGood?.phase==='ready')?lastGood:sample
  const age=now-(source?.at||0)
  const validSource=source?.phase==='ready'&&age>=0&&age<900000
  if(phase==='ready'&&!validSource)phase='expired'
  const rows=usageIds.map(key=>{
    const row=source?.rows?.[key],f=row?.fraction
    if(!validSource||!Number.isFinite(f)||f<0||f>1||
       !Number.isFinite(row.reset)||row.reset<0||row.reset&&row.reset<=now)return null
    return [f>0&&f<.01?100*f:Math.round(100*f),row.reset>now?row.reset/1000:0]
  })
  if(phase==='ready'&&!rows.some(Boolean))phase='expired'
  return {rows,phase,updatedAt:validSource&&rows.some(Boolean)?source.at:null}
}
function badge(inPrint=shownInPrint){
  shownInPrint=inPrint
  const {rows}=measurement(),five=rows[0],week=rows[1]
  const live=prefs.quota&&!quiet&&!!(five||week)
  const usageLabel=live?'Gemini 剩余　5 小时 '+(five?percent(five[0]):'—')+'　每周 '+(week?percent(week[0]):'—'):'晨露设置'
  const hasSpeed=prefs.speed&&!quiet
  const label=hasSpeed?(live?usageLabel+'　':'')+'输出速度 '+reading.value+' t/s · '+reading.note:usageLabel
  // The narrow badge has room for one window. Show the lower remaining
  // percentage and keep both windows in the tooltip and accessible label.
  const weekly=week&&(!five||week[0]<five[0])
  const n=weekly?week:five,chip=live&&!inPrint
  const compact=hasSpeed&&!inPrint&&!chip&&!!reading.rate
  const short=compact?(reading.mode==='live'?'≈':'')+(reading.rate<1?'<1':reading.rate>=1000?Math.round(reading.rate/1000)+'k':Math.round(reading.rate)):''
  if(speedChip.textContent!==short)speedChip.textContent=short
  speedChip.hidden=!compact
  if(triggerTip.textContent!==label){
    triggerTip.textContent=label
    trigger.setAttribute('aria-label',live?'晨露设置 · '+label:'晨露设置')
  }
  const text=chip?(weekly?'7d':'5h')+'\n'+percent(n[0]):''
  if(usageChip.textContent!==text)usageChip.textContent=text
  usageChip.hidden=!chip
  trigger.toggleAttribute('data-reading',chip||compact)
}
// The reader owns the refresh deadline, including automatic requests.
let refreshTimer=0,awaitingRefresh=0
function refreshButton(){
  clearTimeout(refreshTimer)
  const now=Date.now()
  const remaining=(sample?.refreshAt||0)-now
  const waiting=awaitingRefresh-now
  const loading=sample?.phase==='loading'||waiting>0
  const seconds=Math.ceil(remaining/1000)
  const label=loading?'查询中…':seconds>0?'刷新 · '+seconds+' 秒':'刷新额度'
  if(checkUsage.textContent!==label)checkUsage.textContent=label
  checkUsage.disabled=loading||seconds>0
  if(disposed||!prefs.quota||!menu.open)return
  if(waiting>0)refreshTimer=setTimeout(refreshButton,waiting)
  else if(!loading&&seconds>0)refreshTimer=setTimeout(refreshButton,remaining-(seconds-1)*1000)
}
function displayUsage(){
  meter.checked=prefs.quota
  speedSwitch.checked=prefs.speed
  speedBox.hidden=!prefs.speed||quiet
  if(!speedBox.hidden)speedView.paint(reading)
  usageBox.hidden=!prefs.quota
  refreshButton()
  const {rows,phase,updatedAt}=measurement()
  const nowMs=Date.now()
  const resolvedTier=ext?.resolvePlanTier?.(prefs.ext?.planTier,document)||''
  const key=JSON.stringify([prefs.quota,phase,updatedAt,rows,Math.floor(nowMs/60000),resolvedTier])
  if(key!==viewKey){
    viewKey=key
    const messages={waiting:'等待查询',loading:'正在查询额度…',missing:'未安装额度组件',unavailable:'查询失败，请检查 AGY 登录与网络',timeout:'查询超时，请重试',invalid:'额度组件或数据校验失败',empty:'暂无可用额度数据',expired:'额度已过期，请刷新'}
    meterNote.textContent=phase==='ready'?'剩余 · '+usageTime(updatedAt)+' 更新':
      phase==='loading'&&updatedAt!==null?'正在查询额度… · 上次 '+usageTime(updatedAt)+' 更新':messages[phase]||'暂无可用数据'
    tierBadge.textContent=resolvedTier
    tierBadge.hidden=!resolvedTier
    usageList.replaceChildren()
    const qi=ext?.quotaIntel
    if(prefs.quota&&updatedAt!==null)for(const [i,v] of rows.entries()){
      if(i>1&&!rows[2]&&!rows[3])continue
      const line=el('div',usageList,'usage-line')
      el('span',line,'',usageNames[i])
      const numEl=el('b',line,'',v?percent(v[0]):'—')
      if(v&&qi){
        const alert=qi.classifyAlert(v[0])
        if(alert!=='normal')numEl.dataset.alert=alert
      }
      const resetTxt=v?.[1]?((qi?.formatResetCountdown(v[1]*1000,nowMs))||usageTime(v[1]*1000,true)+' 重置'):v?'':'暂无数据'
      el('small',line,'',resetTxt)
    }
  }
  badge()
}
function usage(value){
  if(disposed||!prefs.quota)return
  awaitingRefresh=0;sample=value
  if(value?.phase!=='loading')lastGood=value?.phase==='ready'?value:null
  const now=Date.now()
  expires=lastGood&&lastGood.at+900000>now?Math.min(lastGood.at+900000,...Object.values(lastGood.rows||{}).map(v=>v?.reset).filter(t=>t>now)):0
  displayUsage();refresh()
}
function autoRefresh(now){
  if(now-lastAuto<30000)return
  lastAuto=now
  requestUsage(false)
}
function requestUsage(manual=false){
  if(disposed||!prefs.quota||document.hidden||typeof globalThis.__rhineDewEvent1!=='function')return
  if(!manual&&sample?.phase==='ready'&&Date.now()-sample.at<300000&&measurement().rows.every(Boolean))return
  globalThis.__rhineDewEvent1(JSON.stringify({action:manual?'usage':'usage-open'}))
}
function revisit(){if(prefs.quota&&sample)requestUsage()}
checkUsage.onclick=e=>{
  if(!e.isTrusted||checkUsage.disabled)return
  // Cover the short handoff to the reader without locking a disconnected UI.
  awaitingRefresh=Date.now()+2000
  refreshButton()
  requestUsage(true)
}
const footer=el('footer',dock)
const saved=el('span',footer,'saved','保存在此设备')
saved.setAttribute('role','status')
button(footer,'done','完成')
const paper=()=>globalThis[print]
const sampleSpeed=()=>monitor.sync(prefs.speed===true&&!quiet&&!disposed)
const refresh=()=>{
  // A modal layout dialog covers the normal workspace, including its alerts.
  if(!extToast.hidden&&extToast.dataset.kind==='save-error'&&!menu.open){
    const surface=ui.dialog.open?ui.dialog:root
    if(extToast.parentNode!==surface)surface.append(extToast)
  }
  turnCompletion?.syncAudio()
  whispers.visibility();sampleSpeed()
  homeGreeting?.sync(prefs.ext?.muelsyseGreeting!==false&&!quiet,prefs.ext?.greetingName||'')
  if(!prefs.wallpaper||!paper()?.state()?.connected)badge(false)
  // Layout editing reveals the layers without turning off focus mode.
  paper()?.configure?.({quiet:quiet&&!ui.dialog.open,quota:prefs.quota,speed:prefs.speed,overviewAvoidance:prefs.ext?.overviewAvoidance||'avoid'})
}
function trace(){
  if(quiet||workspace.reduced.matches||trigger.hidden)return
  const strokes=trigger.querySelectorAll('svg path')
  for(const stroke of strokes){
    const size=Math.ceil(stroke.getTotalLength())
    stroke.animate([{strokeDasharray:size+' '+size,strokeDashoffset:String(size)},{strokeDasharray:size+' '+size,strokeDashoffset:'0'}],{duration:1750,easing:'ease-out'})
  }
}
const workspace=dewWorkspace(ui,host,menu,{anchor:whispers.anchor,current:()=>prefs,quiet:()=>quiet,refresh,tone:appearance.apply})
const editor=dewEditor(ui,host,{current:()=>prefs.layout,enabled:()=>prefs.wallpaper,refresh,
  available:()=>prefs.wallpaper&&!!paper()?.state().connected&&!globalThis[film]?.status().active&&!dewHostPrompt(),
  before:()=>{whispers.suspend();close();paper()?.settle()},
  commit:state=>{prefs.layout=state;save()}})
function redraw(){
  appearance.sync()
  const mode=prefs.enabled?prefs.mode:'off'
  const voice=prefs.voice??'ja'
  const ready=prefs.openingReady?.[voice]??(!prefs.openingReady&&voice==='ja'?{short:true,full:true}:{})
  const missing=['short','full'].filter(k=>!ready[k]).map(k=>k==='short'?'6 秒':'14 秒')
  setVoice?.(voice)
  const selectedFilm=mode==='short'||mode==='full'
  const unavailable=selectedFilm&&!ready[mode]
  const message=(effectsOnly?'音效版 · 悄悄话仅显示字幕，任务完成和审批使用提示音。':
    mode==='off'||mode==='trace'?'开屏未播放影片，语言选择仅用于语音提醒。':'开屏、悄悄话、任务完成和审批提醒共用此语言。')+
    (missing.length?missing.join('、')+'影片缺失，暂用静音双环。':'')
  if(voiceHint.textContent!==message)voiceHint.textContent=message
  setMode(mode);setFrame(prefs.frame);setLanding(prefs.landing)
  summary.textContent={off:'跳过开屏，直接进入工作区。',trace:'双环从中心描出，档案渐显。',short:'短版 · 缪尔赛思眨眼敬礼。',full:'完整版 · 缪尔赛思回眸，托起一滴流形。'}[mode]
  if(unavailable)summary.textContent=effectsOnly?'开屏影片缺失，启动时暂用静音双环。':'当前语言的影片缺失，启动时暂用静音双环。'
  preview.disabled=mode==='off'||unavailable
  audio.hidden=!selectedFilm||unavailable
  hint.textContent={auto:'优先保留头饰和雨伞，边缘以档案纹理延展。',cover:'等比铺满窗口，极窄或极宽时会裁去部分画面。',contain:'完整展示原片，保留两侧或上下留白。'}[prefs.frame]
  ripple.checked=prefs.live;sound.checked=!prefs.muted
  slider.value=prefs.volume;value.textContent=prefs.volume+'%'
  slider.style.setProperty('--pct',prefs.volume+'%')
  focus.checked=quiet;apply.checked=prefs.wallpaper
  apply.parentElement.childNodes[1].textContent=prefs.custom?'自定义壁纸 · 固定配色':'叶脉壁纸 · '+({light:'暖白',dark:'石墨',solar:'跟随日照',follow:'跟随界面明暗'}[prefs.look]||'跟随界面明暗')
  artInfo.textContent=prefs.custom?'自定义 · 4K':'内置 · 明暗两套'
  restoreArt.hidden=!prefs.custom
  layout.disabled=!prefs.wallpaper||!paper()?.state().connected
  if(!prefs.quota){awaitingRefresh=0;sample=null;lastGood=null;expires=0}
  displayUsage()
  motion.checked=prefs.switchMotion
  attempt.disabled=quiet||workspace.reduced.matches
  if(ext&&prefs.ext){
    setBodyFont(prefs.ext.bodyFont);setCodeFont(prefs.ext.codeFont);setPlanTier(prefs.ext.planTier)
    if(overviewAvoid)overviewAvoid.checked=prefs.ext.overviewAvoidance!=='keep'
    if(greetSwitch){
      const on=prefs.ext.muelsyseGreeting!==false
      greetSwitch.checked=on
      if(greetNameRow)greetNameRow.hidden=!on
      // A focused but unedited field may still receive a new name. Preserve
      // live composition, whitespace and the caret while actually typing.
      if(greetNameInput&&greetNameInput.value!==(prefs.ext.greetingName||'')&&
          (root.activeElement!==greetNameInput||greetNameInput.value.trim()!==(prefs.ext.greetingName||''))){
        greetNameInput.value=prefs.ext.greetingName||''
      }
    }
    for(const [prop,item] of Object.entries(typoSliders)){
      const v=prefs.ext[prop]
      item.inp.value=String(v);item.num.textContent=v+item.suffix
      item.inp.style.setProperty('--pct',((v-item.min)*100/(item.max-item.min))+'%')
    }
    if(quietToggle){
      quietToggle.checked=prefs.ext.quietHoursEnabled
      const snoozing=snoozeUntilMs>Date.now()
      const winLabel=ext.quietHours.formatWindow(prefs.ext.quietHoursStart,prefs.ext.quietHoursEnd)
      quietSummary.textContent=snoozing?'延后中':(prefs.ext.quietHoursEnabled?winLabel:'关闭')
      quietSnooze.textContent=snoozing?'取消延后':'延后15分'
      quietSnooze.setAttribute('aria-label',quietSnooze.textContent)
      const curKey=prefs.ext.quietHoursStart+'-'+prefs.ext.quietHoursEnd
      for(const [k,b] of Object.entries(quietPresetBtns))b.setAttribute('aria-pressed',String(k===curKey))
      quietStatus.textContent=snoozing?'临时静音至 '+usageTime(snoozeUntilMs):isQuietBlocked()?'当前处于免打扰时段，提醒已静音。':'联动「缪缪的悄悄话」和「任务完成提醒」。'
    }
    if(compToggle){
      compToggle.checked=prefs.ext.completionEnabled
      compBg.checked=prefs.ext.completionBackgroundOnly
      compSound.checked=prefs.ext.completionSound
      compVol.value=String(prefs.ext.completionVolume)
      compVolNum.textContent=prefs.ext.completionVolume+'%'
      compVol.style.setProperty('--pct',prefs.ext.completionVolume+'%')
      compSummary.textContent=prefs.ext.completionMinSec+' 秒'
      for(const [sec,b] of Object.entries(compDurBtns))b.setAttribute('aria-pressed',String(Number(sec)===prefs.ext.completionMinSec))
      if(turnCompletion){
        if(effectsOnly){
          compStatus.textContent='完成与审批使用内置提示音　最近：'+turnCompletion.getLastStatus()
        }else{
          const counts=turnCompletion.clipCounts()
          compStatus.textContent='完成 '+counts.complete+' 句 · 审批 '+counts.approval+' 句　最近：'+turnCompletion.getLastStatus()
        }
      }
    }
    if(healthBody&&!healthBody.hidden)refreshHealth()
  }
  if(menu.open)whispers.describe()
}
function note(text,problem=false){
  saved.textContent=text
  saved.classList.toggle('warning',problem)
  if(problem&&!menu.open&&!disposed)showExtToast('save-error',text)
  else if(extToast.dataset.kind==='save-error')extToast.hidden=true
}
let saveRevision=0,editingRange=false
// Keep the view local. Only explicit tab choices update the startup default.
let submitted=structuredClone(prefs)
const inFlight=new Map()
function changedFields(){
  const fields=[]
  for(const k of Object.keys(submitted)){
    if(k==='custom'||k==='openingReady')continue
    if(k==='ext'){
      for(const name of Object.keys(submitted.ext)){
        if(submitted.ext[name]!==prefs.ext[name])fields.push('ext.'+name)
      }
    }else if(JSON.stringify(submitted[k])!==JSON.stringify(prefs[k]))fields.push(k)
  }
  // A mode and its enabled flag are one control. Solar requires a place.
  if(fields.includes('mode')&&!fields.includes('enabled'))fields.push('enabled')
  if(fields.includes('look')&&prefs.look==='solar'&&!fields.includes('place'))fields.push('place')
  return fields
}
function keepField(target,key){
  if(key.startsWith('ext.')){
    const name=key.slice(4)
    target.ext[name]=prefs.ext[name]
  }else target[key]=prefs[key]
}
// A drag back to its starting value has no change event. Release the
// pending broadcast after the slider's native change handler, if any.
let syncPending=false
function endRange(){
  if(!editingRange)return
  editingRange=false
  if(syncPending)setTimeout(()=>{
    if(syncPending&&!editingRange&&!disposed)applySyncedSettings()
  },0)
}
menu.addEventListener('input',e=>{if(e.target.type==='range')editingRange=true},true)
menu.addEventListener('change',e=>{if(e.target.type==='range')endRange()},true)
for(const event of ['pointerup','pointercancel','lostpointercapture','focusout'])
  menu.addEventListener(event,endRange,true)
function notify(action){
  if(typeof globalThis.__rhineDewEvent1!=='function'){note('插件连接已断开',true);return false}
  const {openingReady,...selection}=prefs
  if(action==='save'){
    // Carry earlier unconfirmed edits. The sidecar replays only the ones
    // missing from its last successful write for this window.
    selection.saveRevision=++saveRevision
    selection.changedFields=changedFields()
    for(const key of selection.changedFields)inFlight.delete(key)
    if(inFlight.size)selection.unconfirmed=Object.fromEntries(inFlight)
    for(const key of selection.changedFields)inFlight.set(key,saveRevision)
    submitted=structuredClone(prefs)
  }
  globalThis.__rhineDewEvent1(JSON.stringify({action,...selection}))
  return true
}
function save(){
  if(!settingsReady)return
  whispers.sync();redraw();refresh()
  clearTimeout(ack)
  note('正在保存')
  if(notify('save'))ack=setTimeout(()=>{ack=null;note('未确认保存，请重试',true)},3000)
}
function update(next,revision,imageDone=false){
  if(revision!==undefined){
    if(revision!==saveRevision)return false
    clearTimeout(ack);ack=null;inFlight.clear()
  }
  if(imageDone)finishImage()
  // Merge broadcasts with unsent edits and writes awaiting their own receipt.
  // Never overlay the previous wallpaper's layout onto a replacement.
  const editing=changedFields()
  const remote={...next}
  if(next.custom!==prefs.custom)inFlight.delete('layout')
  if(ext)remote.ext={...ext.normalizeExt(remote.ext),activeTab:prefs.ext.activeTab}
  for(const key of inFlight.keys())keepField(remote,key)
  submitted=structuredClone(remote)
  for(const key of editing)if(key!=='layout'||next.custom===prefs.custom)keepField(remote,key)
  if(prefs.voice!==remote.voice&&globalThis[film]?.status().active)globalThis[film].stop('voice-changed')
  prefs=remote
  // A broadcast from a different window cannot acknowledge a local write.
  if((revision!==undefined||imageDone)&&!ack&&!chooseArt.disabled)note('已保存到本机')
  if(!prefs.wallpaper&&editor.open())editor.pause()
  if(editingRange){syncPending=true;return}
  applySyncedSettings()
}
function applySyncedSettings(){
  syncPending=false
  if(ext){readingSurface?.apply(prefs.ext);homeGreeting?.sync(prefs.ext.muelsyseGreeting!==false&&!quiet,prefs.ext.greetingName||'')}
  whispers.sync();editor.update(prefs.layout)
  redraw();refresh()
}
function show(){
  if(globalThis[film]?.status().active||editor.open())return
  if(menu.open){close();return}
  if(dewHostPrompt())return
  workspace.sync();redraw();whispers.open();appearance.open()
  trigger.setAttribute('aria-expanded','true')
  menu.showModal()
  if(tabs)tabs.select(prefs.ext?.activeTab||'workspace',{silent:true})
  else body.scrollTop=0
  if(!tabs||tabs.active()==='workspace'){
    if(prefs.quota&&!usageChip.hidden)meter.parentElement.scrollIntoView({block:'start'})
    else if(prefs.speed&&!quiet&&!shownInPrint)speedSwitch.parentElement.scrollIntoView({block:'nearest'})
  }
  if(prefs.quota){refreshButton();requestUsage()}
}
function close(){
  endRange()
  clearTimeout(refreshTimer)
  whispers.close();appearance.close();turnCompletion?.cancelPreview()
  const warn=menu.open&&!disposed&&saved.classList.contains('warning')
  if(menu.open)menu.close()
  if(extToast.parentNode===dock){extToast.hidden=true;root.append(extToast)}
  if(warn)showExtToast('save-error',saved.textContent)
  trigger.setAttribute('aria-expanded','false')
}
function hotkey(e){
  if(e.isComposing||e.defaultPrevented)return
  if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyD'&&!e.repeat){
    if(!menu.open&&dewHostPrompt())return
    e.preventDefault();e.stopImmediatePropagation();show();return
  }
  editor.keys(e)
}
trigger.onclick=show
get('dismiss').onclick=get('done').onclick=close
menu.oncancel=e=>{e.preventDefault();if(!appearance.cancel())close()}
menu.onclick=e=>{if(e.target===menu)close()}
menu.onkeydown=e=>e.stopPropagation()
layout.onclick=editor.enable
focus.onchange=()=>{quiet=focus.checked;workspace.cancel();refresh();redraw()}
for(const [node,prop] of [[apply,'wallpaper'],[meter,'quota'],[speedSwitch,'speed'],[motion,'switchMotion'],[ripple,'live']]){
  node.onchange=()=>{prefs[prop]=node.checked;save()}
}
sound.onchange=()=>{prefs.muted=!sound.checked;save()}
slider.oninput=()=>{prefs.volume=slider.valueAsNumber;redraw()}
slider.onchange=save
attempt.onclick=()=>workspace.motion(true)
preview.onclick=()=>{
  if(prefs.mode==='trace'&&quiet){showExtToast('preview','专注模式下不显示双环，退出专注后可预览。');return}
  close()
  whispers.suspend();notify('preview')
}
function ping(){
  last=performance.now()
  const now=Date.now()
  if(prefs.quota&&!document.hidden){
    if(expires&&now>=expires){usage(sample);if(sample?.phase!=='loading')autoRefresh(now)}
    else if(sample?.phase==='ready'&&now-sample.at>=300000)autoRefresh(now)
    else if((!sample||['timeout','unavailable','empty','expired'].includes(sample.phase))&&now-lastAuto>=45000)autoRefresh(now)
  }
  if(!host.isConnected)document.documentElement.append(host)
  workspace.sync();sampleSpeed()
  homeGreeting?.sync(prefs.ext?.muelsyseGreeting!==false&&!quiet,prefs.ext?.greetingName||'')
  readingSurface?.sync()
  turnCompletion?.attach();turnCompletion?.tick()
  if(menu.open)redraw()
}
function dispose(){
  if(disposed)return
  window.removeEventListener('focus',revisit)
  document.removeEventListener('visibilitychange',revisit)
  clearTimeout(abortImage);pendingImage=null;lastGood=null
  clearTimeout(snoozeTimer);clearTimeout(toastTimer)
  disposed=true;clearInterval(timer);clearTimeout(ack);window.removeEventListener('keydown',hotkey,true)
  close();editor.close(false);whispers.dispose();monitor.dispose();workspace.dispose();appearance.dispose()
  turnCompletion?.dispose();readingSurface?.dispose();homeGreeting?.dispose();tabs?.dispose()
  globalThis[film]?.stop('disable')
  paper()?.dispose();host.remove();delete globalThis[key];delete globalThis[extKey]
}
window.addEventListener('keydown',hotkey,true)
window.addEventListener('focus',revisit)
document.addEventListener('visibilitychange',revisit)
timer=setInterval(()=>{if(performance.now()-last>18000)dispose()},4500)
globalThis[key]={revision:12,show,ping,dispose,update,fit:editor.fit,refresh,trace,failed,enter:()=>prefs.enabled,tone:appearance.mode,location:appearance.location,
  openingUnavailable:()=>note(effectsOnly?'开屏影片不可用':'当前语言的开屏影片不可用',true),
  usage,measurement,badge,placeCaption:whispers.place,timer:whispers.timer,speedReading:()=>reading,
  planTier:()=>ext?.resolvePlanTier?.(prefs.ext?.planTier,document)||'',
  currentReading:()=>{
    if(!prefs.quota||quiet)return null
    const rows=measurement().rows.slice(0,2)
    return rows.some(Boolean)?rows.map(v=>v?.[0]??null):null
  },
  takeImage:()=>{
    const data=pendingImage
    pendingImage=null
    if(!data)return null
    return {readPart:(offset,count)=>({total:data.length,text:data.slice(offset,offset+count)})}
  },
  newChat:workspace.newChat,quiet:()=>quiet}
readingSurface?.apply(prefs.ext)
settingsReady=true
appearance.sync();ping()
return true
})
