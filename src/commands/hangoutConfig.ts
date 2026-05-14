import { ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { TieBreakPreference } from "@prisma/client";
import { prisma } from "../database/prisma.js";

const WEEKDAY_TO_LUXON: Record<string, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
};

export const hangoutConfigCommand = new SlashCommandBuilder()
  .setName("hangout-config")
  .setDescription("Configure weekly IRL hangout votes for this server")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName("set")
      .setDescription("Set the weekly poll channel, schedule, voting window, reminders, and tie-break")
      .addChannelOption((o) =>
        o.setName("channel").setDescription("Where weekly polls and results are posted").setRequired(true)
      )
      .addStringOption((o) =>
        o
          .setName("weekday")
          .setDescription("Day of week (local time)")
          .setRequired(true)
          .addChoices(
            { name: "Monday", value: "MONDAY" },
            { name: "Tuesday", value: "TUESDAY" },
            { name: "Wednesday", value: "WEDNESDAY" },
            { name: "Thursday", value: "THURSDAY" },
            { name: "Friday", value: "FRIDAY" },
            { name: "Saturday", value: "SATURDAY" },
            { name: "Sunday", value: "SUNDAY" }
          )
      )
      .addStringOption((o) =>
        o
          .setName("time")
          .setDescription('Local time like "19:00" (24h)')
          .setRequired(true)
      )
      .addStringOption((o) =>
        o
          .setName("timezone")
          .setDescription('IANA timezone, e.g. "America/New_York"')
          .setRequired(true)
      )
      .addRoleOption((o) =>
        o.setName("voter_role").setDescription("Optional: only this role can vote (and gets pinged)").setRequired(false)
      )
      .addIntegerOption((o) =>
        o
          .setName("vote_window_hours")
          .setDescription("Hours the poll stays open (default: 72)")
          .setRequired(false)
          .setMinValue(6)
          .setMaxValue(336)
      )
      .addIntegerOption((o) =>
        o
          .setName("no_vote_reminder_hours")
          .setDescription("First reminder if there are still 0 votes after N hours (default: 24)")
          .setRequired(false)
          .setMinValue(1)
          .setMaxValue(240)
      )
      .addIntegerOption((o) =>
        o
          .setName("second_no_vote_reminder_hours")
          .setDescription(
            "Optional: second 0-vote reminder after N hours from poll open (must be < vote window; leave empty for auto)"
          )
          .setRequired(false)
          .setMinValue(1)
          .setMaxValue(300)
      )
      .addStringOption((o) =>
        o
          .setName("tie_break")
          .setDescription("If YES and NO tie at close, which side wins (default: NO)")
          .setRequired(false)
          .addChoices(
            { name: "NO wins ties", value: "NO" },
            { name: "YES wins ties", value: "YES" }
          )
      )
  );

function parseHHmm(input: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export async function handleHangoutConfigCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) {
    await interaction.reply({ ephemeral: true, content: "Use this in a server." });
    return;
  }

  const sub = interaction.options.getSubcommand();
  if (sub !== "set") {
    await interaction.reply({ ephemeral: true, content: "Unknown subcommand." });
    return;
  }

  const selected = interaction.options.getChannel("channel", true);
  const channel = await interaction.guild.channels.fetch(selected.id).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    await interaction.reply({ ephemeral: true, content: "Pick a server text channel the bot can post in." });
    return;
  }

  const weekdayKey = interaction.options.getString("weekday", true) as keyof typeof WEEKDAY_TO_LUXON;
  const weekday = WEEKDAY_TO_LUXON[weekdayKey];
  if (!weekday) {
    await interaction.reply({ ephemeral: true, content: "Invalid weekday." });
    return;
  }

  const time = interaction.options.getString("time", true);
  const parsed = parseHHmm(time);
  if (!parsed) {
    await interaction.reply({ ephemeral: true, content: "Invalid time. Use `HH:mm` like `19:00`." });
    return;
  }

  const timezone = interaction.options.getString("timezone", true);
  const voterRole = interaction.options.getRole("voter_role");

  const voteWindowHours = interaction.options.getInteger("vote_window_hours") ?? 72;
  const noVotesReminderAfterHours = interaction.options.getInteger("no_vote_reminder_hours") ?? 24;
  const secondNoVotesReminderAfterHours = interaction.options.getInteger("second_no_vote_reminder_hours");

  const tieRaw = interaction.options.getString("tie_break");
  const tieBreaksAs =
    tieRaw === "YES" ? TieBreakPreference.YES : TieBreakPreference.NO;

  if (noVotesReminderAfterHours >= voteWindowHours) {
    await interaction.reply({
      ephemeral: true,
      content: "`no_vote_reminder_hours` must be smaller than `vote_window_hours`, otherwise reminders never make sense.",
    });
    return;
  }

  if (secondNoVotesReminderAfterHours != null) {
    if (secondNoVotesReminderAfterHours <= noVotesReminderAfterHours) {
      await interaction.reply({
        ephemeral: true,
        content: "`second_no_vote_reminder_hours` must be greater than the first reminder offset.",
      });
      return;
    }
    if (secondNoVotesReminderAfterHours >= voteWindowHours) {
      await interaction.reply({
        ephemeral: true,
        content: "`second_no_vote_reminder_hours` must be smaller than `vote_window_hours`.",
      });
      return;
    }
  }

  await prisma.hangoutGuildConfig.upsert({
    where: { guildId: interaction.guild.id },
    create: {
      guildId: interaction.guild.id,
      channelId: channel.id,
      timezone,
      weekday,
      hour: parsed.hour,
      minute: parsed.minute,
      voterRoleId: voterRole?.id ?? null,
      voteWindowHours,
      noVotesReminderAfterHours,
      secondNoVotesReminderAfterHours: secondNoVotesReminderAfterHours ?? null,
      tieBreaksAs,
    },
    update: {
      channelId: channel.id,
      timezone,
      weekday,
      hour: parsed.hour,
      minute: parsed.minute,
      voterRoleId: voterRole?.id ?? null,
      voteWindowHours,
      noVotesReminderAfterHours,
      secondNoVotesReminderAfterHours: secondNoVotesReminderAfterHours ?? null,
      tieBreaksAs,
    },
  });

  await prisma.hangoutGuildState.upsert({
    where: { guildId: interaction.guild.id },
    create: { guildId: interaction.guild.id },
    update: {},
  });

  await interaction.reply({
    ephemeral: true,
    content:
      `Saved.\n- Channel: <#${channel.id}>\n- Local schedule: **${weekdayKey}** at **${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}** (${timezone})\n` +
      `- Vote window: **${voteWindowHours}h** (majority at auto-close)\n` +
      `- First “0 votes” reminder: **${noVotesReminderAfterHours}h** after poll opens\n` +
      (secondNoVotesReminderAfterHours != null
        ? `- Second “0 votes” reminder: **${secondNoVotesReminderAfterHours}h** after poll opens\n`
        : `- Second “0 votes” reminder: **auto** (derived from vote window)\n`) +
      `- Tie-break at close: **${tieBreaksAs}**\n` +
      (voterRole ? `- Voter role (and ping target): <@&${voterRole.id}>\n` : `- Voter role: *anyone*\n`) +
      `\nMake sure the bot can **Send Messages**, **Embed Links**, and **Read Message History** in that channel.`,
  });
}
