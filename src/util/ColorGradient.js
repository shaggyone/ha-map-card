import Logger from "./Logger.js";

/**
 * A colour gradient for history paths, interpolated in OKLab so a blend of
 * distant colours (purple to green, say) stays even in lightness instead of
 * passing through a dull grey middle as plain RGB mixing does.
 *
 * Stops sit at positions from 0 (start of the history window) to 1 (its end).
 */
export default class ColorGradient {

  /** @type {Array<{position: number, lab: number[], alpha: number}>} */
  stops;

  /** @param {Array<{position: number, rgba: number[]}>} stops sorted by position */
  constructor(stops) {
    this.stops = stops.map((stop) => ({
      position: stop.position,
      lab: ColorGradient.rgbToOklab(stop.rgba),
      alpha: stop.rgba[3],
    }));
  }

  /**
   * Parses `history_line_gradient`: either a list of colours, spread evenly,
   * or a list of `{color, at}` stops.
   * @param {*} config
   * @returns {ColorGradient|null} null, with a warning, when the config is invalid
   */
  static fromConfig(config) {
    if (config == null) return null;
    try {
      return new ColorGradient(ColorGradient.parseStops(config));
    } catch (error) {
      Logger.warn(`[ColorGradient] Ignoring history_line_gradient: ${error.message}`);
      return null;
    }
  }

  /**
   * @param {*} config
   * @returns {Array<{position: number, rgba: number[]}>}
   */
  static parseStops(config) {
    if (!Array.isArray(config) || config.length < 2) {
      throw new Error("expected a list of at least two colours");
    }
    const allStrings = config.every((item) => typeof item === "string");
    const allObjects = config.every((item) => item !== null && typeof item === "object" && !Array.isArray(item));
    if (!allStrings && !allObjects) {
      throw new Error("use either plain colours or {color, at} stops, not both");
    }

    const stops = config.map((item, index) => {
      const colorText = allStrings ? item : item.color;
      const rgba = ColorGradient.parseColor(colorText);
      if (!rgba) {
        throw new Error(`unsupported colour "${colorText}" (use #rgb, #rrggbb, rgb() or rgba())`);
      }
      const position = allStrings ? index / (config.length - 1) : Number(item.at);
      if (allObjects && (item.at === undefined || item.at === null || isNaN(position) || position < 0 || position > 1)) {
        throw new Error(`stop "at" must be a number from 0 to 1, got "${item.at}"`);
      }
      return { position, rgba };
    });

    for (let index = 1; index < stops.length; index++) {
      if (stops[index].position < stops[index - 1].position) {
        throw new Error("stop positions must not decrease");
      }
    }
    return stops;
  }

  /**
   * @param {*} text
   * @returns {number[]|null} [red, green, blue, alpha], channels 0–255, alpha 0–1
   */
  static parseColor(text) {
    if (typeof text !== "string") return null;
    const value = text.trim().toLowerCase();

    const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
    if (shortHex) {
      return [...shortHex.slice(1, 4).map((digit) => parseInt(digit + digit, 16)), 1];
    }
    const longHex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(value);
    if (longHex) {
      return [...longHex.slice(1, 4).map((pair) => parseInt(pair, 16)), 1];
    }
    const functional = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(value);
    if (functional) {
      const channels = functional.slice(1, 4).map(Number);
      const alpha = functional[4] === undefined ? 1 : Number(functional[4]);
      if (channels.some((channel) => channel > 255) || alpha > 1) return null;
      return [...channels, alpha];
    }
    return null;
  }

  /**
   * @param {number} position 0–1, clamped
   * @returns {string} `#rrggbb`, or `rgba(...)` when the colour is translucent
   */
  colorAt(position) {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(position) ? position : 1));
    const stops = this.stops;
    let upper = stops.findIndex((stop) => stop.position >= clamped);
    if (upper === -1) upper = stops.length - 1;
    const lower = Math.max(0, upper - 1);
    const from = stops[lower];
    const to = stops[upper];
    const span = to.position - from.position;
    const share = span > 0 ? Math.min(1, Math.max(0, (clamped - from.position) / span)) : 1;

    const lab = from.lab.map((channel, index) => channel + (to.lab[index] - channel) * share);
    const alpha = from.alpha + (to.alpha - from.alpha) * share;
    return ColorGradient.formatColor(ColorGradient.oklabToRgb(lab), alpha);
  }

  /**
   * @param {number[]} rgb channels 0–255
   * @param {number} alpha
   * @returns {string}
   */
  static formatColor(rgb, alpha) {
    if (alpha >= 1) {
      return "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("");
    }
    return `rgba(${rgb.join(", ")}, ${Math.round(alpha * 1000) / 1000})`;
  }

  /**
   * @param {number} channel 0–255
   * @returns {number} linear 0–1
   */
  static toLinear(channel) {
    const scaled = channel / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  }

  /**
   * @param {number} linear 0–1
   * @returns {number} channel 0–255
   */
  static fromLinear(linear) {
    const clamped = Math.min(1, Math.max(0, linear));
    const scaled = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(scaled * 255);
  }

  /**
   * sRGB to OKLab, after Björn Ottosson (https://bottosson.github.io/posts/oklab/).
   * @param {number[]} rgba channels 0–255
   * @returns {number[]} [lightness, greenRed, blueYellow]
   */
  static rgbToOklab(rgba) {
    const [red, green, blue] = rgba.slice(0, 3).map(ColorGradient.toLinear);
    const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
    const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
    const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
    return [
      0.2104542553 * long + 0.7936177850 * medium - 0.0040720468 * short,
      1.9779984951 * long - 2.4285922050 * medium + 0.4505937099 * short,
      0.0259040371 * long + 0.7827717662 * medium - 0.8086757660 * short,
    ];
  }

  /**
   * @param {number[]} lab [lightness, greenRed, blueYellow]
   * @returns {number[]} channels 0–255
   */
  static oklabToRgb(lab) {
    const [lightness, greenRed, blueYellow] = lab;
    const long = Math.pow(lightness + 0.3963377774 * greenRed + 0.2158037573 * blueYellow, 3);
    const medium = Math.pow(lightness - 0.1055613458 * greenRed - 0.0638541728 * blueYellow, 3);
    const short = Math.pow(lightness - 0.0894841775 * greenRed - 1.2914855480 * blueYellow, 3);
    return [
      4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
      -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
      -0.0041960863 * long - 0.7034186147 * medium + 1.7076147010 * short,
    ].map(ColorGradient.fromLinear);
  }
}
