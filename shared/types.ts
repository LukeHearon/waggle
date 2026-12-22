/** A click on the video: position in video pixels, time in seconds of the frame that was on screen. */
export interface Mark { x: number; y: number; t: number }
export interface Run { id: string; start: Mark; end: Mark }
export interface Dance { id: string; runs: Run[] }
export interface Site { name: string; lat: number; lon: number }
/** Distance (km) = (duration - interceptSec) / slopeSecPerKm. The other two set the spread of the cloud. */
export interface Calibration { interceptSec: number; slopeSecPerKm: number; durationSdSec: number; kappa: number }
