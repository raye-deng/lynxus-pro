import type { ProjectIconColor } from "@lynxus-pro/contracts";

// Fixed combinations keep compact and expanded badges identical on any theme;
// selection is expressed by the row outline, not by replacing the glyph color.
const LIGHT: Record<ProjectIconColor, readonly [string, string]> = {
  gray: ["#475569", "#E6EAF4"], red: ["#9F283C", "#FBE6EA"],
  orange: ["#963D15", "#FAE9DD"], amber: ["#824A12", "#FAF0DF"],
  yellow: ["#745814", "#F9F1D8"], lime: ["#45651A", "#EDF3DD"],
  green: ["#25603D", "#E7F3E9"], emerald: ["#17654D", "#E9F5EF"],
  teal: ["#19655F", "#E3F3EF"], cyan: ["#17616E", "#E1F3F5"],
  sky: ["#205E85", "#E5F2FF"], blue: ["#205E9F", "#E7F1FF"],
  indigo: ["#3F46AC", "#EAEAFF"], violet: ["#4D36B0", "#EEEBFF"],
  purple: ["#63359B", "#F2EAFB"], fuchsia: ["#853581", "#F7E8F4"],
  pink: ["#8B3E68", "#F6E7F0"], rose: ["#913C57", "#FBE9EE"],
};
const DARK: Record<ProjectIconColor, readonly [string, string]> = {
  gray: ["#CDD5E6", "#292F40"], red: ["#FFB6C3", "#421E2B"],
  orange: ["#FFC39C", "#462B24"], amber: ["#FFD39B", "#423121"],
  yellow: ["#FFE3A0", "#3F3423"], lime: ["#CCE89E", "#313A24"],
  green: ["#AFF3C6", "#253B30"], emerald: ["#9EE9CF", "#233B34"],
  teal: ["#98E6DA", "#233A39"], cyan: ["#A2E7F2", "#20393F"],
  sky: ["#ACDCFF", "#26364B"], blue: ["#ADD1FF", "#25334B"],
  indigo: ["#BDC8FF", "#2A3153"], violet: ["#CDC0FF", "#332C54"],
  purple: ["#E1BDFF", "#392C4D"], fuchsia: ["#F3BAED", "#3E2A47"],
  pink: ["#F5BEDB", "#40293B"], rose: ["#FFC0D0", "#432837"],
};
export function androidSessionBadgeColors(tone: ProjectIconColor, dark: boolean) {
  const palette = dark ? DARK : LIGHT;
  const [color, backgroundColor] = palette[tone] ?? palette.gray;
  return { color, backgroundColor };
}
