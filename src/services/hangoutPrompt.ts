import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  TextChannel,
} from "discord.js";
import { WeeklyHangoutPromptStatus } from "@prisma/client";
import { prisma } from "../database/prisma.js";
import { logger } from "../config/logger.js";
import { isoWeekKeyFromDateTime } from "../utils/time.js";
import { DateTime } from "luxon";
import { buildVoteEmbed } from "./hangoutVoting.js";

export async function postWeeklyPromptIfDue(params: {
  guildId: string;
  channel: TextChannel;
  timezone: string;
  weekdayLuxon: number;
  hour: number;
  minute: number;
  voteWindowHours: number;
}): Promise<void> {
  const nowZoned = DateTime.now().setZone(params.timezone);
  if (!nowZoned.isValid) {
    logger.warn({ guildId: params.guildId, timezone: params.timezone }, "Invalid timezone on guild config");
    return;
  }

  const weekKey = isoWeekKeyFromDateTime(nowZoned);

  const voteClosesAt = new Date(Date.now() + params.voteWindowHours * 3_600_000);

  const created = await prisma.$transaction(async (tx) => {
    const existing = await tx.weeklyHangoutPrompt.findUnique({
      where: { guildId_weekKey: { guildId: params.guildId, weekKey } },
    });
    if (existing) return null;

    return tx.weeklyHangoutPrompt.create({
      data: {
        guildId: params.guildId,
        channelId: params.channel.id,
        weekKey,
        messageId: "pending",
        status: WeeklyHangoutPromptStatus.OPEN,
        voteClosesAt,
      },
    });
  });

  if (!created) return;

  const embed = buildVoteEmbed({
    weekKey,
    yes: 0,
    no: 0,
    voteClosesAt,
    status: WeeklyHangoutPromptStatus.OPEN,
  });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`hangout:yes:${created.id}`)
      .setLabel("Vote: Yes — IRL hangout happened")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`hangout:no:${created.id}`)
      .setLabel("Vote: No — theoretical friendship")
      .setStyle(ButtonStyle.Danger)
  );

  const msg = await params.channel.send({ embeds: [embed], components: [row] });

  await prisma.weeklyHangoutPrompt.update({
    where: { id: created.id },
    data: { messageId: msg.id },
  });

  logger.info({ guildId: params.guildId, weekKey, messageId: msg.id }, "Posted weekly hangout vote");
}
