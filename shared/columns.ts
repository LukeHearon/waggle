/** The columns that students paste into the Marks tab, in sheet order (A to G). One row is one click: a run has two, its start and its end.
 * The student app writes them, the teacher app reads them. x and y are video pixels (y points down), time is in seconds, tilt is of the camera in degrees. */
export const MARK_COLUMNS = ['file', 'dancer', 'run', 'x', 'y', 'time', 'tilt'] as const;
/** The columns of the Videos tab, filled in by hand. The file links a video to its marks. */
export const VIDEO_COLUMNS = ['file', 'student name', 'section', 'hive', 'year', 'azimuth'] as const;
