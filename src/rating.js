const validDuration = duration => Number.isFinite(duration) && duration > 0;
const validValue = value => Number.isSafeInteger(value) && value >= 0 && value <= 10;

export function validate(duration, segments) {
  if (!validDuration(duration) || !Array.isArray(segments)) return false;
  let previousEnd = 0;
  for (const segment of segments) {
    if (!Array.isArray(segment) || segment.length !== 3) return false;
    const [start, end, value] = segment;
    if (!Number.isFinite(start) || !Number.isFinite(end) ||
        start < previousEnd || end <= start || end > duration ||
        !validValue(value)) return false;
    previousEnd = end;
  }
  return true;
}

export class Rating {
  constructor(duration, segments = []) {
    if (!validate(duration, segments)) throw new TypeError('Invalid duration or segments');
    this.duration = duration;
    this.segments = segments.map(segment => [...segment]);
    this.value = null;
    this.cursor = 0;
  }

  #time(time) {
    if (!Number.isFinite(time) || time < 0 || time > this.duration)
      throw new RangeError('Time must be within the duration');
  }

  rate(time, value) {
    this.#time(time);
    if (!validValue(value)) throw new TypeError('Value must be a safe integer');
    this.tick(time);
    this.value = value;
  }

  tick(time) {
    this.#time(time);
    const start = this.cursor;
    if (time > start && this.value !== null) {
      const pieces = [];
      for (const [a, b, v] of this.segments) {
        if (b <= start || a >= time) pieces.push([a, b, v]);
        else {
          if (a < start) pieces.push([a, start, v]);
          if (b > time) pieces.push([time, b, v]);
        }
      }
      pieces.push([start, time, this.value]);
      pieces.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const piece of pieces) {
        const last = merged.at(-1);
        if (last && last[1] === piece[0] && last[2] === piece[2]) last[1] = piece[1];
        else merged.push(piece);
      }
      this.segments = merged;
    }
    this.cursor = time;
  }

  seek(time) {
    this.#time(time);
    this.cursor = time;
  }

  stats() {
    let seconds = 0;
    let average = 0;
    for (const [start, end, value] of this.segments) {
      const length = end - start;
      const next = seconds + length;
      average = average * (seconds / next) + value * (length / next);
      seconds = next;
    }
    return {
      average: seconds ? average : null,
      coverage: Math.min(1, seconds / this.duration),
      seconds
    };
  }
}

export function curve(duration, segments, count = 80) {
  if (!validate(duration, segments)) throw new TypeError('Invalid duration or segments');
  if (!Number.isSafeInteger(count) || count <= 0) throw new RangeError('Invalid bin count');
  const bins = [];
  let index = 0;
  for (let i = 0; i < count; i++) {
    const start = duration * (i / count);
    const end = duration * ((i + 1) / count);
    let seconds = 0;
    let average = 0;
    while (index < segments.length && segments[index][1] <= start) index++;
    for (let j = index; j < segments.length && segments[j][0] < end; j++) {
      const [a, b, value] = segments[j];
      const length = Math.min(end, b) - Math.max(start, a);
      if (length <= 0) continue;
      const next = seconds + length;
      average = average * (seconds / next) + value * (length / next);
      seconds = next;
    }
    bins.push(seconds ? average : null);
  }
  return bins;
}
