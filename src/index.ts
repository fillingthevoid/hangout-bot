import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { env, loadedConfigPath } from "./config/env.js";
import { logger } from "./config/logger.js";
import { onReady } from "./events/ready.js";
import { onInteractionCreate } from "./events/interactionCreate.js";
import { startHangoutScheduler } from "./services/scheduler.js";

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  partials: [Partials.Channel],
});

if (loadedConfigPath) {
  logger.info({ loadedConfigPath }, "Loaded secrets from JSON config (env vars still override when set)");
}

client.once(Events.ClientReady, async (c) => {
  await onReady(c);
});

client.on("interactionCreate", (i) => void onInteractionCreate(client, i));

client.login(env.DISCORD_TOKEN).catch((err) => {
  logger.fatal({ err }, "Failed to login");
  process.exit(1);
});

startHangoutScheduler(client);

process.on("SIGINT", async () => {
  logger.info("Shutting down");
  client.destroy();
  process.exit(0);
});
