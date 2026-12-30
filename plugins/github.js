/**
 * plugins/github.js
 * !github <user> | !github <user/repo>
 * !npm <paquete>
 */
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function ghFetch(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "EsdeathBot",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`GitHub HTTP ${res.status}: ${t.slice(0, 120)}`);
  }
  return res.json();
}

module.exports = {
  name: ["github", "gh", "npm", "npmjs"],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command } = ctx;
    const q = args.join(" ").trim();

    // ── NPM ──────────────────────────────────────────────
    if (command === "npm" || command === "npmjs") {
      if (!q) {
        await reply({ text: `❄ Uso: *${usedPrefix}npm express*` });
        return;
      }
      await react("📦");
      try {
        const res = await fetch(
          `https://registry.npmjs.org/${encodeURIComponent(q)}`,
          {
            headers: { Accept: "application/json", "User-Agent": BROWSER_UA },
            signal: AbortSignal.timeout(12000),
          }
        );
        if (!res.ok) throw new Error(`npm HTTP ${res.status}`);
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        const latest = data["dist-tags"]?.latest;
        const ver = latest ? data.versions?.[latest] : null;
        const desc = data.description || ver?.description || "—";
        const author =
          typeof data.author === "string"
            ? data.author
            : data.author?.name || ver?.author?.name || "—";
        const license = data.license || ver?.license || "—";
        const home = data.homepage || ver?.homepage || "";
        const repo =
          typeof data.repository === "string"
            ? data.repository
            : data.repository?.url || "";
        const weekly = data.downloads || null;

        let text =
          `📦 *${data.name || q}*${latest ? `  v${latest}` : ""}\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `📝 ${desc}\n` +
          `👤 ${author}\n` +
          `📄 Licencia: ${license}\n`;
        if (home) text += `🔗 ${home}\n`;
        if (repo) text += `📚 ${repo.replace(/^git\+/, "").replace(/\.git$/, "")}\n`;
        text += `\nhttps://www.npmjs.com/package/${encodeURIComponent(data.name || q)}`;

        await reply({ text });
      } catch (e) {
        await reply({
          text: `❄ No encontré el paquete *${q}*.\n_${String(e.message).slice(0, 150)}_`,
        });
      }
      return;
    }

    // ── GitHub ───────────────────────────────────────────
    if (!q) {
      await reply({
        text:
          `❄ *GitHub*\n\n` +
          `• *${usedPrefix}github torvalds* — perfil\n` +
          `• *${usedPrefix}github WhiskeySockets/Baileys* — repositorio`,
      });
      return;
    }

    await react("🐙");
    try {
      if (q.includes("/")) {
        const [owner, repo] = q.replace(/^https?:\/\/github\.com\//i, "").split("/");
        const data = await ghFetch(`/repos/${owner}/${repo}`);
        const text =
          `🐙 *${data.full_name}*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `📝 ${data.description || "Sin descripción"}\n` +
          `⭐ ${data.stargazers_count?.toLocaleString?.() || data.stargazers_count}  ·  🍴 ${data.forks_count}  ·  👀 ${data.watchers_count}\n` +
          `💻 ${data.language || "—"}\n` +
          `📄 ${data.license?.spdx_id || data.license?.name || "—"}\n` +
          `📅 Creado: ${data.created_at?.slice(0, 10) || "—"}\n` +
          `🔄 Update: ${data.updated_at?.slice(0, 10) || "—"}\n` +
          `\n🔗 ${data.html_url}`;
        await reply({ text });
      } else {
        const user = q.replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "");
        const data = await ghFetch(`/users/${user}`);
        const text =
          `🐙 *${data.login}*${data.name ? ` (${data.name})` : ""}\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `${data.bio ? `📝 ${data.bio}\n` : ""}` +
          `📦 Repos: ${data.public_repos}  ·  👥 ${data.followers} followers\n` +
          `${data.company ? `🏢 ${data.company}\n` : ""}` +
          `${data.location ? `📍 ${data.location}\n` : ""}` +
          `${data.blog ? `🔗 ${data.blog}\n` : ""}` +
          `\n${data.html_url}`;
        if (data.avatar_url) {
          await reply({ image: { url: data.avatar_url }, caption: text });
        } else {
          await reply({ text });
        }
      }
    } catch (e) {
      await reply({
        text: `❄ No encontré *${q}* en GitHub.\n_${String(e.message).slice(0, 150)}_`,
      });
    }
  },
};
