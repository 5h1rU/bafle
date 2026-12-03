// VIEW

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE;
const TEN_MINUTES = 10 * SECONDS_PER_MINUTE;

const twoDigits = (value: number): string => value.toString().padStart(2, "0");

/**
 * A length or a position as a listener reads it: `4:07`, and from an hour on
 * `1:02:05`. A catalog has sets two hours long, and `120:34` is read as a
 * mistake.
 */
export const formatDuration = (durationSeconds: number): string => {
  const whole = Math.max(0, Math.floor(durationSeconds));
  const hours = Math.floor(whole / SECONDS_PER_HOUR);
  const minutes = Math.floor((whole % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = whole % SECONDS_PER_MINUTE;
  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`
    : `${minutes}:${twoDigits(seconds)}`;
};

/**
 * How many figures the longest time of a track takes, which is what a box of
 * a fixed width has to hold: a minute's (`4:07`), ten minutes' (`58:29`) or
 * an hour's (`1:58:29`).
 */
export type TimeSpan = "Minutes" | "TensOfMinutes" | "Hours";

export const timeSpanOf = (durationSeconds: number): TimeSpan =>
  durationSeconds >= SECONDS_PER_HOUR
    ? "Hours"
    : durationSeconds >= TEN_MINUTES
      ? "TensOfMinutes"
      : "Minutes";
