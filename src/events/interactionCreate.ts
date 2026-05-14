import { Client, GuildMember, Interaction } from "discord.js";
import { HangoutVoteChoice } from "@prisma/client";
import { handleHangoutConfigCommand } from "../commands/hangoutConfig.js";
import { castVote, refreshVoteMessage } from "../services/hangoutVoting.js";
import { logger } from "../config/logger.js";
import { prisma } from "../database/prisma.js";

export async function onInteractionCreate(client: Client, interaction: Interaction): Promise<void> {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === "hangout-config") {
      await handleHangoutConfigCommand(interaction);
      return;
    }

    if (!interaction.isButton()) return;

    const id = interaction.customId;
    if (!id.startsWith("hangout:")) return;

    const [, choice, promptId] = id.split(":");
    if ((choice !== "yes" && choice !== "no") || !promptId) return;

    if (!interaction.guild || !interaction.channel?.isTextBased() || interaction.channel.isDMBased()) {
      await interaction.reply({ ephemeral: true, content: "This only works in a server text channel." });
      return;
    }

    const cfg = await prisma.hangoutGuildConfig.findUnique({ where: { guildId: interaction.guild.id } });
    const voterRoleId = cfg?.voterRoleId ?? null;

    const member = interaction.member;
    const memberRoleIds: string[] =
      member instanceof GuildMember
        ? [...member.roles.cache.keys()]
        : member && typeof member === "object" && "roles" in member && Array.isArray(member.roles)
          ? [...member.roles]
          : [];

    const voteChoice = choice === "yes" ? HangoutVoteChoice.YES : HangoutVoteChoice.NO;

    const res = await castVote({
      guildId: interaction.guild.id,
      userId: interaction.user.id,
      promptId,
      choice: voteChoice,
      memberRoleIds: memberRoleIds,
      voterRoleId,
    });

    if (!res.ok) {
      await interaction.reply({ ephemeral: true, content: res.ephemeral });
      return;
    }

    await interaction.reply({
      ephemeral: true,
      content: `Vote saved: **${voteChoice}**. Current tally — YES **${res.yes}**, NO **${res.no}**.`,
    });

    await refreshVoteMessage(client, promptId);
  } catch (err) {
    logger.error({ err }, "interactionCreate failed");
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction
        .reply({ ephemeral: true, content: "Something broke while handling that interaction." })
        .catch(() => null);
    }
  }
}
