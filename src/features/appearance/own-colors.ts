import { contrast, mix, readableTone } from "@/lib/color/contrast";

import type { Finish } from "./finish";

/** What a room is painted with, for the colours she sets on top of it. */
export type RoomColors = { paper: string; paperRaised: string; ink: string };

const inkOn = (color: string) =>
  contrast("#FFFFFF", color) >= contrast("#000000", color)
    ? "#FFFFFF"
    : "#000000";
/** An icon is read at 3:1 (WCAG 1.4.11); her hue is kept as long as it can. */
const iconOn = (color: string, surfaces: string[], ink: string) =>
  readableTone(color, surfaces, ink, 3);

const BARS =
  ":is(.format-tabs[data-format][data-format],[data-native-navigation][data-native-navigation])";

/**
 * The colours she chose for her icons, her bar and its open tab: the CSS that
 * puts them over her universe's own, in light and in dark. What she left to
 * her universe is not touched.
 */
export function ownColorsCss(
  { iconColor, barColor, tabColor }: Finish,
  rooms: { light: RoomColors; dark: RoomColors },
  glass: boolean,
) {
  const scope = "[data-appearance]";
  const both = (of: (room: RoomColors, dark: boolean) => string) => {
    const [light, dark] = [of(rooms.light, false), of(rooms.dark, true)];
    return light === dark ? light : `light-dark(${light},${dark})`;
  };
  const rules: string[] = [];
  if (barColor) {
    const ink = inkOn(barColor);
    rules.push(
      `${scope} ${BARS}{--paper:${barColor};--paper-raised:${barColor};--sand:${mix(barColor, ink, 0.08)};--line:${mix(barColor, ink, 0.22)};--ink:${ink};--ink-soft:${ink};--accent:${ink};--accent-strong:${ink};--accent-soft:${mix(barColor, ink, 0.16)};--nav-body:${barColor};--glass-rail-base:${barColor};--glass-rail-ink:${ink};--nav-label:${ink};--nav-glow:color-mix(in srgb,var(--signature) 55%,${ink});${glass ? "" : `--nav-base:${barColor};`}}`,
      `${scope} [data-native-navigation][data-native-navigation]{color:${ink};}`,
      // Its dock is drawn in reverse: ink for the bar, paper for the words.
      `${scope} .glass-studio-dock[data-native-navigation][data-native-navigation]{--ink:${barColor};--paper:${ink};}`,
    );
  }
  if (tabColor) {
    rules.push(
      `${scope} .format-tabs[data-format][data-format]{--nav-glow:${tabColor};--rail-color:${tabColor};--signature:${tabColor};--on-signature:${inkOn(tabColor)};}`,
      `${scope} [data-native-navigation] .pro-room-indicator[data-lane]{background:${tabColor};box-shadow:none;}`,
      `${scope} [data-native-navigation][data-native-navigation] [aria-current="page"]{color:${inkOn(tabColor)};}`,
    );
  }
  // The bar is dark on a light room and raised on a dark one; the bars of the
  // universes themselves are raised paper.
  const under = ({ paperRaised, ink }: RoomColors, dark: boolean) =>
    barColor || (dark && glass ? paperRaised : ink);
  if (iconColor) {
    const bar = both((room, dark) =>
      iconOn(iconColor, [under(room, dark)], inkOn(under(room, dark))),
    );
    const native = both(({ paperRaised, ink }) =>
      iconOn(
        iconColor,
        [barColor || paperRaised],
        barColor ? inkOn(barColor) : ink,
      ),
    );
    const menu = both(({ paper, paperRaised, ink }) =>
      iconOn(iconColor, [paper, paperRaised], ink),
    );
    rules.push(
      `${scope} .menu-room > svg{color:${menu};}`,
      `${scope} .format-tabs :is(a,button) > svg{color:${bar};}`,
      `${scope} [data-native-navigation] [data-room-link]:not([aria-current]) svg{color:${native};}`,
    );
  }
  if (iconColor && tabColor) {
    // The open tab's mark is seen through: its icon reads on the bar and on it.
    const open = both((room, dark) => {
      const bar = under(room, dark);
      return iconOn(iconColor, [bar, mix(bar, tabColor, 0.45)], inkOn(bar));
    });
    rules.push(`${scope} .format-tabs [data-selected] > svg{color:${open};}`);
  }
  return rules.join("");
}
