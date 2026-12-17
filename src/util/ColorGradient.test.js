import ColorGradient from './ColorGradient';
import Logger from './Logger';
import { describe, expect, it, jest, afterEach } from '@jest/globals';

describe('ColorGradient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('parseColor', () => {
    it('parses short and long hex', () => {
      expect(ColorGradient.parseColor('#f00')).toEqual([255, 0, 0, 1]);
      expect(ColorGradient.parseColor('#1BBB20')).toEqual([27, 187, 32, 1]);
    });

    it('parses rgb() and rgba()', () => {
      expect(ColorGradient.parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30, 1]);
      expect(ColorGradient.parseColor('rgba(10,20,30,0.5)')).toEqual([10, 20, 30, 0.5]);
    });

    it('rejects names, CSS variables and out-of-range values', () => {
      expect(ColorGradient.parseColor('red')).toBeNull();
      expect(ColorGradient.parseColor('var(--red-color)')).toBeNull();
      expect(ColorGradient.parseColor('rgb(300, 0, 0)')).toBeNull();
      expect(ColorGradient.parseColor('#12345')).toBeNull();
      expect(ColorGradient.parseColor(42)).toBeNull();
    });
  });

  describe('fromConfig', () => {
    it('spreads a plain colour list evenly', () => {
      const gradient = ColorGradient.fromConfig(['#000000', '#808080', '#ffffff']);
      expect(gradient.stops.map((stop) => stop.position)).toEqual([0, 0.5, 1]);
    });

    it('takes positions from {color, at} stops', () => {
      const gradient = ColorGradient.fromConfig([
        { color: '#a083af', at: 0 },
        { color: '#1fa8d6', at: 0.8 },
        { color: '#1bbb20', at: 1 },
      ]);
      expect(gradient.stops.map((stop) => stop.position)).toEqual([0, 0.8, 1]);
    });

    it('returns null without config', () => {
      expect(ColorGradient.fromConfig(undefined)).toBeNull();
    });

    it.each([
      ['a single colour', ['#ff0000']],
      ['not a list', '#ff0000'],
      ['an unsupported colour', ['#ff0000', 'var(--green-color)']],
      ['mixed forms', ['#ff0000', { color: '#00ff00', at: 1 }]],
      ['a missing position', [{ color: '#ff0000', at: 0 }, { color: '#00ff00' }]],
      ['a position above 1', [{ color: '#ff0000', at: 0 }, { color: '#00ff00', at: 1.5 }]],
      ['decreasing positions', [{ color: '#ff0000', at: 0.6 }, { color: '#00ff00', at: 0.2 }]],
    ])('warns and returns null for %s', (_name, config) => {
      const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => {});
      expect(ColorGradient.fromConfig(config)).toBeNull();
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('colorAt', () => {
    const gradient = ColorGradient.fromConfig([
      { color: '#a083af', at: 0.2 },
      { color: '#1fa8d6', at: 0.8 },
      { color: '#1bbb20', at: 1 },
    ]);

    it('returns stop colours exactly at the stops', () => {
      expect(gradient.colorAt(0.2)).toBe('#a083af');
      expect(gradient.colorAt(0.8)).toBe('#1fa8d6');
      expect(gradient.colorAt(1)).toBe('#1bbb20');
    });

    it('holds the first and last colour outside the stops and clamps the position', () => {
      expect(gradient.colorAt(0)).toBe('#a083af');
      expect(gradient.colorAt(-3)).toBe('#a083af');
      expect(gradient.colorAt(7)).toBe('#1bbb20');
    });

    it('treats a non-finite position as the newest end', () => {
      expect(gradient.colorAt(NaN)).toBe('#1bbb20');
    });

    it('interpolates in OKLab, keeping black to white mid-grey perceptual', () => {
      const greys = ColorGradient.fromConfig(['#000000', '#ffffff']);
      // OKLab lightness 0.5 is sRGB #636363, not the RGB midpoint #808080.
      expect(greys.colorAt(0.5)).toBe('#636363');
    });

    it('round-trips colours through OKLab', () => {
      ['#a083af', '#4b5ac5', '#1fa8d6', '#1bbb20', '#000000', '#ffffff'].forEach((color) => {
        const rgba = ColorGradient.parseColor(color);
        expect(ColorGradient.oklabToRgb(ColorGradient.rgbToOklab(rgba))).toEqual(rgba.slice(0, 3));
      });
    });

    it('interpolates alpha and formats translucent colours as rgba()', () => {
      const fading = ColorGradient.fromConfig(['rgba(255, 0, 0, 0)', 'rgba(255, 0, 0, 1)']);
      expect(fading.colorAt(0.5)).toBe('rgba(255, 0, 0, 0.5)');
      expect(fading.colorAt(1)).toBe('#ff0000');
    });
  });
});
