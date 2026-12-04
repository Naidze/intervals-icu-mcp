// Styles for the readiness tiles and the Readiness page (readypage.js), added to the shared page CSS.
export const READY_CSS = `
.note.sm{font-size:12.5px}
.rhead .more{margin-left:auto;align-self:flex-start;text-decoration:none;color:var(--accent);font-weight:650;white-space:nowrap}
.tiles{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:14px}
@media (min-width:760px){.tiles{grid-template-columns:repeat(3,1fr)}}
a.tile{display:flex;flex-direction:column;text-decoration:none;background:var(--soft);border-radius:12px;padding:9px 11px;line-height:1.25;min-width:0}
a.tile:hover{outline:1px solid var(--accent)}
a.tile .tk{font-size:12px;color:var(--muted)}a.tile b{font-size:18px}a.tile em{font-size:12px;color:var(--muted);font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rsrc{margin:10px 0 0}
.rsrcform{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:12px 0 0}.rsrcform .note{margin:0}
.dgrid{display:grid;grid-template-columns:1fr;gap:12px;margin-top:12px}
@media (min-width:760px){.dgrid{grid-template-columns:1fr 1fr}}
.ds{padding:14px;scroll-margin-top:70px}.ds h3{font-size:15px;margin:0}.ds h4{font-size:13px;color:var(--muted);margin:12px 0 4px;font-weight:600}
.ds:target{border-color:var(--accent)}
.dh{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}.kv{font-size:13px;color:var(--muted)}.kv b{color:var(--ink)}
.gpos{color:var(--accent)}
svg.ch{width:100%;height:auto;display:block}
.ax{font-size:10.5px;fill:var(--muted)}.gl{stroke:var(--line);stroke-dasharray:3 4}
.sleepband{fill:color-mix(in srgb,var(--z2) 12%,transparent)}.actband{fill:color-mix(in srgb,var(--z5) 16%,transparent)}
.bbarea{fill:color-mix(in srgb,var(--z2) 22%,transparent)}.bbline{fill:none;stroke:var(--z2);stroke-width:2.5;stroke-linejoin:round}
.okband{fill:color-mix(in srgb,var(--z3) 14%,transparent)}
.avgline{fill:none;stroke:var(--muted);stroke-width:2;stroke-dasharray:5 4}.dot{fill:var(--z3)}.dot.now{fill:var(--accent);stroke:var(--card);stroke-width:2}
.loadline{fill:none;stroke:var(--z5);stroke-width:2.5;stroke-linejoin:round}
.rollline{fill:none;stroke:var(--ink);stroke-width:2.2;stroke-linejoin:round}
.stagebar{display:flex;height:16px;border-radius:6px;overflow:hidden;gap:2px}.stagebar.mini{height:10px;margin-top:8px}
.s-deep,.f-deep{background:#2f4fb5;fill:#2f4fb5}.s-light,.f-light{background:#6d9cf0;fill:#6d9cf0}.s-rem,.f-rem{background:#b07be6;fill:#b07be6}.s-awake,.f-awake{background:#e88aa8;fill:#e88aa8}
.stagekey{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:13px}.stagekey i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}.stagekey em{color:var(--muted);font-style:normal}
.focus .frow{display:grid;grid-template-columns:96px 1fr 40px;gap:8px;align-items:center;font-size:13px;margin:6px 0}.focus .frow b{text-align:right}
.ftrack{position:relative;height:12px;background:var(--soft);border-radius:6px;overflow:hidden}.ftrack i{position:absolute;top:0;bottom:0;left:0;border-radius:6px}.fopt{background:color-mix(in srgb,var(--z3) 30%,transparent)}.fval{opacity:.85;height:6px;top:3px!important}
.gstats{display:grid;grid-template-columns:1fr 1fr;gap:8px}.gstats div{background:var(--soft);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;min-width:0}.gstats span{font-size:12px;color:var(--muted)}.gstats b{font-size:17px}.gstats em{font-size:12px;color:var(--muted);font-style:normal}
svg.spark{width:100%;height:30px;display:block;margin-top:4px}.sparkline{fill:none;stroke:var(--accent);stroke-width:2;vector-effect:non-scaling-stroke}.bbs{stroke:var(--z2)}.lds{stroke:var(--z5)}.sts{stroke:var(--ink)}
.te{margin:8px 0 4px;max-width:520px}.terow{display:grid;grid-template-columns:78px 1fr 30px 112px;gap:8px;align-items:center;font-size:13px;margin:3px 0}.terow span{color:var(--muted)}.terow b{text-align:right}.terow em{font-style:normal;color:var(--muted);font-size:12.5px}
.tebar{height:8px;border-radius:4px;background:var(--soft);overflow:hidden;display:block}.tebar i{display:block;height:100%;border-radius:4px}.tebar.ae i{background:var(--z3)}.tebar.an i{background:var(--z5)}
@media (max-width:420px){.terow{grid-template-columns:72px 1fr 28px}.terow em{display:none}}
.throffer,.thrdone{margin-top:12px}.throffer h3{margin:0 0 8px;font-size:16px}.throffer ul{list-style:none;margin:0 0 6px;padding:0}.throffer li{display:grid;grid-template-columns:56px 1fr;gap:0 10px;padding:6px 0;border-top:1px solid var(--line)}.throffer li:first-child{border-top:0}.throffer li small{grid-column:2;margin:0}.throffer s{color:var(--muted)}.throffer .acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.note.bad{color:var(--err)}
`;
