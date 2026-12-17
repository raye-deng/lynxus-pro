// The POSIX equivalent of resolveDefaultLynxusProHome for remote hosts without Node.
export const defaultLynxusProHomeShell = `LYNXUS_DEFAULT_HOME="$HOME/.lynxus-pro"
if [ ! -d "$LYNXUS_DEFAULT_HOME" ] && [ ! -L "$LYNXUS_DEFAULT_HOME" ] &&
   { [ -d "$HOME/.t3" ] || [ -L "$HOME/.t3" ]; }; then
  LYNXUS_DEFAULT_HOME="$HOME/.t3"
fi`;
