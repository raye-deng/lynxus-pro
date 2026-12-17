// The production icon, as GitHub shows the Lynxus Pro app, whatever this build's channel.
import appIconUrl from "../../../../assets/prod/lynxus-pro-web-apple-touch-180.png";

export function LynxusAppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
