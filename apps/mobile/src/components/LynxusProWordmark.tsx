import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function LynxusProWordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 96 / 56;
  return (
    <Svg
      accessibilityLabel="Lynxus Pro"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="0 0 96 56"
    >
      <ThemedPath
        d="M4 4H18V40H41V52H4V4ZM48 4H70C84 4 92 11 92 22C92 33 84 40 70 40H62V52H48V4ZM62 15V29H69C75 29 79 27 79 22C79 17 75 15 69 15H62Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
        fillRule="evenodd"
      />
    </Svg>
  );
}
