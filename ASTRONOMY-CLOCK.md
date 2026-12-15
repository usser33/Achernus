# Astronomy Clock

The Overview module includes an offline astronomy instrument with a live local clock, calculated solar altitude, sunrise, solar noon, sunset, daylight duration, and approximate lunar phase/illumination.

## Location

Solar calculations require latitude and longitude. Users can either select **Detect device location** (which requests the operating system/browser location permission only after the user clicks it) or enter coordinates manually. The selected name and coordinates are saved in Achernus plugin settings. The plugin does not send the coordinates to a remote service.

## Calculations

Solar values use a compact NOAA-style solar-position approximation, including the equation of time, solar declination, observer latitude/longitude, and the local UTC offset. Lunar phase uses a synodic-month approximation referenced to a known new-moon epoch. Values are intended for dashboard context, not navigation or scientific instrumentation.
