import type { CSSProperties } from 'react';

/** The colours of Storybook's theme, by the names that the stylesheet uses. */
export const colorsIn = (theme: any) => {
  const dark = theme.base === 'dark';
  return {
    '--app': theme.appBg, '--surface': theme.appContentBg, '--bar': theme.barBg ?? theme.appContentBg, '--ink': theme.textColor, '--soft': theme.textMutedColor, '--edge': theme.appBorderColor,
    '--font': theme.fontBase, '--mono': theme.fontCode, '--red': dark ? '#ff6a45' : '#d92d0a', '--pick': theme.colorSecondary ?? '#006deb', '--shade': dark ? 'rgb(0 0 0 / .5)' : 'rgb(27 26 23 / .16)',
    colorScheme: dark ? 'dark' : 'light',
  } as CSSProperties;
};

/** The page's stylesheet. Greys come from Storybook's theme, so it follows light, dark and custom themes. */
export const styles = /* css */ `
.jc{--canary:#ffdf5c;--black:#1b1a17;--ok:#1a7f45;--warn:#8f5b00;--tint:color-mix(in srgb,var(--ink) 7%,transparent);--tint2:color-mix(in srgb,var(--ink) 12%,transparent);--focus:0 0 0 2px var(--surface),0 0 0 4px var(--pick);--ground:color-mix(in srgb,var(--surface) 95.5%,#000);--pickfill:var(--pick);
  position:absolute;inset:0;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);font:400 13px/1.45 var(--font);-webkit-font-smoothing:antialiased;container-type:inline-size}
.jc:focus{outline:0}
/* Storybook gives a page the last cell of its grid, and with the sidebar hidden that cell has no width. */
main:first-child:has(>.jc){grid-area:1/1/-1/-1}
/* Under 600 px it's a column instead, and Storybook 10 gives a page no height in it. */
main:has(>.jc){flex:1;min-height:0}
.jc[data-dark]{--ok:#6fd598;--warn:#ffc862;--ground:color-mix(in srgb,var(--app) 90%,#000);--pickfill:color-mix(in srgb,var(--pick) 72%,#000)}
.jc *,.jc *::before{box-sizing:border-box}
.jc :is(h1,h2,h3,p,ul,ol,fieldset){margin:0;padding:0;border:0}
.jc :is(button,input,select,textarea){font:inherit;color:inherit;letter-spacing:inherit}
.jc :is(button,select):not(:disabled){cursor:pointer}
.jc :focus{outline:0}
/* The outline only shows with the high contrast colours of Windows, which leave shadows out. */
.jc :focus-visible{outline:2px solid transparent;box-shadow:var(--focus)}
.jc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

/* Buttons */
.jc-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 9px;border:0;border-radius:6px;background:none;font-weight:600!important;white-space:nowrap;flex:none}
.jc-btn svg{flex:none}
.jc-btn-icon{width:30px;padding:0}
.jc-btn:hover:not(:disabled){background:var(--tint)}
.jc-btn:is([aria-pressed=true],[aria-haspopup][aria-expanded=true]){background:var(--tint2)}
.jc-btn:disabled,.jc-btn[aria-disabled=true]>*{opacity:.4}
.jc-btn[aria-disabled=true]{background:none!important;cursor:default!important}
.jc-btn-line{background:var(--tint)}
.jc-btn-line:hover:not(:disabled){background:var(--tint2)}
.jc-btn-solid{background:var(--ink);color:var(--surface)!important}
.jc-btn-solid:hover:not(:disabled){background:color-mix(in srgb,var(--ink) 85%,var(--surface))}
.jc-btn-play{background:var(--canary);color:var(--black)!important;padding:0 13px}
.jc-btn-play:hover:not(:disabled){background:#ffd52b}
.jc-btn-play[data-stop]{background:var(--tint);color:var(--ink)!important}
.jc-btn-play[data-stop]:hover:not(:disabled){background:var(--tint2)}
.jc-btn-danger{color:var(--red)!important;justify-content:flex-start}
.jc-count{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--tint2);font-size:11px;line-height:18px;text-align:center;font-variant-numeric:tabular-nums}
.jc-link{padding:0;border:0;border-radius:3px;background:none;font-weight:600;text-align:left;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 35%,transparent);text-underline-offset:3px}
.jc-link:hover{text-decoration-color:currentColor}
.jc-tag{display:inline-block;padding:2px 7px;border-radius:5px;background:var(--canary);color:var(--black);font-size:11px;font-weight:600;white-space:nowrap}

/* Bar */
.jc-top{display:flex;justify-content:space-between;align-items:center;gap:8px;height:48px;padding:0 9px;border-bottom:1px solid var(--edge);background:var(--bar);flex:none}
.jc-top-side{display:flex;align-items:center;gap:2px;min-width:0}
.jc-top-side:last-child{flex:none}
.jc-top-side:last-child{gap:4px}
/* Stop stands exactly where Play stood. */
.jc-top .jc-btn-play{min-width:74px;margin-left:4px}
.jc-share-open svg{display:none}
.jc-review[data-status=ok] svg{color:var(--ok)}
.jc-review[data-status=old] svg{color:var(--warn)}
.jc-review[data-open]::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--red)}
.jc-switch{display:flex;align-items:center;gap:7px;min-width:0;height:32px;padding:0 9px;border:0;border-radius:6px;background:none;font-size:14px}
.jc-switch b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-switch svg{flex:none;opacity:.6}
.jc-switch:hover,.jc-switch[aria-expanded=true]{background:var(--tint)}
.jc-title{padding:0 9px;font-size:14px}
@container (max-width:680px){.jc-back .jc-btn-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.jc-top .jc-back{width:30px;padding:0}}
.jc-unsaved,.jc-unsaved>span{display:flex;align-items:center;gap:7px;min-width:0;white-space:nowrap}
.jc-unsaved>span{margin-left:8px;color:var(--warn)}
.jc-unsaved svg,.jc-unsaved button{flex:none}
.jc-unsaved small{overflow:hidden;color:var(--soft);font-size:12px;text-overflow:ellipsis}
.jc-unsaved i{font-style:normal}
@container (max-width:680px){.jc-unsaved,.jc-unsaved>span{flex:none}.jc-unsaved small,.jc-unsaved>span:not(:last-child) b{display:none}}
@container (max-width:440px){.jc-unsaved i,.jc-unsaved>span:not(:last-child){display:none}.jc-unsaved b{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}
@container (max-width:520px){.jc-top :is(.jc-btn-play,.jc-share-open) .jc-btn-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.jc-top .jc-share-open{width:30px;padding:0}.jc-share-open svg{display:block}.jc-top .jc-btn-play{min-width:0;margin-left:2px;padding:0 10px}.jc-top-side,.jc-top-side:last-child{gap:0}}
@container (max-width:400px){.jc-review[data-status=old] svg{display:none}}

.jc-body{position:relative;display:flex;flex:1;min-height:0}
/* The tools at the bottom follow this width, which is smaller while a side panel is open. */
.jc-main{position:relative;flex:1;min-width:0;overflow:hidden;container-type:inline-size}

/* Canvas */
.jc-canvas{position:absolute;inset:0;overflow:hidden;overflow:clip;background:var(--ground);cursor:default;touch-action:none;user-select:none}
.jc-canvas:focus-visible{box-shadow:none}
.jc-canvas[data-ring]:focus-visible{box-shadow:inset 0 0 0 2px var(--pick)}
.jc-canvas[data-drag=pan]{cursor:grabbing}
.jc-hand{position:absolute;inset:0;cursor:grab}
.jc-canvas[data-drag=pan] .jc-hand{cursor:grabbing}
.jc-canvas:is([data-drag=line],[data-tool=connect]),.jc-canvas:is([data-drag=line],[data-tool=connect]) :not(input,textarea){cursor:crosshair!important}
/* A press with a line in your hand is about the screen under it, and not about what lies on that. */
.jc-canvas[data-drag=line] :is(.jc-label,.jc-line-hit,.jc-port,.jc-end,.jc-pin),.jc-canvas:is([data-drag=line],[data-tool=connect]) .jc-missing :is(input,textarea){pointer-events:none}
.jc-world{position:absolute;top:0;left:0;transform-origin:0 0}
.jc-canvas[data-glide]:not([data-drag]) .jc-world{transition:transform .28s cubic-bezier(.2,.8,.2,1)}
.jc-lines{position:absolute;top:0;left:0;width:1px;height:1px;overflow:visible}
.jc-line-hit{fill:none;stroke:transparent;stroke-width:18;pointer-events:stroke;cursor:pointer}
/* Everything that isn't a screen keeps its size once the cards are bigger than normal. */
.jc-line,.jc-card,.jc-line-new{--line:var(--c)}
.jc[data-dark] :is(.jc-line,.jc-card,.jc-line-new){--line:color-mix(in srgb,var(--c) 72%,#fff)}
.jc-line-ink,.jc-line-tip{fill:none;stroke:var(--line);stroke-width:calc(2px*max(min(1,1.2/var(--k)),.62/var(--k)));stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.jc-line:hover .jc-line-ink,.jc-line[data-on] .jc-line-ink{stroke-width:calc(3.5px*max(min(1,1.2/var(--k)),.62/var(--k)))}
.jc-line-new{stroke-dasharray:1 8;stroke-width:calc(3px*max(min(1,1.2/var(--k)),.62/var(--k)))}
.jc-guide{fill:none;stroke:var(--red);stroke-width:calc(1px/var(--k));opacity:.7}

/* Choosing: one outline per screen, one around several, and a box you draw */
.jc-bounds,.jc-twin,.jc-marquee{position:absolute;top:0;left:0;pointer-events:none}
.jc-bounds{box-shadow:0 0 0 calc(1px/var(--k)) var(--pick)}
.jc-marquee{background:color-mix(in srgb,var(--pick) 10%,transparent);box-shadow:inset 0 0 0 calc(1px/var(--k)) var(--pick)}
.jc-twin{border-radius:min(8px,10px/var(--k));background:color-mix(in srgb,var(--pick) 14%,transparent);box-shadow:0 0 0 calc(2px/var(--k)) var(--pick)}
.jc-real{position:absolute;top:100%;left:50%;padding:0 6px;border-radius:4px;background:var(--pickfill);color:#fff;font-size:11px;line-height:18px;font-variant-numeric:tabular-nums;white-space:nowrap;transform:scale(calc(1/var(--k))) translate(-50%,8px);transform-origin:0 0;pointer-events:none}
.jc-canvas:is([data-drag=cards],[data-drag=line]) .jc-real{display:none}

/* A hand that shows how to connect */
.jc-lesson{position:absolute;top:0;left:0;pointer-events:none}
.jc-lesson>svg:first-child{position:absolute;overflow:visible}
.jc-lesson>svg:first-child path{fill:none;stroke:var(--pick);stroke-width:calc(2.5px/var(--k));stroke-linecap:round;stroke-dasharray:1;animation:jc-draw 2.6s cubic-bezier(.5,0,.2,1) infinite}
.jc-lesson-hand,.jc-lesson i{position:absolute;top:0;left:0;offset-path:var(--path);offset-rotate:0deg;offset-anchor:0 0}
.jc-lesson-hand{fill:var(--ink);stroke:var(--surface);stroke-width:1.4;stroke-linejoin:round;overflow:visible;transform:scale(calc(1/var(--k)));transform-origin:0 0;animation:jc-follow 2.6s cubic-bezier(.5,0,.2,1) infinite}
.jc-lesson i{width:0;height:0;offset-distance:0}
.jc-lesson i::before{content:"";position:absolute;width:26px;height:26px;margin:-13px;border-radius:50%;background:var(--pick);opacity:.35;scale:calc(1/var(--k));animation:jc-beat 2.6s infinite}
@keyframes jc-draw{0%,12%{stroke-dashoffset:1;opacity:1}62%,88%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}
@keyframes jc-follow{0%{offset-distance:0;opacity:0}12%{offset-distance:0;opacity:1}62%,88%{offset-distance:100%;opacity:1}100%{offset-distance:100%;opacity:0}}
@keyframes jc-beat{0%{transform:scale(.4);opacity:0}10%{opacity:.4}24%,100%{transform:scale(1.5);opacity:0}}

.jc-label{position:absolute;--z:max(min(1,1/var(--k)),min(2,.8/var(--k)));max-width:calc(var(--room)/var(--z) + 14px);height:22px;padding:0 8px;transform:translate(-50%,-50%) scale(var(--z));border:0;border-radius:11px;background:var(--c);color:#fff!important;font-size:11.5px!important;font-weight:600!important;line-height:22px!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-label[data-empty]{display:grid;place-items:center;width:22px;padding:0;opacity:0;transition:opacity .15s}
.jc-canvas:hover .jc-label[data-empty],.jc-label[data-empty]:focus-visible,.jc-label[data-on]{opacity:1}
.jc-canvas[data-far] .jc-label{height:17px;padding:0 6px;line-height:17px!important}
.jc-canvas[data-far] .jc-label[data-empty]{width:17px;padding:0}
.jc-canvas[data-tiny] .jc-label:not([data-on],:focus-visible){opacity:0}
.jc-label:focus-visible{box-shadow:0 0 0 2px var(--ground),0 0 0 4px var(--ink)}
.jc-label[data-on]:not(:focus-visible){box-shadow:0 0 0 2px var(--ground),0 0 0 3.5px var(--c)}
/* The end of the chosen line, to lead it somewhere else */
.jc-end{position:absolute;width:30px;height:30px;margin:-15px 0 0 -15px;padding:0;border:0;border-radius:50%;background:none;transform:scale(calc(1/var(--k)));cursor:grab!important}
.jc-end::before{content:"";position:absolute;inset:9px;border-radius:50%;background:var(--surface);box-shadow:0 0 0 2.5px var(--c);transition:inset .12s}
.jc-end:is(:hover,:focus-visible)::before,.jc-canvas[data-drag=line] .jc-end::before{inset:7px}
.jc-end:focus-visible{box-shadow:none}
.jc-end:focus-visible::before{box-shadow:0 0 0 2.5px var(--c),0 0 0 4.5px var(--ground),0 0 0 6.5px var(--pick)}

.jc-card{position:absolute;top:0;left:0;cursor:default}
.jc-canvas[data-drag=cards] .jc-card[data-on]{z-index:2}
.jc-name{--s:max(min(1,1/var(--k)),min(4,.95/var(--k)));position:absolute;left:0;bottom:100%;display:flex;align-items:center;gap:6px;width:calc(100%/var(--s));padding-bottom:6px;transform:scale(var(--s));transform-origin:0 100%;color:var(--soft);font-size:12px;font-weight:500;line-height:20px;white-space:nowrap}
.jc-card:is(:hover,[data-on],[data-pointed],[data-target]) .jc-name{color:var(--pick)}
.jc-name span{overflow:hidden;text-overflow:ellipsis}
.jc-name input{min-width:0;max-width:100%;height:20px;margin-left:-4px;padding:0 4px;border:0;border-radius:3px;background:var(--surface);color:var(--ink);box-shadow:0 0 0 1.5px var(--pick)!important;user-select:text}
.jc-name i,.jc-row i{padding:0 .45em;border-radius:.4em;background:var(--tint2);color:var(--soft);font-size:.82em;font-style:normal;font-weight:500;line-height:1.6;flex:none}
.jc i[data-state=error]{background:color-mix(in srgb,var(--red) 14%,transparent);color:color-mix(in srgb,var(--red) 78%,var(--ink))}
.jc-face{position:absolute;inset:0;border-radius:min(8px,10px/var(--k));overflow:hidden;background:#fff;box-shadow:0 0 0 min(1px,1px/var(--k)) color-mix(in srgb,var(--ink) 9%,transparent)}
.jc-canvas:not([data-drag]) .jc-card:is(:hover,[data-pointed]) .jc-face{box-shadow:0 0 0 calc(1.5px/var(--k)) var(--pick)}
.jc-canvas .jc-card[data-on] .jc-face{box-shadow:0 0 0 calc(2px/var(--k)) var(--pick)!important}
.jc-canvas .jc-card[data-target] .jc-face{box-shadow:0 0 0 calc(3.5px/var(--k)) var(--pick)!important}
.jc-card:focus-visible{box-shadow:none}
.jc-card:focus-visible .jc-face{box-shadow:0 0 0 calc(2px/var(--k)) var(--ground),0 0 0 calc(4.5px/var(--k)) var(--pick)!important}
.jc-canvas[data-tool=comment] .jc-card{cursor:copy}
.jc-live{position:absolute;inset:0;pointer-events:none}
.jc-live iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;background:#fff;opacity:0;transition:opacity .25s}
.jc-live[data-state=shown] iframe{opacity:1}
.jc-live:not([data-state=shown])::before{content:"";position:absolute;inset:0;background:linear-gradient(100deg,#f3f2ef 35%,#fbfaf8 50%,#f3f2ef 65%) 0/240% 100%;animation:jc-wait 1.4s linear infinite}
@keyframes jc-wait{from{background-position:120% 0}to{background-position:-120% 0}}

.jc-card[data-kind=missing] .jc-face{background:var(--surface);box-shadow:none;border:2px dashed color-mix(in srgb,var(--line) 65%,transparent)}
.jc-canvas:not([data-drag]) .jc-card[data-kind=missing]:is(:hover,[data-pointed]) .jc-face,.jc-canvas .jc-card[data-kind=missing][data-on] .jc-face{border-color:transparent}
.jc-missing{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px}
.jc-missing b,.jc-missing input{font-size:17px!important;font-weight:700!important;line-height:1.25!important}
.jc-missing :is(input,textarea){width:calc(100% + 12px);margin:0 -6px;padding:4px 6px;border:0;border-radius:6px;background:none;cursor:inherit}
/* The next press on the text starts typing only when its card is the one that is chosen. */
.jc-card:has(>.jc-real) .jc-missing :is(input,textarea):hover{background:var(--tint);cursor:text}
/* Only as tall as its words, so that the rest of the card can be dragged. */
.jc-canvas[data-far] .jc-missing :is(input,textarea){pointer-events:none}
.jc-missing textarea{flex:0 1 auto;field-sizing:content;min-height:3.4em;resize:none;line-height:1.45!important}
.jc-missing ::placeholder{color:var(--soft);opacity:1}
.jc-gone{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:16px;background:var(--surface);overflow-wrap:anywhere}
.jc code{font:12px/1.5 var(--mono)}

/* Never smaller than 24 px, however far away the screens are. */
.jc-port{position:absolute;top:50%;right:0;display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;background:none;color:transparent!important;transform:translate(50%,-50%) scale(max(min(1,1.1/var(--k)),.75/var(--k)));cursor:crosshair!important}
.jc-port svg{position:relative}
.jc-port::before{content:"";position:absolute;inset:11px;border-radius:50%;background:var(--line);opacity:0;transition:inset .12s,opacity .12s}
/* The dot is always there where a line starts, and where one still has to. */
.jc-card[data-ends] .jc-port::before{opacity:1}
.jc-card:not([data-ends]) .jc-port::before,.jc-card:is(:hover,[data-on]) .jc-port::before,.jc-canvas[data-tool=connect] .jc-port::before{inset:9px;background:var(--surface);box-shadow:0 0 0 2px var(--pick);opacity:1}
.jc-port:is(:hover,:focus-visible){color:#fff!important}
.jc-port:is(:hover,:focus-visible)::before{inset:5px!important;background:var(--pickfill)!important}
/* The hand can't take a dot, so only those stay where a line starts. */
.jc-canvas[data-tool=hand] .jc-card:not([data-ends]) .jc-port:not(:focus-visible)::before{opacity:0}
.jc-canvas[data-tool=hand] .jc-card[data-ends] .jc-port:not(:focus-visible)::before{inset:11px;background:var(--line);box-shadow:none}
.jc-port:focus-visible{box-shadow:none}
.jc-port:focus-visible::before{box-shadow:0 0 0 2px var(--ground),0 0 0 4px var(--pick)!important}

.jc-pin{position:absolute;width:26px;height:26px;margin:-26px 0 0 0;padding:0;border:0;border-radius:13px 13px 13px 3px;background:var(--canary);color:var(--black)!important;font-size:12px!important;font-weight:700!important;line-height:26px!important;text-align:center;box-shadow:0 0 0 2px var(--black),0 4px 10px -2px rgb(0 0 0/.35);z-index:1}
.jc-canvas .jc-pin{transform:scale(clamp(.1,.85/var(--k),2.2));transform-origin:0 100%}
.jc-pin[data-off]{display:inline-flex;align-items:center;gap:5px;width:auto;padding:0 8px;border-radius:13px}
.jc-pin[data-off]::before{content:"";order:1;width:5px;height:5px;margin-top:-3px;border:solid;border-width:0 1.75px 1.75px 0;rotate:45deg}
.jc-pin[data-off=up]{margin-top:0;transform-origin:0 0}
.jc-pin[data-off=up]::before{margin-top:3px;rotate:225deg}
.jc-pin:hover,.jc-pin[data-on]{background:var(--black);color:var(--canary)!important}
.jc-pin[data-busy]::after{content:"";position:absolute;inset:-6px;border-radius:inherit;border:2px solid var(--canary);animation:jc-busy 1.6s ease-out infinite}
@keyframes jc-busy{from{opacity:1;transform:scale(.85)}to{opacity:0;transform:scale(1.25)}}
.jc-pin-new{pointer-events:none;animation:jc-drop .25s cubic-bezier(.2,1.6,.4,1)}
@keyframes jc-drop{from{margin-top:-46px;opacity:0}}

/* Somebody else on the canvas */
.jc-pointer{position:absolute;top:0;left:0;z-index:3;display:flex;align-items:flex-start;transform:scale(calc(1/var(--k)));transform-origin:0 0;transition:translate .12s linear;pointer-events:none;white-space:nowrap;animation:jc-in .2s}
.jc-pointer[data-agent]{transition:translate .8s cubic-bezier(.3,.9,.3,1)}
.jc-pointer path{fill:var(--c);stroke:#fff;stroke-width:1.5;stroke-linejoin:round}
.jc-pointer b{margin:14px 0 0 -3px;padding:0 8px;border-radius:4px 10px 10px 10px;background:var(--c);color:#fff;font-size:12px;font-weight:600;line-height:20px}

/* Floating things */
.jc-tools,.jc-pop,.jc-tip,.jc-steps{background:var(--surface);box-shadow:0 0 0 1px var(--edge),0 12px 28px -10px var(--shade)}
.jc-tools{position:absolute;z-index:1;left:50%;bottom:14px;display:flex;align-items:center;gap:4px;padding:5px;border-radius:13px;transform:translateX(-50%)}
.jc-tools .jc-tool{height:32px;border-radius:8px;font-weight:500!important}
.jc-tools .jc-tool:not(.jc-tool-add){width:32px}
.jc-tools .jc-tool[aria-pressed=true]{background:var(--pickfill);color:#fff!important}
/* What a tool is called and its key, right when you point at it */
.jc-tool::before,.jc-tool::after{position:absolute;bottom:calc(100% + 11px);left:50%;padding:0 9px;border-radius:6px;background:var(--black);color:#fff;font-size:12px;font-weight:500;line-height:26px;white-space:nowrap;transform:translateX(-50%);opacity:0;pointer-events:none;transition:opacity .1s .15s}
.jc-tool::after{content:attr(data-tip) "\\2002" attr(data-key)}
.jc-tool:is(:hover,:focus-visible):not(:disabled)::after{opacity:1}
.jc-zoom{display:flex;align-items:center;justify-content:flex-end;gap:5px;height:32px;min-width:62px;padding:0 9px;border:0;border-radius:8px;background:none;font-size:12px!important}
.jc-zoom output{font-variant-numeric:tabular-nums}
.jc-zoom svg{opacity:.6}
.jc-zoom:is(:hover,[aria-expanded=true]){background:var(--tint)}
.jc-pop.jc-zoom-menu{width:248px}
.jc-flip svg{transform:scaleX(-1)}
.jc-help{position:absolute!important;z-index:1;right:14px;bottom:18px;width:32px;height:32px;border-radius:50%;background:var(--surface);box-shadow:0 0 0 1px var(--edge),0 8px 18px -10px var(--shade)}
.jc-help:hover{background:color-mix(in srgb,var(--ink) 6%,var(--surface))!important}
.jc-pop.jc-help-menu{width:220px}
a.jc-row{color:inherit;text-decoration:none}
.jc kbd{margin-left:auto;padding-left:14px;border:0;background:none;box-shadow:none;color:var(--soft);font:inherit;font-size:12px;flex:none}
.jc-pop.jc-keys{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 28px;width:min(720px,calc(100% - 16px));padding:16px 18px 18px}
.jc-keys h3{margin-bottom:6px!important;font-size:12.5px;font-weight:600}
.jc-keys dl{margin:0}
.jc-keys dl>div{display:flex;align-items:center;justify-content:space-between;min-height:26px;gap:10px}
.jc-keys :is(dt,dd){margin:0}
.jc-keys kbd{padding:0}
@container (max-width:640px){.jc-pop.jc-keys{grid-template-columns:minmax(0,1fr);width:300px}}
@container (max-width:500px){.jc-tools .jc-btn-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.jc-tools .jc-tool-add{width:32px;padding:0}.jc-tools{gap:2px}.jc-help{bottom:70px}}
.jc-select{position:relative;display:flex;align-items:center;font-weight:600}
.jc-select select{height:30px;padding:0 24px 0 9px;border:0;border-radius:6px;background:none;appearance:none;font-weight:600}
.jc-select select:hover{background:var(--tint)}
.jc-select option{background:var(--surface);color:var(--ink)}
.jc-select svg{position:absolute;right:9px;pointer-events:none}
.jc-tip{position:absolute;left:50%;top:14px;display:flex;align-items:center;gap:8px;padding:4px 5px 4px 14px!important;border-radius:10px;transform:translateX(-50%);white-space:nowrap}
.jc-pop,.jc-pop:focus-visible{box-shadow:0 0 0 1px var(--edge),0 12px 28px -10px var(--shade)}
.jc-pop{position:absolute;z-index:20;width:264px;max-height:calc(100% - 16px);overflow:auto;padding:8px;border-radius:12px;cursor:default;user-select:auto;animation:jc-in .14s ease-out}
@keyframes jc-in{from{opacity:0;translate:0 4px}}
.jc-away{visibility:hidden}
.jc-pop.jc-note{width:272px;padding:6px;border-radius:14px}
.jc-note .jc-write{display:flex;align-items:flex-end;gap:4px}
.jc-note .jc-write textarea{flex:1;min-width:0;min-height:32px;max-height:180px;padding:6px 8px;background:none}
.jc-note .jc-write textarea:focus-visible{box-shadow:none}
.jc-write .jc-field{margin-top:10px}
.jc-note .jc-field{margin:4px 4px 6px}
.jc-note .jc-write:has(.jc-field){flex-wrap:wrap}
.jc-note .jc-write .jc-send{order:1}
.jc-note .jc-write .jc-field{order:2;flex:1 0 calc(100% - 8px)}
.jc-note .jc-write:has(.jc-field) textarea{flex-basis:calc(100% - 40px)}
.jc-btn.jc-send{width:28px;height:28px;margin:2px;border-radius:50%;background:var(--pickfill);color:#fff!important}
.jc-btn.jc-send:disabled{background:var(--tint2);color:var(--soft)!important}
.jc-pop-title{padding:3px 8px 6px!important;font-weight:600}
.jc-pop-list{max-height:320px;overflow:auto;margin:-3px;padding:3px!important}
.jc-pop>.jc-field,.jc-pop>.jc-btn{margin:4px}
.jc-pop>.jc-btn-danger{padding:0 6px}
.jc-pop>.jc-field+.jc-field{margin-top:10px}
.jc-menu:not(:has(.jc-new)){padding:6px}
.jc-pop.jc-press{width:216px}
.jc-row-danger{color:var(--red)!important}
.jc-row-danger:hover{color:color-mix(in srgb,var(--red) 85%,var(--ink))!important}
.jc-row svg{flex:none}
.jc-row:disabled{opacity:.4;background:none}
.jc-share{display:flex;flex-direction:column;gap:8px;width:300px;max-height:calc(100% - 16px);padding:12px;overflow:auto}
.jc-share>.jc-field,.jc-share>.jc-btn{margin:0}
.jc-share .jc-pop-title{padding:0!important;font-size:14px}
.jc-share .jc-field{font-weight:400}
.jc-share>.jc-btn-solid,.jc-wide{height:34px}
.jc-wide{flex:1}
.jc-hosted,.jc-form{display:flex;flex-direction:column;gap:8px}
.jc-hosted{padding-top:10px}
.jc-pair{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px}
.jc-pair>:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-pair>small,.jc-foot{color:var(--soft);font-size:12px}
.jc-foot{min-height:24px}
.jc-foot .jc-btn{height:24px;margin-right:-9px;font-weight:400!important}
.jc-fill{display:flex;align-items:center;gap:4px;height:36px;padding:0 3px 0 10px;border-radius:7px;background:var(--tint)}
.jc-fill:focus-within:has(input:focus-visible){box-shadow:inset 0 0 0 2px var(--ink)}
.jc-fill input{flex:1;min-width:0;height:100%;padding:0;border:0;background:none}
.jc-fill input:focus-visible{box-shadow:none}
.jc-fill>:is(a,output){flex:1;min-width:0;overflow:hidden;color:inherit;text-decoration:none;text-overflow:ellipsis;white-space:nowrap}
/* A password has to be seen whole. */
.jc-fill:has(output){height:auto;min-height:36px}
.jc-fill>output{padding:6px 0;white-space:normal;overflow-wrap:anywhere}
.jc-fill>a:hover{text-decoration:underline;text-underline-offset:3px}
.jc-tick{display:flex;align-items:center;gap:8px;min-height:24px;cursor:pointer}
.jc-tick input{width:15px;height:15px;margin:0;accent-color:var(--ink);cursor:inherit}
.jc-hosted .jc-acts{gap:2px;margin:0 -9px}
.jc-hosted .jc-pair>.jc-acts{flex:none}
.jc-hosted a.jc-btn{color:inherit;text-decoration:none}
.jc-hosted .jc-busy{padding-left:2px;font-size:inherit}
.jc-hosted .jc-btn[aria-disabled=true]{background:var(--tint)!important}
.jc-connect{font:600 26px/1.3 var(--mono);letter-spacing:.06em;text-align:center;user-select:all}
.jc-bar-fill{height:4px;border-radius:2px;background:var(--tint2);overflow:hidden}
.jc-bar-fill i{display:block;height:100%;border-radius:2px;background:var(--ink);transition:width .2s}
.jc-soon{display:flex;align-items:center;gap:8px;color:var(--soft)}
.jc-soon span{margin-left:auto;font-size:12px}
.jc-more .jc-soon{min-height:30px;padding:4px 8px}
.jc-chips{display:flex;flex-wrap:wrap;gap:5px;padding:4px 4px 6px}
.jc-chips>span{width:100%;color:var(--soft);font-size:12px}
.jc-chip{max-width:100%;height:26px;padding:0 9px;border:0;border-radius:13px;background:var(--tint);font-size:12px!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-chip:hover{background:var(--tint2)}
.jc-ghost{position:fixed;z-index:50;display:flex;align-items:center;gap:7px;padding:7px 12px;border-radius:8px;background:var(--canary);color:var(--black);font-weight:600;box-shadow:0 12px 24px -8px var(--shade);transform:translate(10px,8px) rotate(-2deg);pointer-events:none;white-space:nowrap}
/* In the middle of the canvas, just above what is at the foot of it. */
.jc-body:has(>.jc-panel){--beside:320px}
@container (max-width:680px){.jc-body:has(>.jc-panel){--beside:0px}}
.jc-toast{position:absolute;left:calc(50% - var(--beside,0px)/2);bottom:66px;z-index:30;display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100% - 24px - var(--beside,0px));overflow-wrap:anywhere;text-wrap:balance;padding:9px 14px;border-radius:9px;background:var(--black);color:#fff;transform:translateX(-50%);animation:jc-in .16s ease-out}
.jc-body:has(.jc-corner) .jc-toast{bottom:110px}
@container (max-width:820px){.jc-toast{bottom:110px}}
@container (min-width:681px){.jc-body:has(.jc-corner .jc-steps:not([data-small])) .jc-toast{top:14px;bottom:auto}}
@container (max-width:680px){.jc-body:not(:has(>.jc-panel)):has(.jc-corner .jc-steps:not([data-small])) .jc-toast{top:14px;bottom:auto}}
.jc[data-dark] .jc-toast{box-shadow:0 0 0 1px var(--edge)}
.jc-toast[data-bad]{background:#a3200a}
.jc-toast button{padding:2px;border:0;border-radius:4px;background:none;color:var(--canary)!important;font-weight:600;white-space:nowrap}

/* Rows */
.jc-row{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:4px 8px;border:0;border-radius:6px;background:none;text-align:left;user-select:none}
.jc-row:hover{background:var(--tint)}
.jc-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-row small{margin-left:7px;color:var(--soft);font-size:12px}
.jc-row>i{display:grid;flex:none;padding:0;background:none}
.jc-row em{margin-left:auto;color:var(--soft);font-size:12px;font-style:normal;flex:none}
.jc-row[aria-current]{background:var(--tint);font-weight:600}
.jc-row-add{font-weight:600!important}
.jc-menu .jc-pop-list+.jc-row-add{margin-top:6px}

.jc-row em.jc-dot{display:grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:9px 9px 9px 2px;background:var(--canary);color:var(--black);font-size:11px;font-weight:700;line-height:1}

/* The panel for what is chosen */
.jc-inspect{width:264px;animation:none}
.jc-inspect .jc-panel-body{padding:14px 16px 24px}
.jc-inspect .jc-panel-body>*+*{margin-top:0!important}
.jc-inspect h2{min-height:32px;overflow-wrap:anywhere;font-size:14px;line-height:32px}
.jc-inspect-close{position:absolute!important;top:9px;right:8px;z-index:1}
.jc-inspect:has(.jc-inspect-close) :is(h2,.jc-namebox-big){width:calc(100% - 26px)}
.jc-namebox{display:block;width:calc(100% + 16px);height:32px;margin:0 -8px;padding:0 8px;border:0;border-radius:6px;background:none;text-overflow:ellipsis}
.jc-namebox-big{margin-bottom:4px;font-size:14px!important;font-weight:700!important}
.jc-namebox:hover{background:var(--tint)}
.jc-namebox:focus{background:none;box-shadow:inset 0 0 0 1.5px var(--pick)}
.jc-prop{display:flex;align-items:center;gap:2px;min-height:32px}
.jc-prop>span{width:52px;flex:none;color:var(--soft)}
.jc-prop>em{flex:1;min-width:0;overflow:hidden;font-style:normal;text-overflow:ellipsis;white-space:nowrap}
.jc-prop .jc-btn-icon{width:26px;height:26px}
.jc-prop .jc-btn-line{height:28px}
.jc-prop .jc-select{flex:1;min-width:0}
.jc-prop .jc-select select{height:28px;padding-left:8px;font-weight:400;overflow:hidden;text-overflow:ellipsis}
.jc-inspect .jc-panel-body>.jc-sec{margin-top:16px!important}
.jc-sec>header{display:flex;align-items:center;justify-content:space-between;min-height:28px}
.jc-panel .jc-sec h3{margin:0;color:var(--ink);font-size:13px;font-weight:600}
.jc-panel .jc-sec h3 span{margin-left:7px;color:var(--soft);font-weight:400}
.jc-sec .jc-btn-icon{width:26px;height:26px;margin-right:-7px}
.jc-sec>.jc-row{width:calc(100% + 16px);margin:0 -8px}
.jc-row[data-kind=missing]>span{color:var(--soft)}
.jc-align{display:flex;gap:2px;margin:4px -8px 0}
.jc-inspect .jc-panel-body>.jc-quiet{margin-top:14px!important}

/* Stories, laid out like Storybook's sidebar */
.jc-tree{--component:#006deb;--story:#1ba9a6;--folder:#6f2cac;width:calc(100% + 16px);margin:0 -8px!important;list-style:none}
.jc[data-dark] .jc-tree{--component:#479dff;--story:#37d5d3;--folder:#b98bea}
.jc-leaf{display:flex;align-items:center;gap:6px;width:100%;min-height:28px;padding:3px 8px;border:0;border-radius:5px;background:none;font-size:14px!important;line-height:1.35!important;text-align:left;user-select:none}
.jc-leaf:hover{background:color-mix(in srgb,var(--component) 9%,transparent)}
.jc-leaf svg{flex:none;color:var(--soft)}
.jc-leaf[data-leaf]>svg{margin-left:14px}
.jc-leaf .jc-kind{color:var(--component)}
.jc-leaf[data-kind=folder] .jc-kind{color:var(--folder)}
.jc-leaf[data-kind=story] .jc-kind{color:var(--story)}
.jc-leaf[data-kind=root]{color:var(--soft)}
.jc-tree li:not(:first-child)>.jc-leaf[data-kind=root]{margin-top:10px}
.jc-leaf span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-leaf small{margin-left:6px;color:var(--soft);font-size:12px}
.jc-leaf em{margin-left:auto;flex:none}
.jc-leaf em svg{color:var(--ok)}

/* Side panel */
.jc :is(.jc-panel,.jc-pop):focus-visible{outline:0}
.jc-panel:focus-visible{box-shadow:none}
.jc-panel{display:flex;flex-direction:column;width:320px;flex:none;border-left:1px solid var(--edge);background:var(--surface);animation:jc-slide .2s cubic-bezier(.2,.8,.2,1)}
@keyframes jc-slide{from{opacity:0;translate:16px 0}}
.jc-panel>header{display:flex;align-items:center;justify-content:space-between;padding:9px 9px 5px 16px}
.jc-panel>header:has(.jc-tabs){padding-bottom:10px}
.jc-panel h2{font-size:14px;font-weight:700}
.jc-tabs{display:flex;gap:2px;margin-left:-9px}
.jc-tab{display:flex;align-items:center;gap:5px;height:30px;padding:0 9px;border:0;border-radius:6px;background:none;color:var(--soft)!important;font-weight:600!important;white-space:nowrap}
.jc-tab span{font-weight:400;font-variant-numeric:tabular-nums}
.jc-tab:hover{color:var(--ink)!important}
.jc-tab[aria-selected=true]{background:var(--tint);color:var(--ink)!important}
.jc-panel-body{flex:1;min-height:0;overflow:auto;padding:4px 16px 24px}
.jc-panel-body>*+*{margin-top:14px!important}
.jc-panel h3{margin-bottom:4px;color:var(--soft);font-size:12.5px;font-weight:400}
.jc-hint{color:var(--soft)}
.jc-none{color:var(--soft)}
.jc-search{display:flex;align-items:center;gap:8px;height:34px;padding:0 10px;border-radius:7px;position:sticky;top:0;z-index:1;background:color-mix(in srgb,var(--ink) 7%,var(--surface))}
.jc-search:focus-within{box-shadow:inset 0 0 0 2px var(--ink)}
.jc-search input{flex:1;min-width:0;height:100%;border:0;background:none}
.jc-search input:focus-visible{box-shadow:none}
.jc-field{display:flex;flex-direction:column;gap:5px;font-weight:600}
.jc-field :is(input,select){height:34px;padding:0 10px;border:0;border-radius:7px;background:var(--tint);font-weight:400}
.jc-field select{padding-inline:6px}
.jc-field :is(input,select):focus-visible{box-shadow:inset 0 0 0 2px var(--ink)}
.jc-new .jc-field input[aria-invalid=true]{box-shadow:inset 0 0 0 2px var(--red)}
.jc ::placeholder{color:var(--soft);opacity:1}
.jc-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}

.jc-thread{position:relative;display:grid;gap:3px;padding-left:30px;overflow-wrap:anywhere;cursor:pointer}
.jc-thread:is([data-on],[data-new]){cursor:auto}
.jc-thread[data-new]{padding:0}
.jc-thread>.jc-write,.jc-thread>.jc-reply{margin-top:7px}
.jc-thread[data-done]{color:var(--soft)}
.jc-words{white-space:pre-wrap}
.jc-words .jc-link{color:inherit;font-weight:inherit}
.jc-num{position:absolute;left:0;top:0;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:10px 10px 10px 3px;background:var(--canary);color:var(--black)!important;font-size:11px!important;font-weight:700!important}
.jc-thread[data-done] .jc-num{background:var(--tint2);color:var(--soft)!important}
.jc-quiet{margin:3px 0 0 -9px;gap:0}
.jc-quiet .jc-btn{color:var(--soft)!important;font-weight:400!important}
.jc-quiet .jc-btn:hover{color:var(--ink)!important}
.jc-quiet .jc-sure,.jc-quiet .jc-sure:hover{color:var(--red)!important;font-weight:600!important}
.jc-who{display:flex;align-items:center;gap:6px;min-width:0}
.jc-who b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-who span{flex:0 9 auto;color:var(--soft);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-who time{margin-left:auto;color:var(--soft);font-size:12px;flex:none}
.jc-about{color:var(--soft);font-size:12px}
.jc-ai{flex:none;white-space:nowrap;padding:0 5px;border-radius:4px;background:var(--tint2);font-size:10.5px;font-style:normal;font-weight:600;line-height:16px}
.jc-busy{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:600}
.jc-busy::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--canary);box-shadow:0 0 0 1.5px var(--black)}
.jc-write textarea{display:block;width:100%;padding:7px 10px;border:0;border-radius:7px;background:var(--tint);resize:none;field-sizing:content;max-height:200px}
.jc-write textarea:focus-visible{box-shadow:inset 0 0 0 2px var(--ink)}
.jc-approval{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.jc-approval[data-old]{display:block}
.jc-changes{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px!important;color:var(--soft)}
.jc-changes .jc-chip{color:var(--ink)}
.jc-approval p{min-width:0;overflow-wrap:anywhere}
.jc-when{color:var(--soft);font-size:12px}
.jc-ok{display:flex;align-items:center;gap:7px;color:var(--ok);font-weight:600}
.jc-warn{color:var(--warn);font-weight:600}
.jc-unchecked p+p{margin-top:2px;overflow-wrap:anywhere}
.jc-code{padding:10px 12px;border-radius:9px;background:var(--tint)}
.jc-code pre{margin:0 0 10px;padding:0;border:0;background:none;font:12px/1.55 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}
@container (max-width:680px){.jc-panel{position:absolute;inset:0 0 0 auto;z-index:15;width:min(340px,100%);box-shadow:-16px 0 32px -16px var(--shade)}.jc-inspect{width:min(280px,100%)}}

.jc-item{display:flex;align-items:center;gap:10px;line-height:1.3}
.jc-item p{flex:1;min-width:0;overflow-wrap:anywhere}
.jc-item small{display:block;color:var(--soft);font-size:12px}
.jc-tile{--c:#c9290a;display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:var(--c);color:#fff;flex:none}
.jc-tile[data-kind=alone]{--c:#006deb}
.jc-tile[data-kind=state]{--c:#7a45e5}
.jc-skip{width:24px;height:24px;color:var(--soft)!important;opacity:0}
.jc-item+.jc-item{margin-top:14px!important}
.jc-item .jc-skip{margin-right:-6px}
:is(.jc-item,.jc-idea):is(:hover,:focus-within) .jc-skip{opacity:1}
@media (hover:none){.jc-skip{opacity:1}}
.jc-fold{margin-left:-9px;color:var(--soft)!important;font-weight:400!important}
.jc-idea{display:flex;align-items:center;gap:5px;min-height:34px}
.jc-idea p{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-idea[data-off] p{color:var(--soft)}
.jc-idea .jc-btn{height:24px}
.jc-select-wide{border-radius:7px;background:var(--tint)}
.jc-select-wide select{width:100%;height:34px;padding-left:10px}
.jc-ask{display:flex;align-items:center;gap:10px;width:calc(100% + 16px);margin:0 -8px;padding:7px 8px;border:0;border-radius:6px;background:none;text-align:left}
.jc-ask:hover{background:var(--tint)}
.jc-ask span{flex:1}
.jc-ask svg{flex:none;color:var(--soft)}

/* An iPhone zooms in on a box with smaller letters, and then the page is wider than the phone. */
@media (hover:none) and (max-width:599px){.jc :is(input,textarea,select){font-size:16px!important}}

/* Empty pages */
.jc-blank,.jc-start{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center}
.jc-blank{position:absolute;inset:0;justify-content:center;padding:24px;background:var(--ground);overflow:auto}
.jc-blank h1{font-size:24px;font-weight:700;letter-spacing:-.015em;line-height:1.2;text-wrap:balance}
.jc-blank p{max-width:46ch;color:var(--soft);text-wrap:pretty}
.jc-blank .jc-link{color:var(--ink)}
.jc-start{position:absolute;left:50%;top:44%;width:min(320px,90%);transform:translate(-50%,-50%)}
.jc-start b{font-size:18px}
.jc-start p{color:var(--soft)}
.jc-new{display:flex;flex-direction:column;gap:12px;width:min(300px,100%);text-align:left}
.jc-else{width:min(300px,100%);max-height:320px;margin-top:12px;padding:6px;border-radius:12px;background:var(--surface);box-shadow:0 0 0 1px var(--edge);overflow:auto}
.jc-blank .jc-new{margin:12px 0;padding:18px;border-radius:12px;background:var(--surface);box-shadow:0 0 0 1px var(--edge)}
.jc-pop .jc-new{padding:6px}
.jc-sizes{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.jc-sizes legend{padding:0;margin-bottom:5px;font-weight:600}
.jc-sizes input{position:absolute;opacity:0}
.jc-sizes span{display:grid;place-items:center;height:32px;border-radius:7px;background:var(--tint);cursor:pointer}
.jc-sizes :checked+span{box-shadow:inset 0 0 0 2px var(--ink);font-weight:600}
.jc-sizes :focus-visible+span{box-shadow:var(--focus)}

/* The first page */
.jc-welcome{flex-direction:row;flex-wrap:wrap;align-content:safe center;gap:40px 72px;text-align:left}
.jc-welcome>div:first-child{display:flex;flex-direction:column;gap:10px;width:min(340px,100%)}
.jc-welcome .jc-new{width:100%}
.jc-found{min-width:0}
.jc-found legend{padding:0;margin-bottom:5px;font-weight:600}
.jc-found .jc-search{margin-bottom:4px}
.jc-found>div{max-height:176px;margin:0 -8px;overflow:auto}
.jc-found div label{display:flex;align-items:center;gap:9px;min-height:28px;padding:0 8px;border-radius:6px;cursor:pointer}
.jc-found div label:hover{background:var(--tint)}
.jc-found input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:var(--pickfill)}
.jc-found span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.jc-tour{width:min(440px,100%)}
.jc-tour svg{display:block;width:100%;overflow:visible}
.jc-tour svg *{transition:opacity .35s,stroke-dashoffset .8s,fill .35s,stroke .35s}
.jc-tour path{fill:none;stroke:color-mix(in srgb,var(--ink) 24%,var(--surface));stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.jc-tour-screen>rect:first-child{fill:var(--surface);stroke:color-mix(in srgb,var(--ink) 14%,var(--surface));stroke-width:1.5}
.jc-t-fill{fill:color-mix(in srgb,var(--ink) 10%,var(--surface))}
.jc-t-button{fill:color-mix(in srgb,var(--ink) 30%,var(--surface))}
.jc-tour .jc-t-tick{stroke-width:5}
.jc-tour .jc-tour-line{stroke:#2a6bdc;stroke-dasharray:1;stroke-dashoffset:0}
.jc-tour .jc-tour-line+.jc-tour-line{stroke:#14804f}
.jc-tour .jc-tour-late{stroke:#d92d0a!important}
.jc-tour svg[data-at="0"] .jc-tour-line{animation:jc-line-in .9s backwards}
.jc-tour svg[data-at="0"] .jc-tour-line+.jc-tour-line{animation-delay:.7s}
@keyframes jc-line-in{from{stroke-dashoffset:1}}
.jc-tour svg:is([data-at="0"],[data-at="1"]) :is(.jc-tour-late,.jc-tour-lost){opacity:0}
.jc-tour-lost rect{fill:var(--surface);stroke:#d92d0a;stroke-width:2;stroke-dasharray:5 5}
.jc-tour-pin{opacity:0;fill:var(--canary)}
.jc-tour .jc-tour-pin path{stroke:var(--black);stroke-width:1.5}
.jc-tour .jc-tour-pin path:first-child{fill:var(--canary)}
.jc-tour svg:is([data-at="3"],[data-at="4"]) .jc-tour-pin{opacity:1}
.jc-tour-ok{opacity:0}
.jc-tour svg[data-at="4"] .jc-tour-ok{opacity:1}
.jc-tour-ok rect{fill:#1a7f45}
.jc-tour .jc-tour-ok path{stroke:#fff;stroke-width:2.2}
.jc-tour-ok text{fill:#fff;font:600 12.5px var(--font)}
.jc-tour .jc-tour-hand{fill:var(--ink);stroke:var(--surface);stroke-width:1.2;opacity:0;scale:1.4}
.jc-tour svg[data-at="1"] .jc-tour-hand{animation:jc-tour-tap 2.8s both}
.jc-tour svg[data-at="1"] [data-n="1"] .jc-t-button{animation:jc-tour-lit 2.8s both}
.jc-tour svg[data-at="1"] [data-n="2"] .jc-t-button{animation:jc-tour-lit 2.8s 1.1s both}
@keyframes jc-tour-tap{0%{translate:110px 170px;opacity:0}16%,34%{translate:72px 130px;opacity:1}56%,84%{translate:206px 130px;opacity:1}100%{translate:206px 130px;opacity:0}}
@keyframes jc-tour-lit{0%,22%,48%,100%{fill:color-mix(in srgb,var(--ink) 30%,var(--surface))}26%,42%{fill:var(--canary)}}
.jc-tour ol{margin-top:18px!important;list-style:none}
.jc-tour li button{width:100%;padding:5px 8px;border:0;border-radius:6px;background:none;color:var(--soft);font-size:14px;text-align:left}
.jc-tour li button:hover{color:var(--ink)}
.jc-tour li button[aria-current]{color:var(--ink);font-weight:600}

/* Get started */
.jc-corner{position:absolute;right:14px;bottom:62px;z-index:1}
@container (max-width:500px){.jc-corner{right:56px;bottom:65px}}
.jc-steps{width:252px;border-radius:12px;animation:jc-in .2s ease-out}
.jc-inspect .jc-steps{width:auto;margin:0 8px 8px;background:color-mix(in srgb,var(--ink) 4%,var(--surface));box-shadow:none;animation:none}
.jc-steps>header{display:flex;align-items:center;padding:6px 6px 0}
.jc-steps>header>button:first-child{display:flex;flex:1;align-items:center;gap:8px;height:30px;padding:0 8px;border:0;border-radius:7px;background:none}
.jc-steps>header>button:first-child:hover{background:var(--tint)}
.jc-steps>header span{color:var(--soft);font-size:12px;font-variant-numeric:tabular-nums}
.jc-steps>header>button:first-child svg{margin-left:auto;opacity:.6}
.jc-steps[data-small]{width:auto}
.jc-steps[data-small]>header{padding:4px}
.jc-steps[data-small]>header svg{transform:rotate(180deg)}
.jc-steps .jc-btn-icon{width:26px;height:26px}
.jc-steps ol{padding:2px 6px 8px!important;list-style:none}
.jc-steps li button{display:flex;gap:10px;width:100%;padding:5px 8px;border:0;border-radius:7px;background:none;text-align:left}
.jc-steps li button:hover{background:var(--tint)}
.jc-steps li i{display:grid;place-items:center;width:16px;height:16px;margin-top:1.500px;border-radius:50%;box-shadow:inset 0 0 0 1.500px color-mix(in srgb,var(--ink) 26%,transparent);color:#fff;flex:none}
.jc-steps li[data-done] i{background:#1a7f45;box-shadow:none}
.jc-steps li[data-done] span{color:var(--soft)}
.jc-steps [aria-current] span{font-weight:600}
.jc-steps [aria-current] i{box-shadow:inset 0 0 0 1.500px var(--pick)}
.jc-steps small{display:block;color:var(--soft);font-size:12px;font-weight:400;text-wrap:pretty}
@container (max-width:680px),(max-height:420px){.jc-steps:not([data-small]) small{display:none}}

/* Play */
.jc-play{position:absolute;inset:0;display:flex;flex-direction:column;background:var(--app)}
.jc-play:focus-visible{box-shadow:none}
.jc-play-top{display:grid;grid-template-columns:1fr minmax(0,auto) 1fr;align-items:center;gap:4px;padding:8px 10px 0}
.jc-play-top>:first-child{justify-self:start}
.jc-play-top>:last-child{display:flex;justify-self:end}
.jc-trail{position:relative;display:flex;justify-content:flex-end;max-width:100%;min-width:0;padding:3px!important;list-style:none;overflow:hidden;color:var(--soft);white-space:nowrap}
.jc-trail li{flex:none}
.jc-trail [data-cut]{visibility:hidden}
.jc-trail button{padding:0;border:0;border-radius:3px;background:none;color:inherit}
.jc-trail button:hover{color:var(--ink)}
.jc-trail li+li::before{content:"";display:inline-block;width:16px;height:2px;margin:0 9px;vertical-align:middle;border-radius:1px;background:var(--red)}
.jc-trail [aria-current]{max-width:100%;overflow:hidden;text-overflow:ellipsis;color:var(--ink);font-weight:700}
.jc-stage{position:relative;flex:1;min-height:0;margin:14px 20px;display:grid;place-items:center;overflow:hidden;overflow:clip;overflow-clip-margin:40px}
:is(.jc-device,.jc-device-was){grid-area:1/1;position:relative;border-radius:12px;background:var(--surface);box-shadow:0 0 0 1px var(--edge),0 24px 48px -24px var(--shade);animation:jc-next .32s cubic-bezier(.2,.8,.2,1)}
:is(.jc-device,.jc-device-was)[data-size=phone]{border-radius:22px}
/* The next screen waits out of sight until it is drawn, and then comes in over the last one. */
.jc-device[data-wait]{opacity:0;pointer-events:none;animation:none}
.jc-device-was{pointer-events:none;animation:none}
.jc-device-was[data-over]{animation:jc-over .12s .2s both}
@keyframes jc-over{to{opacity:0}}
@keyframes jc-next{from{opacity:0;translate:36px 0}}
:is(.jc-device,.jc-device-was) iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;border-radius:inherit;background:#fff;opacity:0}
:is(.jc-device,.jc-device-was) iframe[data-shown]{opacity:1}
.jc-said{position:absolute;left:50%;bottom:12px;z-index:2;width:max-content;max-width:calc(100% - 24px);padding:8px 14px;border-radius:9px;background:var(--black);color:#fff;overflow-wrap:anywhere;text-align:center;text-wrap:balance;pointer-events:none;transform:translateX(-50%);animation:jc-in .16s ease-out}
.jc[data-dark] .jc-said{box-shadow:0 0 0 1px var(--edge)}
.jc-play-missing{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;border-radius:inherit;border:2px dashed color-mix(in srgb,var(--red) 65%,transparent);background:var(--surface);text-align:center}
.jc-play-missing h2{font-size:22px;line-height:1.2}
.jc-play-missing p{max-width:34ch;color:var(--soft)}
.jc-play-pinner{position:absolute;inset:0;border:0;border-radius:inherit;background:none;cursor:copy!important}
.jc-play-pinner[data-through]{pointer-events:none}
.jc-exits{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px 16px}
.jc-exits>span{color:var(--soft)}
.jc-exit{display:flex;align-items:center;gap:8px;height:36px;padding:0 14px;border:0;border-radius:18px;background:var(--surface);box-shadow:inset 0 0 0 1.5px var(--c,var(--red))}
.jc-exit:hover{background:var(--c,var(--red));color:#fff}
.jc-exit small{color:var(--soft);font-size:12px}
.jc-exit:hover small{color:inherit}
.jc-exits[data-nudge=a] .jc-exit{animation:jc-nudge-a .4s}
.jc-exits[data-nudge=b] .jc-exit{animation:jc-nudge-b .4s}
/* On a phone many ways on would leave no room for the screen. Half a row that shows says that there are more. */
@container (max-width:520px){.jc-play-top .jc-btn-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.jc-exits{align-content:start;max-height:122px;padding-top:6px;margin-top:-6px;overflow-y:auto}}
@keyframes jc-nudge-a{40%{translate:0 -6px}}
@keyframes jc-nudge-b{40%{translate:0 -6px}}

@media (prefers-reduced-motion:reduce){.jc *,.jc *::before,.jc *::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;
