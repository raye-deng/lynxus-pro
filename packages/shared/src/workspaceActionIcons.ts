const panelOutline =
  "M6 5h12a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 6 5Z";

export const WORKSPACE_ACTION_PATHS = {
  newThread: [
    "M14 4H6a2 2 0 0 0-2 2v10",
    "M10.5 8h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 8 17.5v-7A2.5 2.5 0 0 1 10.5 8Z",
    "M14 11.5v5m-2.5-2.5h5",
  ],
  search: ["M16 10.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z", "m14.5 14.5 4 4"],
  sidebar: [panelOutline, "M9 5.5v13M6 9h.5m-.5 3h.5"],
  sidebarClose: [panelOutline, "M9 5.5v13m6-9.5-3 3 3 3"],
  review: [panelOutline, "M14.5 5.5v13m-8-7 2 2.2 3.5-4"],
  terminal: [panelOutline, "m7 9 3 3-3 3m5.5 0h4"],
  attach: ["m8 13 5.5-5.5a2.5 2.5 0 0 1 3.5 3.5l-7 7a4 4 0 0 1-5.6-5.6l7-7"],
  send: ["M12 19V5m-5.5 5.5L12 5l5.5 5.5"],
} as const;

export const WORKSPACE_ACTION_STROKE_WIDTH = 1.7;
