import L from 'leaflet';
import TimelineEntry from './TimelineEntry';
import { Polyline, CircleMarker } from 'leaflet';

// Gradual opacity is drawn in this many steps, one polyline each, so a long
// trail stays a handful of SVG paths instead of one per segment.
const OPACITY_STEPS = 20;
// Dot colours along a gradient are rounded to this many levels, so a live
// trail whose window end moves with the clock restyles dots only now and then.
const DOT_COLOR_LEVELS = 100;

/**
 * @typedef {object} GradientOptions
 * @property {import('../util/ColorGradient').default} gradient colours along the path
 * @property {"time"|"index"} by what places a point along the gradient
 * @property {number} steps polylines the trail is cut into
 * @property {Date|null} [windowStart] start of the history window
 * @property {Date|null} [windowEnd] end of the history window, null for now
 */

export default class EntityHistory {

  /** @type {string} */
  entityId;
  /** @type {string} */
  entityTitle;
  /** @type {[TimelineEntry]} */
  entries = [];
  /** @type {string} */
  color;
  /** @type {number} */
  gradualOpacity;
  /** @type {[Polyline]} */
  lines = [];
  /** @type {[CircleMarker]} */
  dots = [];
  /** @type {WeakMap<TimelineEntry, CircleMarker>} */
  _dotsByEntry = new WeakMap();
  showDots = true;
  showLines = true;
  needRerender = false;
  /** @type {string|undefined} */
  timeZone;
  /** @type {GradientOptions|undefined} */
  gradientOptions;

  constructor(entityId, entityTitle, color, gradualOpacity, showDots, showLines, timeZone = undefined, gradientOptions = undefined) {
    this.entityId = entityId;
    this.entityTitle = entityTitle;
    this.color = color;
    this.gradualOpacity = gradualOpacity;
    this.showDots = showDots;
    this.showLines = showLines;
    this.timeZone = timeZone;
    this.gradientOptions = gradientOptions?.gradient ? gradientOptions : undefined;
  }

  /** @param {TimelineEntry} entry  */
  react(entry) {
    // History arrives grouped per source entity (the person and each of its
    // device_trackers), so arrival order is not chronological. Insert in
    // timestamp order, otherwise a segment joins the end of one source's
    // track to the start of the next (#158).
    let low = 0;
    let high = this.entries.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.entries[mid].timestamp <= entry.timestamp) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    this.entries.splice(low, 0, entry);
    this.needRerender = true;
  };

  /**
   * Updates existing layers in place.
   * @returns {[(Polyline|CircleMarker)]} newly created layers, to be added to the map
   */
  update() {
    if(this.needRerender == false || this.entries.length == 0) {
      return [];
    }

    if (this.gradientOptions) {
      return this._updateGradient();
    }

    const segments = this.entries.length - 1;
    const steps = Math.min(this.gradualOpacity ? OPACITY_STEPS : 1, segments);
    const opacity = (step) => !this.gradualOpacity
      ? undefined
      : steps > 1
        ? 1 - this.gradualOpacity + this.gradualOpacity * step / (steps - 1)
        : 1;
    const latlngs = this.entries.map((entry) => [entry.latitude, entry.longitude]);
    const created = [];

    if (this.showDots) {
      const dateOptions = this.timeZone ? { timeZone: this.timeZone } : undefined;
      for (let i = 0; i < segments; i++) {
        const entry = this.entries[i];
        const o = opacity(Math.floor(i * steps / segments));
        let dot = this._dotsByEntry.get(entry);
        if (!dot) {
          dot = L.circleMarker(latlngs[i],
            {
              radius: 3,
              color: this.color,
              opacity: o,
              fillOpacity: o,
              interactive: true,
            }
          ).bindTooltip(`${this.entityTitle} ${entry.timestamp.toLocaleString(undefined, dateOptions)}`, {direction: 'top'});
          this._dotsByEntry.set(entry, dot);
          created.push(dot);
        } else if (o !== undefined && dot.options.opacity !== o) {
          dot.setStyle({ opacity: o, fillOpacity: o });
        }
        this.dots[i] = dot;
      }
    }

    if (this.showLines) {
      for (let step = 0; step < steps; step++) {
        const points = latlngs.slice(Math.floor(step * segments / steps), Math.floor((step + 1) * segments / steps) + 1);
        const o = opacity(step);
        if (!this.lines[step]) {
          this.lines[step] = L.polyline(points, {
            color: this.color,
            opacity: o,
            interactive: false,
            // Round caps from adjacent segments stack on the shared vertex
            // and make joints darker than the segments (#164).
            lineCap: 'butt',
          });
          created.push(this.lines[step]);
        } else {
          this.lines[step].setLatLngs(points);
          if (o !== undefined && this.lines[step].options.opacity !== o) {
            this.lines[step].setStyle({ opacity: o });
          }
        }
      }
    }

    this.needRerender = false;
    return created;
  }

  /**
   * Where each entry sits along the gradient, 0 (oldest end) to 1 (newest).
   * @returns {number[]}
   */
  _gradientPositions() {
    const count = this.entries.length;
    if (this.gradientOptions.by === "index") {
      return this.entries.map((_entry, index) => count > 1 ? index / (count - 1) : 1);
    }
    const first = this.entries[0].timestamp.getTime();
    const last = this.entries[count - 1].timestamp.getTime();
    const start = this.gradientOptions.windowStart?.getTime?.() ?? first;
    const end = this.gradientOptions.windowEnd?.getTime?.() ?? Math.max(Date.now(), last);
    const span = end - start;
    return this.entries.map((entry) => span > 0
      ? Math.min(1, Math.max(0, (entry.timestamp.getTime() - start) / span))
      : 1);
  }

  /**
   * Draws the trail in colour steps along the gradient. A segment belongs to
   * the step its starting point falls in; neighbouring steps share a vertex.
   * @returns {[(Polyline|CircleMarker)]} newly created layers
   */
  _updateGradient() {
    const { gradient, steps } = this.gradientOptions;
    const segments = this.entries.length - 1;
    const positions = this._gradientPositions();
    const stepOf = (position) => Math.min(steps - 1, Math.floor(position * steps));
    const opacityAt = (position) => this.gradualOpacity
      ? 1 - this.gradualOpacity + this.gradualOpacity * position
      : undefined;
    const latlngs = this.entries.map((entry) => [entry.latitude, entry.longitude]);
    const created = [];

    if (this.showDots) {
      const dateOptions = this.timeZone ? { timeZone: this.timeZone } : undefined;
      for (let i = 0; i < segments; i++) {
        const entry = this.entries[i];
        const level = Math.round(positions[i] * DOT_COLOR_LEVELS) / DOT_COLOR_LEVELS;
        const color = gradient.colorAt(level);
        const opacity = opacityAt(level);
        let dot = this._dotsByEntry.get(entry);
        if (!dot) {
          dot = L.circleMarker(latlngs[i],
            {
              radius: 3,
              color,
              opacity,
              fillOpacity: opacity,
              interactive: true,
            }
          ).bindTooltip(`${this.entityTitle} ${entry.timestamp.toLocaleString(undefined, dateOptions)}`, {direction: 'top'});
          this._dotsByEntry.set(entry, dot);
          created.push(dot);
        } else if (dot.options.color !== color || dot.options.opacity !== opacity) {
          dot.setStyle({ color, opacity, fillOpacity: opacity });
        }
        this.dots[i] = dot;
      }
    }

    if (this.showLines) {
      // First and last segment index per step; steps without points stay empty.
      const ranges = Array.from({ length: steps }, () => null);
      for (let i = 0; i < segments; i++) {
        const step = stepOf(positions[i]);
        if (ranges[step]) {
          ranges[step].last = i;
        } else {
          ranges[step] = { first: i, last: i };
        }
      }

      for (let step = 0; step < steps; step++) {
        const range = ranges[step];
        const points = range ? latlngs.slice(range.first, range.last + 2) : [];
        const middle = (step + 0.5) / steps;
        const color = gradient.colorAt(middle);
        const opacity = opacityAt(steps > 1 ? step / (steps - 1) : 1);
        if (!this.lines[step]) {
          if (points.length === 0) continue;
          this.lines[step] = L.polyline(points, {
            color,
            opacity,
            interactive: false,
            // Round caps from adjacent segments stack on the shared vertex
            // and make joints darker than the segments (#164).
            lineCap: 'butt',
          });
          created.push(this.lines[step]);
        } else {
          this.lines[step].setLatLngs(points);
          if (this.lines[step].options.color !== color || this.lines[step].options.opacity !== opacity) {
            this.lines[step].setStyle({ color, opacity });
          }
        }
      }
    }

    this.needRerender = false;
    return created;
  }

}