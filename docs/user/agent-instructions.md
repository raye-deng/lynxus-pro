# Instructions for every agent

To give every provider on one machine the same standing instructions, create
`agent-instructions.md` in the Lynxus Pro data folder on the machine that runs
the server. The folder is `~/.lynxus-pro`, or `~/.t3` on an installation that
already uses it. Restart Lynxus Pro to apply changes.

The file is added to each agent session on that server, including sessions you
control from another device. Keep it short: about 14 KB is used and the rest is
dropped. Do not put passwords or tokens in it.

Delete the file and restart to remove the instructions.
