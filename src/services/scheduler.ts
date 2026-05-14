import { Client, TextChannel } from "discord.js";
import { prisma } from "../database/prisma.js";
import { logger } from "../config/logger.js";
import { isSameMinuteInZone } from "../utils/time.js";
import { postWeeklyPromptIfDue } from "./hangoutPrompt.js";
import { finalizeDuePrompts, sendNoVoteReminders } from "./hangoutVoting.js";

export function startHangoutScheduler(client: Client): NodeJS.Timeout {
  return setInterval(async () => {
    const now = new Date();
    try {
      await finalizeDuePrompts(client, now);
    } catch (err) {
      logger.error({ err }, "finalizeDuePrompts failed");
    }

    try {
      await sendNoVoteReminders(client, now);
    } catch (err) {
      logger.error({ err }, "sendNoVoteReminders failed");
    }

    try {
      const configs = await prisma.hangoutGuildConfig.findMany();

      for (const cfg of configs) {
        const due = isSameMinuteInZone({
          timezone: cfg.timezone,
          weekdayLuxon: cfg.weekday,
          hour: cfg.hour,
          minute: cfg.minute,
        });
        if (!due) continue;

        const guild = client.guilds.cache.get(cfg.guildId) ?? (await client.guilds.fetch(cfg.guildId).catch(() => null));
        if (!guild) continue;

        const channel =
          guild.channels.cache.get(cfg.channelId) ??
          (await guild.channels.fetch(cfg.channelId).catch(() => null));

        if (!channel || !channel.isTextBased() || channel.isDMBased()) {
          logger.warn({ guildId: cfg.guildId, channelId: cfg.channelId }, "Configured hangout channel missing or not text");
          continue;
        }

        await postWeeklyPromptIfDue({
          guildId: cfg.guildId,
          channel: channel as TextChannel,
          timezone: cfg.timezone,
          weekdayLuxon: cfg.weekday,
          hour: cfg.hour,
          minute: cfg.minute,
          voteWindowHours: cfg.voteWindowHours,
        });
      }
    } catch (err) {
      logger.error({ err }, "Weekly prompt scheduler tick failed");
    }
  }, 60_000);
}
