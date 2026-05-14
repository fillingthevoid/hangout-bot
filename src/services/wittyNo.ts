const LINES: readonly string[] = [
  "The couch misses you. The sidewalk misses you more. Humanity is concerned.",
  "Legend says the last hangout was visible from space. Your group chat is not space.",
  "This is not a productivity problem. This is a friendship tax audit, and you’re underpaying.",
  "If ‘touch grass’ was a KPI, you’d be in a performance improvement plan.",
  "Somewhere, a calendar is crying. It had hopes.",
  "Your group is speedrunning ‘becoming NPCs’.",
  "The universe did not invent daylight and benches for you to become theoretical friends.",
  "This is the social equivalent of leaving food in the microwave for three days.",
  "You’re not ‘busy’. You’re in stealth mode from reality.",
  "If vibes were currency, this channel would be filing for bankruptcy.",
  "The last hangout is now folklore. Soon it’ll require footnotes.",
  "You’re one missed hangout away from becoming a Discord-themed museum exhibit.",
  "Scientists classify this behavior as ‘extremely dudeless’.",
  "The group photo album is getting suspiciously fictional.",
  "At this point, ‘IRL’ is just a rumor you used to know.",
];

export function randomWittyNoLine(): string {
  const idx = Math.floor(Math.random() * LINES.length);
  return LINES[idx] ?? LINES[0]!;
}
