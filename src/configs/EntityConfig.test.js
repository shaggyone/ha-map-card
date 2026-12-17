import EntityConfig from "./EntityConfig";
import ColorGradient from "../util/ColorGradient";
import Logger from "../util/Logger";
import { describe, expect, it, jest, afterEach } from "@jest/globals";

describe("EntityConfig", () => {

  const defaults = {
    historyStart: null,
    historyEnd: null
  };

  describe("history gradient", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("has no gradient and default options when not configured", () => {
      const entityConfig = new EntityConfig({ entity: "device_tracker.mom" }, defaults);
      expect(entityConfig.historyLineGradient).toBeNull();
      expect(entityConfig.historyGradientBy).toBe("time");
      expect(entityConfig.historyGradientSteps).toBe(24);
    });

    it("parses history_line_gradient, history_gradient_by and history_gradient_steps", () => {
      const entityConfig = new EntityConfig({
        entity: "device_tracker.mom",
        history_line_gradient: [{ color: "#a083af", at: 0 }, { color: "#1bbb20", at: 1 }],
        history_gradient_by: "index",
        history_gradient_steps: 10,
      }, defaults);
      expect(entityConfig.historyLineGradient).toBeInstanceOf(ColorGradient);
      expect(entityConfig.historyGradientBy).toBe("index");
      expect(entityConfig.historyGradientSteps).toBe(10);
    });

    it("keeps history_line_color as the fallback for an invalid gradient", () => {
      jest.spyOn(Logger, "warn").mockImplementation(() => {});
      const entityConfig = new EntityConfig({
        entity: "device_tracker.mom",
        history_line_color: "#123456",
        history_line_gradient: ["#ff0000"],
      }, defaults);
      expect(entityConfig.historyLineGradient).toBeNull();
      expect(entityConfig.historyLineColor).toBe("#123456");
    });

    it("falls back to time for an unknown history_gradient_by", () => {
      const warn = jest.spyOn(Logger, "warn").mockImplementation(() => {});
      expect(EntityConfig.parseGradientBy("distance")).toBe("time");
      expect(warn).toHaveBeenCalled();
    });

    it.each([
      [1, 2],
      [500, 100],
      ["12", 12],
      [7.6, 8],
      ["many", 24],
    ])("turns history_gradient_steps %p into %p", (value, expected) => {
      jest.spyOn(Logger, "warn").mockImplementation(() => {});
      expect(EntityConfig.parseGradientSteps(value)).toBe(expected);
    });
  });

  describe("pillCalloutMinZoom", () => {
    it("defaults to 15", () => {
      const entityConfig = new EntityConfig({ entity: "device_tracker.mom" }, defaults);
      expect(entityConfig.pillCalloutMinZoom).toBe(15);
    });

    it("can be overridden via pill_callout_min_zoom", () => {
      const entityConfig = new EntityConfig({ entity: "device_tracker.mom", pill_callout_min_zoom: 12 }, defaults);
      expect(entityConfig.pillCalloutMinZoom).toBe(12);
    });
  });

  describe("_generateRandomColor", () => {
    it("should generate a random color", () => {
      const entityConfig = new EntityConfig("sensor.random_entity", defaults);
      
      const color = entityConfig._generateRandomColor();

      expect(color).toMatch(/^hsl\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*\)$/);
      expect(color).toBe('hsl(297, 95%, 35%)');
      expect(entityConfig.color).toBe(color);
      
    });

    it("should return a color if defined", () => {
      const entityConfig = new EntityConfig({
        id: "sensor.random_entity",
        color: "red"
       }, defaults);

      expect(entityConfig.color).toBe("red");

    });
  });

  describe("parseAction", () => {
    it("parses more-info, none, navigate, url, and call-service actions", () => {
      const make = (tap_action) => new EntityConfig({ entity: "person.a", tap_action }, defaults).tapAction;

      expect(make({ action: "more-info" })).toEqual({ action: "more-info" });
      expect(make({ action: "none" })).toEqual({ action: "none" });
      expect(make({ action: "navigate", navigation_path: "/lovelace/0" })).toEqual({
        action: "navigate",
        navigation_path: "/lovelace/0",
      });
      expect(make({ action: "url", url_path: "https://example.com" })).toEqual({
        action: "url",
        url_path: "https://example.com",
      });
      expect(make({ action: "call-service", service: "light.turn_on", data: { entity_id: "light.a" } })).toEqual({
        action: "call-service",
        service: "light.turn_on",
        data: { entity_id: "light.a" },
      });
    });

    it("throws on missing required action properties or unknown action", () => {
      const make = (tap_action) => () => new EntityConfig({ entity: "person.a", tap_action }, defaults);

      expect(make({ action: "navigate" })).toThrow("'navigation_path' is required");
      expect(make({ action: "url" })).toThrow("'url_path' is required");
      expect(make({ action: "call-service" })).toThrow("'service' is required");
      expect(make({ action: "bogus" })).toThrow('Unknown tap action "bogus"');
    });

    it("falls back to more-info when tap_action is null", () => {
      const cfg = new EntityConfig({ entity: "person.a", tap_action: null }, defaults);
      expect(cfg.tapAction).toEqual({ action: "more-info" });
    });
  });

  describe("zIndexOffset and history entity configs", () => {
    it("preserves z_index_offset: 0 instead of defaulting to 1", () => {
      const cfg = new EntityConfig({ entity: "person.a", z_index_offset: 0 }, defaults);
      expect(cfg.zIndexOffset).toBe(0);
    });

    it("parses history_start and history_end entity configs", () => {
      const cfg = new EntityConfig({
        entity: "person.a",
        history_start: { entity: "input_number.hours", suffix: "hours ago" },
        history_end: { entity: "input_datetime.end", suffix: "" },
      }, defaults);
      expect(cfg.historyStartEntity).toBe("input_number.hours");
      expect(cfg.historyStartEntitySuffix).toBe("hours ago");
      expect(cfg.historyEndEntity).toBe("input_datetime.end");
      expect(cfg.hasHistory).toBe(true);
    });
  });
});