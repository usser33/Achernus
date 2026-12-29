# Pomodoro Fullscreen Focus Display

## Entry points
- Start a session normally with **Plant focus tree**.
- Start and open the immersive display immediately with **Start in fullscreen**.
- Open the same display at any time during an active Pomodoro with **Open fullscreen focus**.

## Display
- Viewport-covering focus screen rendered in a React portal above the Obsidian workspace.
- Four-part countdown: days, hours, minutes and seconds.
- Session task, project and focus intention.
- Progress percentage and progress bar, elapsed time and planned duration.
- Live forest scene with the growing tree and previously planted trees.
- Daily focus time, weekly focus time, completed sessions this week and total forest size.
- Responsive layouts for desktop, tablet and narrow screens.

## Behavior
- The Pomodoro remains persisted in the existing `TimeEntry` model; the fullscreen display does not create a separate timer.
- Closing the display or pressing `Esc` returns to Time Tracking without stopping the session.
- The countdown is derived from the persisted start timestamp and planned duration, so it remains correct after reopening Obsidian.
- When the session completes, the display remains open and shows the completed state and planted tree.
- The display does not change Time Tracking or Analytics aggregation and does not duplicate tracked time.
