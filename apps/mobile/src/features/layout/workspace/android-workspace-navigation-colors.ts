import {
  flattenThemeColor,
  isDarkThemeColor,
  themeColorWithAlpha,
  themeColorWithContrast,
  type MobileThemeVariables,
} from "../../../lib/mobileTheme";
export function workspaceRailColors(colors: MobileThemeVariables) {
  const containerColor = flattenThemeColor(colors["--color-drawer"], colors["--color-screen"]);
  const indicatorColor = themeColorWithContrast(
    flattenThemeColor(colors["--color-thread-selected"], containerColor),
    containerColor,
    1.5,
  );
  const foreground = flattenThemeColor(colors["--color-drawer-foreground"], containerColor);
  const tileColor = flattenThemeColor(themeColorWithAlpha(foreground, 0.06), containerColor);
  const createColor = flattenThemeColor(colors["--color-primary"], containerColor);
  const createForeground = themeColorWithContrast(
    flattenThemeColor(colors["--color-primary-foreground"], createColor),
    createColor,
  );
  return {
    containerColor,
    indicatorColor,
    selectedColor: themeColorWithContrast(foreground, [indicatorColor, containerColor]),
    unselectedColor: themeColorWithContrast(foreground, containerColor),
    tileColor,
    tileForeground: themeColorWithContrast(foreground, tileColor),
    selectionAccent: themeColorWithContrast(createColor, [tileColor, indicatorColor], 3),
    createColor,
    createForeground,
  };
}

// A dark page swallows the native shadow, so the fill alone has to lift the pill off the page
// and off the cards it floats over.
function floatingContainerColor(colors: MobileThemeVariables) {
  const screen = colors["--color-screen"];
  const fill = flattenThemeColor(colors["--color-secondary"], screen);
  if (!isDarkThemeColor(screen)) return fill;
  return themeColorWithContrast(
    fill,
    [screen, flattenThemeColor(colors["--color-grouped-card"], screen)],
    1.25,
  );
}

export function androidWorkspaceNavigationColors(
  colors: MobileThemeVariables,
  rail: boolean,
  floating = false,
) {
  if (rail) return workspaceRailColors(colors);
  const screen = colors["--color-screen"];
  const header = flattenThemeColor(colors["--color-header"], screen);
  const containerColor = floating
    ? floatingContainerColor(colors)
    : flattenThemeColor(themeColorWithAlpha(colors["--color-header-foreground"], 0.05), header);
  // The lifted dark pill already took the secondary fill's place, so its indicator lifts further.
  const indicatorColor = themeColorWithContrast(
    floating && isDarkThemeColor(screen)
      ? containerColor
      : flattenThemeColor(colors["--color-secondary"], containerColor),
    containerColor,
    1.5,
  );
  return {
    containerColor,
    indicatorColor,
    selectedColor: themeColorWithContrast(
      flattenThemeColor(colors["--color-secondary-foreground"], indicatorColor),
      [indicatorColor, containerColor],
    ),
    unselectedColor: floating
      ? themeColorWithContrast(
          flattenThemeColor(colors["--color-secondary-foreground"], containerColor),
          containerColor,
        )
      : flattenThemeColor(colors["--color-header-foreground"], containerColor),
  };
}
