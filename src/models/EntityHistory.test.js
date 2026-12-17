import EntityHistory from './EntityHistory';
import L from 'leaflet';
import TimelineEntry from './TimelineEntry';
import ColorGradient from '../util/ColorGradient';
import { describe, expect, it, jest, beforeEach } from '@jest/globals';

describe('EntityHistory', () => {
  let entityHistory;

  beforeEach(() => {
    entityHistory = new EntityHistory(
      'entity-1',
      'Test Entity',
      'red',
      0.5,
      true,  // showDots
      true   // showLines
    );
  });

  describe('constructor', () => {
    it('should initialize with provided parameters', () => {
      expect(entityHistory.entityId).toBe('entity-1');
      expect(entityHistory.entityTitle).toBe('Test Entity');
      expect(entityHistory.color).toBe('red');
      expect(entityHistory.gradualOpacity).toBe(0.5);
      expect(entityHistory.showDots).toBe(true);
      expect(entityHistory.showLines).toBe(true);
    });
  });

  describe('react', () => {
    it('should add new TimelineEntry to entries array and set needRerender to true', () => {
      const mockEntry = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      entityHistory.react(mockEntry);
      expect(entityHistory.entries).toHaveLength(1);
      expect(entityHistory.entries[0]).toBe(mockEntry);
      expect(entityHistory.needRerender).toBe(true);
    });

    it('should keep entries in timestamp order when sources arrive one after another', () => {
      // history/stream returns each source as its own block: the device_tracker's
      // whole day, then the person's whole day (#158).
      const at = (h) => new Date(2026, 9, 30, h);
      const tracker = [at(0), at(12), at(23)].map((t) => new TimelineEntry(t, "person.a", "device_tracker.a", { a: {latitude: 1, longitude: 1} }));
      const person = [at(1), at(13), at(22)].map((t) => new TimelineEntry(t, "person.a", "person.a", { a: {latitude: 1, longitude: 1} }));

      [...tracker, ...person].forEach((e) => entityHistory.react(e));

      expect(entityHistory.entries.map((e) => e.timestamp.getHours())).toEqual([0, 1, 12, 13, 22, 23]);
    });

    it('should keep arrival order for entries with the same timestamp', () => {
      const t = new Date(2026, 9, 30, 12);
      const first = new TimelineEntry(t, "person.a", "device_tracker.a", { a: {latitude: 1, longitude: 1} });
      const second = new TimelineEntry(t, "person.a", "person.a", { a: {latitude: 1, longitude: 1} });

      entityHistory.react(first);
      entityHistory.react(second);

      expect(entityHistory.entries).toEqual([first, second]);
    });
  });

  describe('update', () => {
    it('should return an empty array if no entries or no rerender needed', () => {
      expect(entityHistory.update()).toEqual([]);
    });

    it('should create CircleMarkers for each entry when showDots is true', () => {
      const mockEntry1 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      const mockEntry2 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.6, longitude: -0.2} });
      const mockEntry3 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.7, longitude: -0.3} });
      
      entityHistory.react(mockEntry1);
      entityHistory.react(mockEntry2);
      entityHistory.react(mockEntry3);

      const spyCircleMarker = jest.spyOn(L, 'circleMarker').mockImplementation(() => ({
        bindTooltip: jest.fn(),
        remove: jest.fn()
      }));

      const result = entityHistory.update();

      expect(result).toHaveLength(4);
      expect(spyCircleMarker).toHaveBeenCalledTimes(2);
      expect(spyCircleMarker).toHaveBeenCalledWith([51.5, -0.1], expect.objectContaining({
        radius: 3,
        color: 'red',
        opacity: 0.5,
        fillOpacity: 0.5,
        interactive: true
      }));

      spyCircleMarker.mockRestore();
    });

    it('should create CircleMarkers for each entry when showDots is true, if only 2 entries, show no gradual opacity', () => {
      const mockEntry1 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      const mockEntry2 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.6, longitude: -0.2} });
      
      entityHistory.react(mockEntry1);
      entityHistory.react(mockEntry2);

      const spyCircleMarker = jest.spyOn(L, 'circleMarker').mockImplementation(() => ({
        bindTooltip: jest.fn(),
        remove: jest.fn()
      }));

      const result = entityHistory.update();

      expect(result).toHaveLength(2);
      expect(spyCircleMarker).toHaveBeenCalledTimes(1);
      expect(spyCircleMarker).toHaveBeenCalledWith([51.5, -0.1], expect.objectContaining({
        radius: 3,
        color: 'red',
        opacity: 1,
        fillOpacity: 1,
        interactive: true
      }));

      spyCircleMarker.mockRestore();
    });

    it('should create Polylines between entries when showLines is true', () => {
      const mockEntry1 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      const mockEntry2 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.6, longitude: -0.2} });
      const mockEntry3 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.6, longitude: -0.2} });
      
      entityHistory.react(mockEntry1);
      entityHistory.react(mockEntry2);
      entityHistory.react(mockEntry3);

      const spyPolyline = jest.spyOn(L, 'polyline').mockImplementation(() => ({
        remove: jest.fn()
      }));

      const result = entityHistory.update();

      expect(result).toHaveLength(4); // Assuming both dots and lines are shown
      expect(spyPolyline).toHaveBeenCalledTimes(2);
      expect(spyPolyline).toHaveBeenCalledWith([ [51.5, -0.1], [51.6, -0.2] ], expect.objectContaining({
        color: 'red',
        opacity: 0.5,
        interactive: false,
        lineCap: 'butt',
      }));

      spyPolyline.mockRestore();
    });

    it('should create Polylines between entries when showLines is true, if only 2 entries, show no gradual opacity', () => {
      const mockEntry1 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      const mockEntry2 = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.6, longitude: -0.2} });

      entityHistory.react(mockEntry1);
      entityHistory.react(mockEntry2);

      const spyPolyline = jest.spyOn(L, 'polyline').mockImplementation(() => ({
        remove: jest.fn()
      }));

      const result = entityHistory.update();

      expect(result).toHaveLength(2); // Assuming both dots and lines are shown
      expect(spyPolyline).toHaveBeenCalledTimes(1);
      expect(spyPolyline).toHaveBeenCalledWith([ [51.5, -0.1], [51.6, -0.2] ], expect.objectContaining({
        color: 'red',
        opacity: 1,
        interactive: false,
        lineCap: 'butt',
      }));

      spyPolyline.mockRestore();
    });

    it('should set needRerender to false after update', () => {
      const mockEntry = new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51.5, longitude: -0.1} });
      entityHistory.react(mockEntry);
      entityHistory.update();
      expect(entityHistory.needRerender).toBe(false);
    });

    const entryAt = (i) => new TimelineEntry(new Date(), "original-entity", "entity", { a: {latitude: 51 + i / 1000, longitude: i / 1000} });

    it('should update existing layers in place on new entries', () => {
      const history = new EntityHistory('entity-1', 'Test Entity', 'red', 0, true, true);
      history.react(entryAt(0));
      history.react(entryAt(1));
      expect(history.update()).toHaveLength(2);

      history.react(entryAt(2));
      const created = history.update();

      expect(created).toHaveLength(1);
      expect(created[0]).toBe(history.dots[1]);
      expect(history.lines).toHaveLength(1);
      expect(history.lines[0].getLatLngs()).toHaveLength(3);
    });

    it('should draw a long trail as a bounded number of lines with gradual opacity', () => {
      const history = new EntityHistory('entity-1', 'Test Entity', 'red', 0.5, false, true);
      for (let i = 0; i < 1000; i++) {
        history.react(entryAt(i));
      }

      const lines = history.update();

      expect(lines).toHaveLength(20);
      expect(lines[0].options.opacity).toBe(0.5);
      expect(lines[19].options.opacity).toBe(1);
      expect(lines.reduce((n, line) => n + line.getLatLngs().length - 1, 0)).toBe(999);
      lines.slice(1).forEach((line, i) => {
        expect(line.getLatLngs()[0]).toEqual(lines[i].getLatLngs().at(-1));
      });
    });

    it('should keep dots at their own coordinates when out-of-order entries are inserted', () => {
      const history = new EntityHistory('entity-1', 'Test Entity', 'red', 0.5, true, true);
      const t1 = new TimelineEntry(new Date(2026, 9, 30, 10), 'person.a', 'device_tracker.a', { a: { latitude: 10, longitude: 20 } });
      const t3 = new TimelineEntry(new Date(2026, 9, 30, 12), 'person.a', 'device_tracker.a', { a: { latitude: 30, longitude: 40 } });
      const t2 = new TimelineEntry(new Date(2026, 9, 30, 11), 'person.a', 'person.a', { a: { latitude: 20, longitude: 30 } });

      history.react(t1);
      history.react(t3);
      history.update();

      history.react(t2);
      const created = history.update();

      expect(created).toHaveLength(2); // new dot for t2 + second opacity step polyline
      expect(history.dots[0].getLatLng()).toEqual(L.latLng(10, 20));
      expect(history.dots[1].getLatLng()).toEqual(L.latLng(20, 30));
    });

    it('formats dot tooltips using the provided Home Assistant timeZone (#138)', () => {
      const ts = new Date('2026-06-15T12:00:00Z');
      const history = new EntityHistory('entity-1', 'Test Entity', 'red', 0, true, false, 'America/New_York');
      history.react(new TimelineEntry(ts, 'entity-1', 'entity-1', { a: { latitude: 10, longitude: 20 } }));
      history.react(new TimelineEntry(new Date('2026-06-15T13:00:00Z'), 'entity-1', 'entity-1', { a: { latitude: 11, longitude: 21 } }));

      history.update();

      const expected = `Test Entity ${ts.toLocaleString(undefined, { timeZone: 'America/New_York' })}`;
      expect(history.dots[0].getTooltip().getContent()).toBe(expected);
    });
  });

  describe('update with a colour gradient', () => {
    const gradient = ColorGradient.fromConfig(['#000000', '#ffffff']);
    const windowStart = new Date('2026-12-14T00:00:00Z');
    const windowEnd = new Date('2026-12-14T10:00:00Z');
    const hoursAfterStart = (hours) => new Date(windowStart.getTime() + hours * 3600 * 1000);
    const entryAtHour = (hours, index = hours) => new TimelineEntry(hoursAfterStart(hours), 'entity-1', 'entity-1', { a: { latitude: 50 + index / 100, longitude: index / 100 } });
    const makeHistory = (options = {}, gradualOpacity = 0, showDots = true, showLines = true) => new EntityHistory(
      'entity-1', 'Test Entity', 'red', gradualOpacity, showDots, showLines, undefined,
      { gradient, by: 'time', steps: 10, windowStart, windowEnd, ...options },
    );

    it('ignores gradient options without a gradient', () => {
      const history = new EntityHistory('entity-1', 'Test Entity', 'red', 0, true, true, undefined, { gradient: null, by: 'time', steps: 10 });
      expect(history.gradientOptions).toBeUndefined();
    });

    it('colours dots by their time within the window', () => {
      const history = makeHistory();
      [0, 5, 10].forEach((hours) => history.react(entryAtHour(hours)));

      history.update();

      expect(history.dots).toHaveLength(2);
      expect(history.dots[0].options.color).toBe(gradient.colorAt(0));
      expect(history.dots[1].options.color).toBe(gradient.colorAt(0.5));
      expect(history.dots[0].options.color).not.toBe('red');
    });

    it('cuts lines by time, one polyline per step that has points, sharing vertices', () => {
      const history = makeHistory({}, 0, false, true);
      // Steps of one hour: points in hours 0, 1, 2 and 8, 9; hours 3–7 are empty.
      [0, 0.5, 1.5, 2.5, 8.5, 9.5].forEach((hours, index) => history.react(entryAtHour(hours, index)));

      const created = history.update();

      expect(created).toHaveLength(4);
      expect(history.lines.filter(Boolean)).toHaveLength(4);
      expect(history.lines[3]).toBeUndefined();
      // The segment from hour 2.5 to hour 8.5 starts in step 2 and belongs to it.
      expect(history.lines[2].getLatLngs()).toHaveLength(2);
      expect(history.lines[2].getLatLngs()[1]).toEqual(L.latLng(history.entries[4].latitude, history.entries[4].longitude));
      // The last point starts no segment, so step 9 stays empty.
      expect(history.lines[9]).toBeUndefined();
      expect(history.lines[0].options.color).toBe(gradient.colorAt(0.05));
      expect(history.lines[8].options.color).toBe(gradient.colorAt(0.85));
      const drawn = history.lines.filter(Boolean);
      drawn.slice(1).forEach((line, index) => {
        expect(line.getLatLngs()[0]).toEqual(drawn[index].getLatLngs().at(-1));
      });
      expect(drawn.reduce((total, line) => total + line.getLatLngs().length - 1, 0)).toBe(5);
    });

    it('treats a missing window end as now', () => {
      jest.useFakeTimers().setSystemTime(hoursAfterStart(20));
      try {
        const history = makeHistory({ windowEnd: null });
        [0, 10, 11].forEach((hours) => history.react(entryAtHour(hours)));
        history.update();
        expect(history.dots[1].options.color).toBe(gradient.colorAt(0.5));
      } finally {
        jest.useRealTimers();
      }
    });

    it('uses the entry order when by is index', () => {
      const history = makeHistory({ by: 'index' });
      [0, 0.1, 0.2, 9].forEach((hours) => history.react(entryAtHour(hours)));
      history.update();
      expect(history.dots[1].options.color).toBe(gradient.colorAt(0.33));
      expect(history.dots[2].options.color).toBe(gradient.colorAt(0.67));
    });

    it('applies gradual opacity along the same positions', () => {
      const history = makeHistory({}, 0.6);
      [0, 5, 10].forEach((hours) => history.react(entryAtHour(hours)));
      history.update();
      expect(history.dots[0].options.opacity).toBeCloseTo(0.4);
      expect(history.dots[1].options.opacity).toBeCloseTo(0.7);
      expect(history.lines[0].options.opacity).toBeCloseTo(0.4);
      expect(history.lines[5].options.opacity).toBeCloseTo(0.4 + 0.6 * 5 / 9);
    });

    it('updates layers in place and moves points between steps', () => {
      const history = makeHistory({}, 0, false, true);
      [0.5, 1.5].forEach((hours, index) => history.react(entryAtHour(hours, index)));
      expect(history.update()).toHaveLength(1);
      const firstLine = history.lines[0];

      history.react(entryAtHour(2.5, 2));
      const created = history.update();

      expect(created).toHaveLength(1);
      expect(history.lines[0]).toBe(firstLine);
      expect(history.lines[1].getLatLngs()).toHaveLength(2);
    });
  });
});