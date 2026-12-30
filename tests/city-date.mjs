/*
 * A meeting date the stand-in can announce on any day the tests run: about three
 * weeks away, and not the date the site would work out by itself.
 */
import { calculatedDay, longDay, pacificDay } from "../src/lib/meeting.ts";

export function announcedDay(now = new Date()) {
  const later = new Date(now.getTime() + 20 * 86_400_000);
  const day = pacificDay(later);
  return day === calculatedDay(pacificDay(now))
    ? pacificDay(new Date(later.getTime() + 86_400_000))
    : day;
}

export const announced = (day) => `${longDay(day)}, ${day.slice(0, 4)}`;
