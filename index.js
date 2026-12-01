
require("dotenv").config();

const {
  Client,
  GatewayIntentBits
} = require("discord.js");

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType
} = require("@discordjs/voice");

const { Readable } = require("node:stream");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const PREFIX = "H";
const queues = new Map();

async function getSong(query) {
  // Direct audio URL
  if (/^https?:\/\//i.test(query)) {
    const url = new URL(query);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Invalid URL");
    }

    if (/youtube\.com|youtu\.be/i.test(url.hostname)) {
      throw new Error(
        "YouTube link playback is not supported by this player. Send an authorized direct audio URL."
      );
    }

    const response = await fetch(query, {
      method: "GET",
      headers: { Range: "bytes=0-" }
    });

    if (!response.ok || !response.body) {
      throw new Error("Audio URL could not be opened.");
    }

    const type = response.headers.get("content-type") || "";

    if (!type.startsWith("audio/")) {
      throw new Error("Please send a direct audio file or stream URL.");
    }

    return {
      title: "Direct Audio",
      stream: Readable.fromWeb(response.body)
    };
  }

  // Search for a playable 30-second music preview
  const api =
    "https://itunes.apple.com/search?media=music&limit=1&term=" +
    encodeURIComponent(query);

  const response = await fetch(api);
  const data = await response.json();

  if (!data.results || !data.results.length) {
    throw new Error("Song not found.");
  }

  const song = data.results[0];

  if (!song.previewUrl) {
    throw new Error("No playable preview found.");
  }

  const audioResponse = await fetch(song.previewUrl);

  if (!audioResponse.ok || !audioResponse.body) {
    throw new Error("Could not load song preview.");
  }

  return {
    title: `${song.trackName} - ${song.artistName}`,
    stream: Readable.fromWeb(audioResponse.body)
  };
}

async function playNext(guildId, textChannel) {
  const queue = queues.get(guildId);

  if (!queue || !queue.songs.length) {
    if (queue) {
      queue.connection.destroy();
      queues.delete(guildId);
    }
    return;
  }

  const song = queue.songs.shift();

  try {
    const resource = createAudioResource(song.stream, {
      inputType: StreamType.Arbitrary,
      inlineVolume: true
    });

    queue.current = song;
    queue.player.play(resource);

    await textChannel.send(`🎵 Now Playing: **${song.title}**`);
  } catch (error) {
    console.error(error);
    await textChannel.send("Could not play this audio.");
    playNext(guildId, textChannel);
  }
}

client.on("messageCreate", async message => {
  if (message.author.bot || !message.guild) return;

  if (!message.content.toLowerCase().startsWith(PREFIX.toLowerCase())) {
    return;
  }

  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const command = args.shift()?.toLowerCase();

  const guildId = message.guild.id;
  let queue = queues.get(guildId);

  if (command === "help") {
    return message.reply(
      "**HK_gamer_912 Music Commands**\n" +
      "`H play Song Name` - Search song preview\n" +
      "`H play Audio URL` - Play direct audio\n" +
      "`H pause` - Pause\n" +
      "`H resume` - Resume\n" +
      "`H skip` - Skip\n" +
      "`H stop` - Stop\n" +
      "`H queue` - Show queue\n" +
      "`H leave` - Leave voice channel"
    );
  }

  if (command === "play") {
    const query = args.join(" ");

    if (!query) {
      return message.reply("Please enter a song name or audio URL.");
    }

    const voiceChannel = message.member.voice.channel;

    if (!voiceChannel) {
      return message.reply("Join a voice channel first!");
    }

    try {
      await message.channel.send("🔎 Finding your audio...");

      const song = await getSong(query);

      if (!queue) {
        const player = createAudioPlayer({
          behaviors: {
            noSubscriber: NoSubscriberBehavior.Pause
          }
        });

        const connection = joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId,
          adapterCreator: message.guild.voiceAdapterCreator
        });

        connection.subscribe(player);

        queue = {
          songs: [],
          player,
          connection,
          current: null,
          textChannel: message.channel
        };

        queues.set(guildId, queue);

        player.on(AudioPlayerStatus.Idle, () => {
          playNext(guildId, message.channel);
        });

        player.on("error", error => {
          console.error(error);
          message.channel.send("Audio playback error.");
          playNext(guildId, message.channel);
        });
      }

      queue.songs.push(song);

      if (
        queue.player.state.status === AudioPlayerStatus.Idle
      ) {
        await playNext(guildId, message.channel);
      } else {
        await message.channel.send(
          `➕ Added to queue: **${song.title}**`
        );
      }
    } catch (error) {
      console.error(error);
      message.reply(`❌ ${error.message}`);
    }
  }

  else if (command === "pause") {
    if (!queue) return message.reply("Nothing is playing.");

    queue.player.pause();
    message.reply("⏸️ Music paused.");
  }

  else if (command === "resume") {
    if (!queue) return message.reply("Nothing is playing.");

    queue.player.unpause();
    message.reply("▶️ Music resumed.");
  }

  else if (command === "skip") {
    if (!queue) return message.reply("Nothing is playing.");

    queue.player.stop();
    message.reply("⏭️ Skipped.");
  }

  else if (command === "stop") {
    if (!queue) return message.reply("Nothing is playing.");

    queue.songs = [];
    queue.player.stop();
    message.reply("⏹️ Music stopped.");
  }

  else if (command === "queue") {
    if (!queue) return message.reply("Queue is empty.");

    const songs = queue.songs.map(
      (song, i) => `${i + 1}. ${song.title}`
    );

    message.reply(
      `🎶 **Upcoming Songs**\n${songs.join("\n") || "No upcoming songs."}`
    );
  }

  else if (command === "leave") {
    if (!queue) return message.reply("Bot is not in a voice channel.");

    queue.songs = [];
    queue.player.stop();
    queue.connection.destroy();
    queues.delete(guildId);

    message.reply("👋 Left the voice channel.");
  }
});

client.once("ready", () => {
  console.log(`${client.user.tag} is online!`);
});

if (!process.env.DISCORD_TOKEN) {
  throw new Error("DISCORD_TOKEN is missing from .env");
}

client.login(process.env.DISCORD_TOKEN);
    
