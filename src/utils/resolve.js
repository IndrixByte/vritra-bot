const USER_MENTION = /<@!?(\d{17,20})>/;
const ROLE_MENTION = /<@&(\d{17,20})>/;
const RAW_ID = /^\d{17,20}$/;

function extractId(input) {
  const mention = input.match(USER_MENTION) || input.match(ROLE_MENTION);
  if (mention) return mention[1];
  if (RAW_ID.test(input)) return input;
  return null;
}

function sortShortest(matches) {
  const display = (m) => String(m?.name ?? m?.displayName ?? m?.user?.username ?? '');
  return matches.sort((a, b) => display(a).length - display(b).length || display(a).localeCompare(display(b)));
}

function searchByName(items, query, nameOf, everyoneId) {
  const q = query.toLowerCase();
  const exact = [];
  const startsWith = [];
  const includes = [];

  for (const item of items) {
    if (everyoneId && item.id === everyoneId) continue;
    const names = [].concat(nameOf(item)).filter(Boolean);
    let bucket = null;
    for (const name of names) {
      const ln = String(name).toLowerCase();
      if (ln === q) { bucket = 'exact'; break; }
      if (bucket !== 'exact' && ln.startsWith(q)) bucket = 'startsWith';
      if (!bucket && ln.includes(q)) bucket = 'includes';
    }
    if (bucket === 'exact') exact.push(item);
    else if (bucket === 'startsWith') startsWith.push(item);
    else if (bucket === 'includes') includes.push(item);
  }

  if (exact.length) return sortShortest(exact)[0];
  if (startsWith.length) return sortShortest(startsWith)[0];
  if (includes.length) return sortShortest(includes)[0];
  return null;
}

async function resolveRole(guild, input) {
  const q = (input || '').trim();
  if (!q) return null;

  const id = extractId(q);
  if (id) {
    return guild.roles.cache.get(id) || (await guild.roles.fetch(id).catch(() => null));
  }

  const includeEveryone = q.toLowerCase() === '@everyone';
  const everyoneId = includeEveryone ? guild.id : null;

  return searchByName(guild.roles.cache.values(), q, role => role.name, everyoneId);
}

async function resolveMember(guild, input) {
  if (!input || typeof input !== 'string' || !input.trim()) return null;
  const q = input.trim();

  const idMatch = q.match(/^<@!?(\d{17,20})>$/) || q.match(/^(\d{17,20})$/);
  if (idMatch) {
    const id = idMatch[1];
    return guild.members.cache.get(id) || (await guild.members.fetch(id).catch(() => null));
  }

  const nameOf = member => [
    member.user?.username,
    member.user?.globalName,
    member.displayName,
    member.nickname,
  ].filter(Boolean);

  let found = searchByName(guild.members.cache.values(), q, nameOf);
  if (found) return found;

  try {
    const result = await guild.members.search({ query: q, limit: 10 }).catch(() => null);
    if (result?.members?.size) {
      found = searchByName(result.members.values(), q, nameOf);
      if (found) return found;
    }
  } catch {}

  try {
    const fetched = await guild.members.fetch({ query: q, limit: 10 }).catch(() => null);
    if (fetched?.size) {
      found = searchByName(fetched.values(), q, nameOf);
      if (found) return found;
    }
  } catch {}

  return null;
}

async function resolveUser(client, guild, input) {
  const q = (input || '').trim();
  if (guild) {
    const member = await resolveMember(guild, q);
    if (member) return member.user;
  }

  const idMatch = q.match(/^<@!?(\d{17,20})>$/) || q.match(/^(\d{17,20})$/);
  if (idMatch) {
    const id = idMatch[1];
    return client.users.cache?.get?.(id) || (await client.users.fetch(id).catch(() => null));
  }

  if (guild) {
    const cachedUser = client.users.cache.find(u =>
      [u.username, u.globalName].some(n => n && n.toLowerCase() === q.toLowerCase())
    );
    if (cachedUser) return cachedUser;
  }

  return null;
}

module.exports = {
  resolveRole,
  resolveMember,
  resolveUser,
};