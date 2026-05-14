import {
  Client,
  EmbedBuilder,
  TextChannel,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from "discord.js";
import {
  HangoutVoteChoice,
  TieBreakPreference,
  WeeklyHangoutPromptStatus,
} from "@prisma/client";
import { prisma } from "../database/prisma.js";
import { logger } from "../config/logger.js";
import { formatDurationSince } from "../utils/time.js";
import { randomWittyNoLine } from "./wittyNo.js";

export function buildVoteEmbed(params: {
  weekKey: string;
  yes: number;
  no: number;
  voteClosesAt: Date;
  status: WeeklyHangoutPromptStatus;
}): EmbedBuilder {
  const closes = Math.max(0, params.voteClosesAt.getTime() - Date.now());
  const hoursLeft = Math.ceil(closes / 3_600_000);

  const footer =
    params.status === WeeklyHangoutPromptStatus.OPEN
      ? `Voting open • ~${hoursLeft}h left (UTC close: ${params.voteClosesAt.toISOString()})`
      : "Voting closed";

  return new EmbedBuilder()
    .setTitle("Weekly dude audit — vote")
    .setDescription(
      `Did the group have an **in-person** hangout this week?\n\n**Week:** ${params.weekKey}\n\n` +
        `Votes are **majority at close**. You can change your vote until the window ends.\n` +
        `Ties resolve using the server tie-break setting.`
    )
    .addFields(
      { name: "YES", value: String(params.yes), inline: true },
      { name: "NO", value: String(params.no), inline: true },
      { name: "Turnout", value: String(params.yes + params.no), inline: true }
    )
    .setFooter({ text: footer })
    .setColor(params.status === WeeklyHangoutPromptStatus.OPEN ? 0x5865f2 : 0x2b2d31);
}

async function tallyVotes(promptId: string): Promise<{ yes: number; no: number }> {
  const yes = await prisma.weeklyHangoutVote.count({
    where: { promptId, choice: HangoutVoteChoice.YES },
  });
  const no = await prisma.weeklyHangoutVote.count({
    where: { promptId, choice: HangoutVoteChoice.NO },
  });
  return { yes, no };
}

export async function castVote(params: {
  guildId: string;
  userId: string;
  promptId: string;
  choice: HangoutVoteChoice;
  memberRoleIds: string[];
  voterRoleId: string | null;
}): Promise<
  | { ok: true; yes: number; no: number; voteClosesAt: Date }
  | { ok: false; ephemeral: string }
> {
  if (params.voterRoleId) {
    const allowed = params.memberRoleIds.includes(params.voterRoleId);
    if (!allowed) {
      return { ok: false, ephemeral: "You don’t have the configured voter role, so your vote doesn’t count here." };
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const prompt = await tx.weeklyHangoutPrompt.findUnique({ where: { id: params.promptId } });
    if (!prompt || prompt.guildId !== params.guildId) {
      return { type: "not_found" as const };
    }
    if (prompt.status !== WeeklyHangoutPromptStatus.OPEN) {
      return { type: "closed" as const };
    }
    if (prompt.voteClosesAt.getTime() <= Date.now()) {
      return { type: "closed" as const };
    }

    await tx.weeklyHangoutVote.upsert({
      where: { promptId_userId: { promptId: prompt.id, userId: params.userId } },
      create: { promptId: prompt.id, userId: params.userId, choice: params.choice },
      update: { choice: params.choice },
    });

    const yes = await tx.weeklyHangoutVote.count({
      where: { promptId: prompt.id, choice: HangoutVoteChoice.YES },
    });
    const no = await tx.weeklyHangoutVote.count({
      where: { promptId: prompt.id, choice: HangoutVoteChoice.NO },
    });

    return { type: "ok" as const, yes, no, voteClosesAt: prompt.voteClosesAt };
  });

  if (result.type === "not_found") {
    return { ok: false, ephemeral: "That poll is invalid (wrong server or old message)." };
  }
  if (result.type === "closed") {
    return { ok: false, ephemeral: "Voting is closed for this poll." };
  }

  return { ok: true, yes: result.yes, no: result.no, voteClosesAt: result.voteClosesAt };
}

export async function refreshVoteMessage(client: Client, promptId: string): Promise<void> {
  const prompt = await prisma.weeklyHangoutPrompt.findUnique({ where: { id: promptId } });
  if (!prompt) return;

  const guild = await client.guilds.fetch(prompt.guildId).catch(() => null);
  if (!guild) return;

  const channel = await guild.channels.fetch(prompt.channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

  const message = await channel.messages.fetch(prompt.messageId).catch(() => null);
  if (!message) return;

  const { yes, no } = await tallyVotes(prompt.id);
  const embed = buildVoteEmbed({
    weekKey: prompt.weekKey,
    yes,
    no,
    voteClosesAt: prompt.voteClosesAt,
    status: prompt.status,
  });

  const disabled = prompt.status !== WeeklyHangoutPromptStatus.OPEN || prompt.voteClosesAt.getTime() <= Date.now();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`hangout:yes:${prompt.id}`)
      .setLabel("Vote: Yes — IRL hangout happened")
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`hangout:no:${prompt.id}`)
      .setLabel("Vote: No — theoretical friendship")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled)
  );

  await message.edit({ embeds: [embed], components: [row] });
}

function decideWinner(params: {
  yes: number;
  no: number;
  tieBreaksAs: TieBreakPreference;
}): "YES" | "NO" {
  const total = params.yes + params.no;
  if (total === 0) return "NO";
  if (params.yes > params.no) return "YES";
  if (params.no > params.yes) return "NO";
  return params.tieBreaksAs === TieBreakPreference.YES ? "YES" : "NO";
}

export async function finalizeDuePrompts(client: Client, now: Date): Promise<void> {
  const due = await prisma.weeklyHangoutPrompt.findMany({
    where: {
      status: WeeklyHangoutPromptStatus.OPEN,
      voteClosesAt: { lte: now },
    },
    take: 25,
  });

  for (const prompt of due) {
    try {
      await finalizeOnePrompt(client, prompt.id, now);
    } catch (err) {
      logger.error({ err, promptId: prompt.id }, "finalizeDuePrompts: single prompt failed");
    }
  }
}

async function finalizeOnePrompt(client: Client, promptId: string, now: Date): Promise<void> {
  const announcement = await prisma.$transaction(async (tx) => {
    const prompt = await tx.weeklyHangoutPrompt.findUnique({ where: { id: promptId } });
    if (!prompt || prompt.status !== WeeklyHangoutPromptStatus.OPEN) return null;

    const cfg = await tx.hangoutGuildConfig.findUnique({ where: { guildId: prompt.guildId } });
    if (!cfg) return null;

    const yes = await tx.weeklyHangoutVote.count({
      where: { promptId: prompt.id, choice: HangoutVoteChoice.YES },
    });
    const no = await tx.weeklyHangoutVote.count({
      where: { promptId: prompt.id, choice: HangoutVoteChoice.NO },
    });

    const winner = decideWinner({ yes, no, tieBreaksAs: cfg.tieBreaksAs });
    const newStatus =
      winner === "YES" ? WeeklyHangoutPromptStatus.CLOSED_YES : WeeklyHangoutPromptStatus.CLOSED_NO;

    const updated = await tx.weeklyHangoutPrompt.updateMany({
      where: { id: prompt.id, status: WeeklyHangoutPromptStatus.OPEN },
      data: { status: newStatus },
    });
    if (updated.count !== 1) return null;

    const state = await tx.hangoutGuildState.upsert({
      where: { guildId: prompt.guildId },
      create: { guildId: prompt.guildId },
      update: {},
    });

    let lastAt = state.lastInPersonHangoutAt;
    if (winner === "YES") {
      await tx.hangoutGuildState.update({
        where: { guildId: prompt.guildId },
        data: { lastInPersonHangoutAt: now },
      });
      lastAt = now;
    }

    return {
      prompt,
      cfg,
      yes,
      no,
      winner,
      lastAt: winner === "YES" ? now : state.lastInPersonHangoutAt,
    };
  });

  if (!announcement) return;

  const guild = await client.guilds.fetch(announcement.prompt.guildId).catch(() => null);
  if (!guild) return;

  const channelRaw = await guild.channels.fetch(announcement.prompt.channelId).catch(() => null);
  if (!channelRaw || !channelRaw.isTextBased() || channelRaw.isDMBased()) return;
  const channel = channelRaw as TextChannel;

  await refreshVoteMessage(client, announcement.prompt.id);

  const lines: string[] = [];
  lines.push(`**Weekly vote closed** (${announcement.prompt.weekKey})`);
  lines.push(`**Final tally:** YES **${announcement.yes}** — NO **${announcement.no}**`);
  lines.push(`**Outcome:** ${announcement.winner === "YES" ? "YES (IRL hangout happened)" : "NO (no IRL hangout)"}.`);

  if (announcement.yes === announcement.no && announcement.yes + announcement.no > 0) {
    lines.push(`_Tie resolved via server tie-break (**${announcement.cfg.tieBreaksAs}**)._`);
  }

  if (announcement.winner === "NO") {
    lines.push(randomWittyNoLine());
    const baseline = announcement.lastAt;
    if (!baseline) {
      lines.push(`**Time since last confirmed IRL chill:** unknown (no YES majority has been recorded yet).`);
    } else {
      lines.push(`**Time since last confirmed IRL chill:** **${formatDurationSince(baseline, now)}**.`);
    }
  } else {
    lines.push(`**Time since last confirmed IRL chill:** reset — **0** from this result.`);
  }

  await channel.send({ content: lines.join("\n") });

  logger.info(
    { promptId: announcement.prompt.id, guildId: announcement.prompt.guildId, winner: announcement.winner },
    "Finalized weekly hangout vote"
  );
}

export function secondNoVoteReminderOffsetHours(cfg: {
  voteWindowHours: number;
  noVotesReminderAfterHours: number;
  secondNoVotesReminderAfterHours: number | null;
}): number | null {
  if (cfg.secondNoVotesReminderAfterHours != null) {
    const v = cfg.secondNoVotesReminderAfterHours;
    if (v <= cfg.noVotesReminderAfterHours) return null;
    if (v >= cfg.voteWindowHours) return null;
    return v;
  }

  const candidate = Math.min(
    Math.max(cfg.noVotesReminderAfterHours + 24, Math.floor(cfg.voteWindowHours * 0.55)),
    cfg.voteWindowHours - 6
  );

  if (candidate <= cfg.noVotesReminderAfterHours) return null;
  if (candidate >= cfg.voteWindowHours) return null;
  return candidate;
}

export async function sendNoVoteReminders(client: Client, now: Date): Promise<void> {
  const open = await prisma.weeklyHangoutPrompt.findMany({
    where: { status: WeeklyHangoutPromptStatus.OPEN, voteClosesAt: { gt: now } },
    take: 50,
  });

  for (const prompt of open) {
    const cfg = await prisma.hangoutGuildConfig.findUnique({ where: { guildId: prompt.guildId } });
    if (!cfg) continue;

    const totalVotes = await prisma.weeklyHangoutVote.count({ where: { promptId: prompt.id } });
    if (totalVotes > 0) continue;

    const ageMs = now.getTime() - prompt.createdAt.getTime();
    const ageHours = ageMs / 3_600_000;

    const guild = await client.guilds.fetch(prompt.guildId).catch(() => null);
    if (!guild) continue;

    const channelRaw = await guild.channels.fetch(prompt.channelId).catch(() => null);
    if (!channelRaw || !channelRaw.isTextBased() || channelRaw.isDMBased()) continue;
    const channel = channelRaw as TextChannel;

    const link = `https://discord.com/channels/${prompt.guildId}/${prompt.channelId}/${prompt.messageId}`;

    if (!prompt.noVotesReminderSentAt && ageHours >= cfg.noVotesReminderAfterHours) {
      const mention = cfg.voterRoleId ? `<@&${cfg.voterRoleId}> ` : "";
      await channel.send({
        content:
          `${mention}**Reminder:** still **0 votes** on the weekly hangout poll.\n` +
          `Don’t let democracy die in darkness (or in this channel). Vote here: ${link}`,
        allowedMentions: cfg.voterRoleId ? { roles: [cfg.voterRoleId] } : { parse: [] },
      });

      await prisma.weeklyHangoutPrompt.update({
        where: { id: prompt.id },
        data: { noVotesReminderSentAt: now },
      });

      logger.info({ promptId: prompt.id }, "Sent first no-votes reminder");
      continue;
    }

    const secondOffset = secondNoVoteReminderOffsetHours({
      voteWindowHours: cfg.voteWindowHours,
      noVotesReminderAfterHours: cfg.noVotesReminderAfterHours,
      secondNoVotesReminderAfterHours: cfg.secondNoVotesReminderAfterHours,
    });

    if (
      secondOffset != null &&
      prompt.noVotesReminderSentAt &&
      !prompt.noVotesSecondReminderSentAt &&
      ageHours >= secondOffset
    ) {
      const mention = cfg.voterRoleId ? `<@&${cfg.voterRoleId}> ` : "";
      await channel.send({
        content:
          `${mention}**Second reminder:** still **0 votes**. The poll is going to close on its own and the bot will assume the worst about you.\n` +
          `Vote: ${link}`,
        allowedMentions: cfg.voterRoleId ? { roles: [cfg.voterRoleId] } : { parse: [] },
      });

      await prisma.weeklyHangoutPrompt.update({
        where: { id: prompt.id },
        data: { noVotesSecondReminderSentAt: now },
      });

      logger.info({ promptId: prompt.id }, "Sent second no-votes reminder");
    }
  }
}
