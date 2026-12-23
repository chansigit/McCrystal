// The panels are laid out in the pixels of a 1024x768 client. On a 2560-point monitor that
// leaves 12px text beside sprites drawn at twice their size, so everything outside the world
// canvas is zoomed with the window, or by what the player picked.
export const UI_SIZES = [0, 1, 1.25, 1.5, 1.75]; // 0 is automatic
export function uiScale(width, height, choice = 0) {
  // Under 1101px the stylesheet switches to the narrow layout, which is already sized for touch.
  if (width < 1101) return 1;
  const wanted = choice > 0 ? choice : Math.min(width / 1500, height / 840, 1.6);
  // Zooming must not leave the desktop layout less room than it is drawn for.
  return Math.round(Math.max(1, Math.min(wanted, width / 1024, height / 560)) * 100) / 100;
}
// Names over heads stay a little larger than the panels' smallest text at every size.
export const worldTextScale = (ui) => Math.max(1.25, ui * 1.1);
