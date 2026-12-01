
require("dotenv").config();

const {
  Client,
  GatewayIntentBits
} = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

client.once("ready", () => {
  console.log(`🎵 ${client.user.tag} is online!`);
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const text = message.content.trim();

  if (/^H\s+help$/i.test(text)) {
    return message.reply(
      "🎵 Hk_gamer_912 Music Bot\nH play Song Name"
    );
  }

  const match = text.match(/^H\s+play\s+(.+)/i);

  if (match) {
    return message.reply(
      `🎧 Song requested: ${match[1]}\nMusic engine setup is next!`
    );
  }
});

client.login(process.env.DISCORD_TOKEN);
