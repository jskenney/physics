/** Hand-drawn style line icons. All share one 24-unit grid and round pen. */
const paths: Record<string, string> = {
  crayon: '<path d="M4 20l1.2-4.6L15.8 4.8a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L8.6 18.8z"/><path d="M13.9 6.7l3.4 3.4"/><path d="M5.2 15.4l3.4 3.4"/>',
  line: '<path d="M4.5 19.5L19.5 4.5"/><circle cx="4.5" cy="19.5" r="1.6"/><circle cx="19.5" cy="4.5" r="1.6"/>',
  rect: '<path d="M4.3 6.2l15.5-.4.2 12.3-15.9.3z"/>',
  circle: '<path d="M12 3.6c5 0 8.5 3.6 8.4 8.5-.1 4.800-3.800 8.300-8.500 8.300-4.800 0-8.300-3.700-8.300-8.400 0-4.800 3.600-8.400 8.400-8.400z"/>',
  polygon: '<path d="M12 3.500l8.300 6-3.200 10H7l-3.300-10z"/><circle cx="12" cy="3.500" r="1.300"/><circle cx="20.300" cy="9.500" r="1.300"/><circle cx="3.700" cy="9.500" r="1.300"/>',
  select: '<path d="M6 3.500l11.500 9.300-5 .8 2.900 5.900-2.300 1.100-2.900-6-3.800 3.500z"/>',
  eraser: '<path d="M9.500 19.500L4 14l9.500-9.500 6.500 6.500-8.500 8.500z"/><path d="M8.800 9.300l6 6"/><path d="M9.500 19.500H20"/>',
  undo: '<path d="M8.500 5L4 9.500 8.500 14"/><path d="M4.500 9.500h9.800a5.200 5.200 0 0 1 0 10.400H9"/>',
  redo: '<path d="M15.500 5L20 9.500 15.500 14"/><path d="M19.500 9.500H9.700a5.200 5.200 0 0 0 0 10.400H15"/>',
  play: '<path d="M7.500 4.800l11.300 7.200-11.300 7.200z" fill="currentColor"/>',
  pause: '<path d="M8.500 5v14M15.500 5v14" stroke-width="3.200"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.300-5.200"/><path d="M4.500 4.500v4.700h4.700"/>',
  step: '<path d="M6 5.500l8.500 6.500L6 18.500z"/><path d="M18 5.500v13"/>',
  trash: '<path d="M5 7h14"/><path d="M9.500 7V4.800h5V7"/><path d="M6.800 7l.9 12.500h8.600L17.200 7"/><path d="M10.300 10.500v6M13.700 10.500v6"/>',
  zoomIn: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/><path d="M10.500 8v5M8 10.500h5"/>',
  zoomOut: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/><path d="M8 10.500h5"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
  scenes: '<path d="M4 5.500c2.800-1 5.300-.8 8 .7 2.700-1.500 5.200-1.700 8-.7v13c-2.800-1-5.300-.8-8 .7-2.700-1.500-5.200-1.700-8-.7z"/><path d="M12 6.200v13"/>',
  duplicate: '<rect x="8.500" y="8.500" width="11" height="11" rx="1.500"/><path d="M15.500 8.500v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3"/>',
  grid: '<path d="M4 4h16v16H4z"/><path d="M4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16"/>',
  tidy: '<path d="M5 19L15.500 8.500"/><path d="M17 3.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z"/><path d="M7 4.500v3M5.500 6h3"/>',
  moving: '<circle cx="12" cy="7.500" r="3.500"/><path d="M12 13.500v6.500M8.800 17l3.200 3.200 3.200-3.200"/>',
  fixed: '<path d="M12 3.500a4 4 0 0 1 4 4c0 2-1.300 3.200-2.300 4.200L12 13.500l-1.700-1.800C9.300 10.700 8 9.500 8 7.500a4 4 0 0 1 4-4z"/><path d="M12 13.500V20"/><path d="M7 20h10"/>',
  decor: '<path d="M4.500 19.500c1-6.500 5-12.500 15-15-1 9-6 14-15 15z"/><path d="M4.500 19.500L13 11"/>',
  wheel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.6"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/>',
  pin: '<circle cx="12" cy="12" r="5.500"/><circle cx="12" cy="12" r="1.300" fill="currentColor"/>',
  weld: '<path d="M12 5l7 7-7 7-7-7z"/><path d="M9.500 12h5M12 9.500v5"/>',
  motor: '<circle cx="12" cy="12" r="3.200"/><path d="M5 12a7 7 0 0 1 12.500-4.300"/><path d="M17.800 3.800l-.2 4.200-4.100-.6"/><path d="M19 12a7 7 0 0 1-12.500 4.300"/><path d="M6.200 20.200l.2-4.200 4.100.6"/>',
  spring: '<path d="M4 12h2l1.500-5 3 10 3-10 3 10 1.500-5h2"/>',
  rope: '<path d="M4 6c2 9 14 9 16 0"/><circle cx="4" cy="6" r="1.500"/><circle cx="20" cy="6" r="1.500"/>',
  gear: '<circle cx="12" cy="12" r="5.500"/><circle cx="12" cy="12" r="1.500"/><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3M6 6l2.100 2.100M15.900 15.900L18 18M18 6l-2.100 2.100M8.100 15.900L6 18"/>',
  pulley: '<circle cx="12" cy="7" r="3.500"/><circle cx="12" cy="7" r="0.800" fill="currentColor"/><path d="M8.500 7v10M15.500 7v6"/><rect x="6.500" y="17" width="4" height="3.500" rx="0.500"/><rect x="13.500" y="13" width="4" height="3.500" rx="0.500"/>',
  slider: '<path d="M3.500 12h17"/><path d="M3.500 9v6M20.500 9v6"/><rect x="8.500" y="8.500" width="7" height="7" rx="1"/>',
  star: '<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z"/>',
  zone: '<path d="M4.500 6.500h15v11h-15z" stroke-dasharray="3 2.500"/><path d="M9 12.300l2.200 2.200 4-4.500"/>',
  area: '<path d="M4 4h16v16H4z" stroke-dasharray="1.500 3"/><path d="M8.500 15.500l1-3.500 5.500-5.500 2.500 2.500-5.500 5.500z"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};

export type IconName = keyof typeof paths;

export function icon(name: string, size = 24): string {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
}
