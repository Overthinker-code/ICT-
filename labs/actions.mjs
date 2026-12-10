// Adapted from OpenMAIC v1.6.1 lib/standalone-player/playback/sequencer.ts.
// Copyright (c) 2026 THU-MAIC. See public/licenses/OpenMAIC-LICENSE.txt.
export function sendWidgetAction(action, sendWidgetMessage) {
  switch (action.type) {
    case "widget_highlight":
    case "widget_setState":
    case "widget_annotation":
    case "widget_reveal": {
      const { id: _id, type, ...payload } = action;
      return sendWidgetMessage(type, payload);
    }
    default:
      return false;
  }
}
