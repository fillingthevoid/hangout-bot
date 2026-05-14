import { Client, REST, Routes } from "discord.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { hangoutConfigCommand } from "../commands/hangoutConfig.js";

export async function onReady(client: Client): Promise<void> {
  logger.info({ user: client.user?.tag }, "Bot online");

  const rest = new REST({ version: "10" }).setToken(env.DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), {
    body: [hangoutConfigCommand.toJSON()],
  });

  logger.info("Slash commands registered (global)");
}
