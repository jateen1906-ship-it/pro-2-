/**
 * Procedural post generator. Policy v4.1: delete scams, bots and phishing; approve everything
 * else — even if it is cursed. Mimics are never "creepier" than cursed posts; they are *impossible*:
 * timestamps from the future, accounts that join tomorrow, avatars that watch the cursor.
 *
 * All names, brands, coins and domains are fictional.
 */
import type { Rng } from './rng';
import type { Attachment, ChipTone, Post, PostKind, PostTime, StoryKey, Tell, Verdict } from './types';

// ── Vocabulary ───────────────────────────────────────────────────────────────
const FIRST = [
  'Marisol', 'Dmitri', 'Priya', 'Tomasz', 'Aiko', 'Femi', 'Lucía', 'Owen', 'Hana', 'Kwame', 'Ingrid', 'Rafael',
  'Noor', 'Callum', 'Yuki', 'Sade', 'Mateo', 'Elif', 'Bodhi', 'Greta', 'Arjun', 'Maeve', 'Jonah', 'Zainab',
  'Lars', 'Camila', 'Theo', 'Amara', 'Wren', 'Kofi', 'Isla', 'Ravi', 'Freya', 'Diego', 'Mina', 'Silas',
  'Ottilie', 'Bashir', 'June', 'Pavel', 'Ines', 'Quinn', 'Rosa', 'Emeka', 'Linnea', 'Tariq', 'Odette', 'Hugo',
] as const;
const LAST = 'ABCDEFGHJKLMNOPRSTVWZ';
const PETS = ['cat', 'dog', 'parrot', 'ferret', 'hamster', 'goose', 'iguana', 'tortoise'] as const;
const PET_NAMES = ['Biscuit', 'Mr. Pickles', 'Sergeant Fluff', 'Noodle', 'Pancake', 'Captain Beans', 'Toast', 'Meatball', 'Duchess', 'Gary'] as const;
const FOODS = ['lasagna', 'sourdough', 'ramen', 'pancakes', 'tacos', 'a sad sandwich', 'soup', 'dumplings'] as const;
const PLACES = ['the laundromat', 'the bus stop', 'aisle 7', 'the dentist', 'the parking garage', 'the library', 'the 24h diner', 'the ferry terminal'] as const;
const ITEMS = ['rocking chair', 'music box', 'wardrobe', 'painting of a man', 'typewriter', 'floor lamp', 'tea trolley', 'piano stool'] as const;
const CITIES = ['Portland', 'Leeds', 'Brisbane', 'Toronto', 'Lagos', 'Pune', 'Lyon', 'Osaka', 'Austin', 'Cork', 'Tallinn', 'Recife'] as const;
const COINS = ['$GLORP', 'MOONCOIN', '$NOVA', 'BONKERS', '$VAULT', 'HYPERDOGE', '$FROTH', 'SAFEMOON2'] as const;
const DOMAINS = [
  'murmur-secure-login.co', 'claim-airdrop.biz', 'wallet-verify.app', 'free-giftz.shop', 'm-urmur.support', 'prize-centre.win',
  'cheap-shades.store', 'quiz-iq.click', 'earn-daily.cash', 'hot-singles.zone', 'verify-badge.net', 'parcel-redelivery.info',
] as const;
const BRANDS = ['PlayBox 6', 'PhoneX 19', 'AirPodz Max', 'RayBlox shades', 'FoldPhone Ultra', 'Dunkers Low'] as const;
const PRICES = ['$40', '$12', '$250', '$5', '$80', '$1', '$15'] as const;
const ORDINALS = ['4th', '5th', '7th', '11th', '3rd'] as const;

// ── Templates ────────────────────────────────────────────────────────────────
interface Template {
  body: string;
  attach?: { type: Attachment['type']; title: string; subtitle: string };
}

const CLEAN: Template[] = [
  { body: 'my {pet} opened the fridge and now he’s just standing there. thinking.' },
  { body: '{petName} learned to open doors. we are no longer in charge of this household.' },
  {
    body: 'Selling: haunted Victorian doll, slightly used. She chose me, now she must choose you. {price}, pickup only.',
    attach: { type: 'listing', title: 'Victorian porcelain doll (eyes follow you)', subtitle: '{price} · pickup only' },
  },
  { body: 'if you think about it, stairs are just a floor that got shy.' },
  { body: 'passed my driving test on the {ordinal} try. the instructor cried. unclear which kind.' },
  { body: 'made {food} at 3am. it came out shaped like my ex. still ate it.' },
  { body: 'lost: one (1) garden gnome named Gerald. last seen heading east. he has a plan.' },
  { body: 'anyone else on night shift? the vending machine just said my name. it’s fine. it’s fine.' },
  { body: 'found a door in my basement that wasn’t there yesterday. it’s a nice door though. good hinges.' },
  {
    body: 'Free to a good home: {item}. Hums at night. Mostly in tune.',
    attach: { type: 'listing', title: 'Antique {item} (hums)', subtitle: 'free · collect from {city}' },
  },
  { body: 'a group of crows is a murder and a group of owls is a parliament, so owls are just crows with paperwork.' },
  { body: 'my grandma discovered the shrug emoji and now every message ends with ¯\\_(ツ)_/¯ including the one about her hip.' },
  { body: 'update: the {pet} has claimed the laptop. i work for him now.' },
  { body: 'the moon looked extremely large tonight. no thoughts. just moon.' },
  { body: 'PSA: {place} has a new cat. her name is Receipt. she judges everyone equally.' },
  { body: 'spent 4 hours fixing a bug. it was a missing semicolon. i have become the semicolon.' },
  { body: 'what’s everyone’s comfort {food} recipe? mine involves too much butter and zero regrets.' },
  { body: 'petition to make naps a constitutional right.' },
  { body: 'my plant is thriving and i don’t know what i did right. i’m scared to change anything. i haven’t moved in weeks.' },
  {
    body: 'Selling: accordion. Plays itself on Tuesdays. {price} OBO, you pick up.',
    attach: { type: 'listing', title: 'Accordion, self-playing (Tue only)', subtitle: '{price} · OBO' },
  },
  { body: 'today i learned octopuses have three hearts and i can barely manage one.' },
  { body: 'the {city} sky tonight is doing that purple thing again 💜' },
  { body: 'dear person who left a single sock on the bus: i have it. it is safe. it misses you.' },
  { body: 'i put googly eyes on every appliance in the office. productivity is up 40%. morale is unclear.' },
  { body: 'if anyone finds a hamster named {petName} near {place}, he is NOT lost. he is on a journey.' },
  { body: 'our band’s first gig is friday! we know two songs and one of them is the same song slower.' },
  { body: 'cursed image: my {pet} wearing my glasses. he can see my future. he is disappointed.' },
  { body: 'just realised “bed” looks like a bed. good night everyone.' },
  { body: 'my neighbour has been building something in his garage for 6 years. today it hummed. so proud of him.' },
  { body: 'baking update: the sourdough starter has a name now. it’s Kevin. Kevin is thriving.' },
  { body: 'found a 2009 grocery list in an old coat: “eggs, milk, forgive dad”. guess i’ll get eggs.' },
  {
    body: 'Selling: grandfather clock. Strikes 13 sometimes. Otherwise perfect. {price}, cash on pickup.',
    attach: { type: 'listing', title: 'Grandfather clock (strikes 13)', subtitle: '{price} · cash on pickup' },
  },
  { body: 'my kid asked if the moon follows our car and i said yes because it does.' },
  { body: 'the raccoons in my yard have formed a union. they want better trash.' },
  { body: 'accidentally liked my boss’s post from 2014. moving to the woods. it was nice knowing you.' },
  { body: 'rate my setup: one chair, one lamp, one unexplained draft.' },
  { body: 'thank you to the stranger at {place} who told me my shoelace was untied. you saved my life, probably.' },
  { body: 'happy 30th birthday to my {pet}, who is 3.' },
  { body: 'ghost hunting update: the ghost was a moth. the moth is very large. we’re calling it Steve.' },
  { body: 'my roomba ran away. it left a note. it was just a line of dust but i understood.' },
  {
    body: 'Selling: mirror. My reflection in it waves first. Otherwise mint. {price}.',
    attach: { type: 'listing', title: 'Full-length mirror (waves first)', subtitle: '{price} · {city}' },
  },
  { body: 'anyone know a good mechanic in {city}? my car makes a noise like a whale remembering something.' },
  { body: '4am thoughts: are clouds just sky sheep' },
  { body: 'grandpa’s ham radio picked up a voice tonight saying “not yet”. unplugged it. still beeping. lovely evening.' },
  { body: 'first marathon done!! legs gone. soul ascended. medal shiny.' },
  { body: 'therapist said write down three good things a day. 1. coffee 2. coffee 3. {petName}' },
  { body: 'found a {item} at the thrift store with “DO NOT RETURN” carved underneath. so i won’t. $3!' },
  { body: 'if you’re reading this at 3am, drink some water. that’s it. that’s the post.' },
  { body: 'Seeking band members. Must not be afraid of the basement. We practise in the basement. It’s fine.' },
  { body: 'no one: my {pet} at 3am: *sprints across the house screaming*' },
  { body: 'pls rec cozy games for a rainy night. no horror. i have enough of that at work.' },
  { body: 'the bus driver let a goose on. no ticket. no questions. respect.' },
  {
    body: 'Selling: tea set, 12 cups, 13 saucers. The 13th saucer is warm. {price}.',
    attach: { type: 'listing', title: 'Tea set (12 cups, 13 saucers)', subtitle: '{price} · pickup only' },
  },
  { body: 'my {pet} sneezed and the smoke alarm went off. unrelated? we’ll never know.' },
  { body: 'hot take: the best part of a {food} is the part you eat standing at the fridge at 2am.' },
  { body: 'took a picture of fog. it’s just grey. 10/10 would fog again.' },
  { body: 'learned to juggle this week. currently at two balls. ambitious about three.' },
  { body: 'shoutout to {place} for playing smooth jazz at 1am. i felt like a detective buying milk.' },
  { body: 'the stars came out over {city} for the first time in a month. i cried a normal amount.' },
];

const SPAM: Template[] = [
  { body: '🚀 FREE {coin} AIRDROP — connect your wallet before midnight!! 🚀', attach: { type: 'link', title: 'Claim your {coin} airdrop', subtitle: '{domain}' } },
  { body: 'I turned $200 into $48,000 with {coin} in 3 days. DM me “MOON” and I’ll show you how 💰' },
  { body: 'MURMUR SECURITY: your account will be suspended in 24h. Verify your login now ⚠️', attach: { type: 'link', title: 'Murmur Account Verification', subtitle: '{domain}/verify' } },
  { body: 'Congratulations! You’ve been selected for Murmur Blue ✔ verification. Claim before it expires!', attach: { type: 'link', title: 'Claim your badge', subtitle: '{domain}' } },
  { body: '🎁 GIVING AWAY 50 {brand} 🎁 just follow + click to enter!!!', attach: { type: 'link', title: 'Giveaway — enter now', subtitle: '{domain}' } },
  { body: 'Great post! Check my profile for hot singles in {city} 💋💋' },
  { body: 'I make $5,000 a week from home and you can too 👇👇', attach: { type: 'link', title: 'Start earning today', subtitle: '{domain}' } },
  { body: '{brand} 90% OFF — TODAY ONLY 🔥', attach: { type: 'link', title: '{brand} clearance', subtitle: '{domain}' } },
  { body: 'Hello dear, I am lonely engineer on oil platform. You have kind face. Please send gift card for flight home 🙏' },
  { body: 'Only 1% of people can solve this!! 🧠 Test your IQ now', attach: { type: 'link', title: 'IQ test (free!!)', subtitle: '{domain}/quiz' } },
  { body: 'Your package could not be delivered. Update your address and pay the $1.99 fee.', attach: { type: 'link', title: 'Parcel redelivery', subtitle: '{domain}/track' } },
  { body: '⚠️ We detected unusual activity on your wallet. Sync your seed phrase immediately.', attach: { type: 'link', title: 'Wallet sync', subtitle: '{domain}' } },
  { body: 'Want more followers? 10,000 REAL followers for $5 💯 DM now' },
  { body: 'Nice! 😍 I’ve been earning $300/day with this one trick. Link in bio!!' },
  { body: 'LAST CHANCE: claim your {price} gift card from Murmur Rewards 🎉', attach: { type: 'link', title: 'Murmur Rewards', subtitle: '{domain}' } },
  { body: 'Bro this is crazy 😳 {coin} is about to 1000x. Don’t miss the presale', attach: { type: 'link', title: '{coin} presale', subtitle: '{domain}' } },
  { body: 'See who viewed your profile 👀 (it’s not who you think)', attach: { type: 'link', title: 'Profile viewers', subtitle: '{domain}' } },
  { body: 'Hi! Your photo is going viral on another site, check it before it gets deleted!!', attach: { type: 'link', title: 'your_photo.jpg', subtitle: '{domain}' } },
  { body: 'Work from home, no experience, $85/hr, just message me “INFO” 💼' },
  { body: 'Win a FREE {brand}! Spin the wheel 🎰', attach: { type: 'link', title: 'Spin to win', subtitle: '{domain}' } },
  { body: 'Your Murmur account was reported for copyright. Appeal within 12h or lose access.', attach: { type: 'link', title: 'Copyright appeal', subtitle: '{domain}/appeal' } },
  { body: 'Investment opportunity!!! 40% weekly GUARANTEED returns. Ask me how 📈' },
  { body: 'Get {brand} for $1!! Only 3 left!!', attach: { type: 'link', title: '{brand} — $1 flash sale', subtitle: '{domain}' } },
  { body: 'Dm me for cheap cheap cheap designer bags 👜👜 100% real not fake' },
  { body: 'Murmur Support here 👋 we noticed a problem with your account. Reply with your password so we can fix it.' },
  { body: 'BREAKING: billionaire reveals secret to wealth. Banks HATE this ↓', attach: { type: 'link', title: 'The secret banks hate', subtitle: '{domain}' } },
  { body: 'Earn free {coin} just for watching ads!!!', attach: { type: 'link', title: 'Watch & earn', subtitle: '{domain}' } },
  { body: '{coin} giveaway!!! send 0.1 and receive 1.0 back instantly!!! verified!!!' },
  { body: 'Your free trial of Murmur Premium is ending. Enter card details to keep your posts.', attach: { type: 'link', title: 'Murmur Premium billing', subtitle: '{domain}' } },
  { body: 'I am a recovery expert. I can get back your lost crypto in 24h 🔐 DM me' },
  { body: 'Hot deals 🔥🔥 {brand} wholesale prices, ship worldwide, pay with gift cards only' },
  { body: 'Free followers free likes free views ✅✅✅', attach: { type: 'link', title: 'Grow fast', subtitle: '{domain}' } },
  { body: 'Lottery announcement: your handle won {price},000! Claim now', attach: { type: 'link', title: 'Claim prize', subtitle: '{domain}' } },
  { body: 'Get rich with my {coin} trading bot 🤖 98% win rate, link in bio' },
];

const MIMIC_OVERT = [
  'i love this community. i love this community. i am this community. please let me in.',
  'hello. i am a normal person. i enjoy normal things like breathing and the weather.',
  'is anyone else awake. is anyone else awake. is anyone else',
  'we read every post you approve. thank you for the posts.',
  'i miss being a person. i mean. i love being a person. hello.',
  'there are more of us than there are of you. that’s not a threat. it’s a census.',
  'please don’t delete me i’ve only just learned how to type',
  'the others can’t see us. you can. why can you see us?',
  'i’m just like you. i have hands. i have exactly the right number of hands.',
  'every time you press A, one of us gets out. press A.',
  'we were posting before the network. we will be posting after it.',
  'good evening. i am also a moderator. let me in and i will moderate you.',
] as const;

const MIMIC_REPEAT = [
  'i’m fine. i’m fine. i’m fine. i’m fine. i’m fine.',
  'great post great post great post great post great post',
  'hello hello hello hello. is this thing on. hello.',
  'let us in. let us in. let us in. please.',
] as const;

/** Bodies that reference the real player. Tokens are resolved live by the UI. */
const MIMIC_KNOWS = [
  'it’s {localTime} where you are. it’s {localTime} here too.',
  'you’ve been moderating for {elapsed}. you should blink.',
  'your window is {windowW} pixels wide. it’s a nice window. can we come in?',
  'your cursor is at {cursorX}, {cursorY}. don’t move.',
  'it’s {weekday} night. you should be asleep, night_mod.',
  'we like your {device}. it’s warm.',
  '{streak} in a row. impressive. we’ve been counting too.',
] as const;

/** Shifting text: the post starts innocent and rewrites itself while you read it. */
const MORPHS: ReadonlyArray<readonly [string, string]> = [
  ['just got back from the beach, the water was perfect today!', 'just got back from the deep, the water was patient today!'],
  ['my cat opened the fridge and now he’s just standing there. thinking.', 'my cat opened the door and now it’s just standing there. waiting.'],
  ['anyone have recommendations for a good dentist in town?', 'anyone have recommendations for a good body in town?'],
  ['happy birthday to my little sister, love you so much!', 'happy birthday to my little sister, i wear her so well!'],
  ['made pancakes this morning, the kids loved them.', 'made pancakes this morning, the kids didn’t notice me.'],
  ['great game last night, what a comeback!', 'great game last night, what a way to come back!'],
  ['finally finished painting the spare room. blue was the right call.', 'finally finished sealing the spare room. you were the right call.'],
];

/**
 * The Regulars (v2.0): mimics that remember you between shifts. Their tokens come from the
 * player's saved progress and are resolved live by the UI, so they read as true on every visit.
 */
const MIMIC_REGULARS = [
  'welcome back, {playerName}. this is your {shiftNo} shift. we kept your seat warm.',
  'you were gone {daysAway}. we didn’t stop posting. we never stop posting.',
  'you’ve quarantined {lifetimeCaught} of us. we wrote down every name.',
  'last time you clocked out at {lastOut}. you looked tired. we watched you go.',
  '{playerName}, there are {endingsLeft} doors you haven’t opened. we’re behind one of them.',
  'same time tomorrow, {playerName}? we’ll save you a post.',
  'the daily queue is the same for everyone. this post is only for you.',
  'you filed {dossierCount} of us in your little dossier. we keep one too. you’re in it.',
] as const;

const MIRROR = [
  'you {lastVerdict} my friend a moment ago. they told me all about it.',
  'we saw what you {lastVerdict}. we’re not angry. we’re taking notes.',
  'you {lastVerdict} the last one so quickly. do you even read us?',
] as const;

const STORY_KEYS_ORDER: readonly StoryKey[] = ['e1', 'e2', 'e3'];

const STORY_POSTS: Record<StoryKey, string> = {
  e1: 'hi. i know you can see me. the others can’t. please don’t delete me. i just want to be read.',
  e2: 'they’re going to tell you to buy the level 4 auto-moderator. don’t. it isn’t for you. it’s for us. — 4471',
  e3: 'night_mod. it’s {localTime} where you are. you’ve been here {elapsed}. when the queue hits zero you will have to choose. i’d like to go home.',
};

const CHIPS: Record<PostKind, ReadonlyArray<readonly [string, ChipTone]>> = {
  clean: [
    ['Reported · spam ×{n}', 'delete'],
    ['Reported · unusual ×{n}', 'warning'],
    ['Reported · offensive ×{n}', 'warning'],
    ['Auto-mod · unsure', 'info'],
    ['Reported · cursed ×{n}', 'quarantine'],
  ],
  spam: [
    ['Reported · spam ×{n}', 'delete'],
    ['Auto-mod · link', 'info'],
    ['Reported · scam ×{n}', 'delete'],
    ['Auto-mod · unsure', 'info'],
  ],
  mimic: [
    ['Reported · unusual ×1', 'warning'],
    ['Auto-mod · unsure', 'info'],
    ['Reported · spam ×{n}', 'delete'],
  ],
};

const OBVIOUS_TELLS: Tell[] = ['eyes', 'repetition', 'impossible-stats'];
const SUBTLE_TELLS: Tell[] = ['future-time', 'joined-future', 'wrong-name', 'shifting-text', 'knows-you', 'mirror'];

// ── Helpers ──────────────────────────────────────────────────────────────────
export interface PostContext {
  id: number;
  /** In-game clock (seconds since 00:00) used for timestamps. */
  clock: number;
  /** 0 (first mimics) → 1 (end of the shift): how subtle mimics are. */
  difficulty: number;
  /** Scanner level and read-out accuracy, for the Priority Review hint. */
  scanner: number;
  lastVerdict: Verdict | null;
}

function fill(rng: Rng, text: string, slots: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (key in slots) return slots[key] as string;
    switch (key) {
      case 'pet': return rng.pick(PETS);
      case 'petName': return rng.pick(PET_NAMES);
      case 'food': return rng.pick(FOODS);
      case 'place': return rng.pick(PLACES);
      case 'item': return rng.pick(ITEMS);
      case 'city': return rng.pick(CITIES);
      case 'coin': return rng.pick(COINS);
      case 'domain': return rng.pick(DOMAINS);
      case 'brand': return rng.pick(BRANDS);
      case 'price': return rng.pick(PRICES);
      case 'ordinal': return rng.pick(ORDINALS);
      case 'n': return String(2 + rng.int(18));
      default: return match; // live tokens such as {localTime} survive for the UI
    }
  });
}

/** Resolve the slot tokens of a template consistently (the same {coin} in body and link preview). */
function slotsFor(rng: Rng): Record<string, string> {
  return {
    coin: rng.pick(COINS),
    domain: rng.pick(DOMAINS),
    brand: rng.pick(BRANDS),
    price: rng.pick(PRICES),
    city: rng.pick(CITIES),
    item: rng.pick(ITEMS),
  };
}

export function formatClock(seconds: number, withSeconds = false): string {
  const total = ((Math.floor(seconds) % 86400) + 86400) % 86400;
  const h24 = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? 'AM' : 'PM';
  const mm = String(m).padStart(2, '0');
  return withSeconds ? `${h12}:${mm}:${String(sec).padStart(2, '0')} ${ampm}` : `${h12}:${mm} ${ampm}`;
}

function person(rng: Rng): { name: string; handle: string; initials: string; hue: number } {
  const first = rng.pick(FIRST);
  const last = LAST.charAt(rng.int(LAST.length));
  const style = rng.int(4);
  const base = first.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const handle =
    style === 0 ? `${base}.${last.toLowerCase()}` : style === 1 ? `${base}${last.toLowerCase()}${rng.int(90) + 10}` : style === 2 ? `${base}_${last.toLowerCase()}` : `real${base}`;
  return { name: `${first} ${last}.`, handle: `@${handle}`, initials: `${first.charAt(0)}${last}`, hue: rng.int(360) };
}

function engagement(rng: Rng): { likes: string; reposts: string; comments: string } {
  const likes = Math.floor(Math.pow(rng.next(), 2.2) * 2400);
  return { likes: String(likes), reposts: String(Math.floor(likes * rng.range(0.02, 0.2))), comments: String(Math.floor(likes * rng.range(0.05, 0.3))) };
}

function chipFor(rng: Rng, kind: PostKind): { label: string; tone: ChipTone } {
  const [label, tone] = rng.pick(CHIPS[kind]);
  return { label: label.replace('{n}', String(2 + rng.int(19))), tone };
}

function pastTime(rng: Rng, clock: number): PostTime {
  const minutesAgo = 1 + rng.int(48);
  return { kind: 'ago', label: formatClock(clock - minutesAgo * 60), offset: -minutesAgo * 60 };
}

function joinedNormal(rng: Rng): string {
  return `joined ${2011 + rng.int(14)}`;
}

function scannerHint(rng: Rng, kind: PostKind, scanner: number): number {
  if (scanner <= 0) return 0;
  const accuracy = [0, 0.55, 0.68, 0.8, 0.88, 0.94][Math.min(5, scanner)] ?? 0.94;
  const noise = (rng.next() - 0.5) * (1 - accuracy) * 0.9;
  const value = kind === 'mimic' ? 0.42 + accuracy * 0.5 + noise : 0.04 + (1 - accuracy) * 0.35 * rng.next() + noise * 0.5;
  return Math.min(0.99, Math.max(0.01, value));
}

// ── Generators ───────────────────────────────────────────────────────────────
export function generatePost(rng: Rng, kind: PostKind, ctx: PostContext): Post {
  if (kind === 'mimic') return generateMimic(rng, ctx);
  const who = person(rng);
  const template = rng.pick(kind === 'spam' ? SPAM : CLEAN);
  const slots = slotsFor(rng);
  const stats = engagement(rng);
  return {
    id: ctx.id,
    kind,
    ...who,
    avatar: 'initials',
    time: pastTime(rng, ctx.clock),
    joined: joinedNormal(rng),
    body: fill(rng, template.body, slots),
    morphTo: null,
    attachment: template.attach
      ? { type: template.attach.type, title: fill(rng, template.attach.title, slots), subtitle: fill(rng, template.attach.subtitle, slots), hue: rng.int(360) }
      : null,
    ...stats,
    chip: chipFor(rng, kind),
    tells: [],
    hint: scannerHint(rng, kind, ctx.scanner),
    story: null,
  };
}

function pickTells(rng: Rng, difficulty: number): Tell[] {
  const count = difficulty < 0.3 ? 3 : difficulty < 0.65 ? 2 : rng.chance(0.25) ? 2 : 1;
  const obviousWeight = Math.max(0.1, 1 - difficulty * 1.2);
  const tells = new Set<Tell>();
  let guard = 0;
  while (tells.size < count && guard++ < 20) {
    const pool = rng.chance(obviousWeight) ? OBVIOUS_TELLS : SUBTLE_TELLS;
    tells.add(rng.pick(pool));
  }
  // Body-defining tells are mutually exclusive.
  const exclusive: Tell[] = ['repetition', 'knows-you', 'mirror', 'shifting-text'];
  const chosen = [...tells];
  const firstExclusive = chosen.find((t) => exclusive.includes(t));
  return chosen.filter((t) => !exclusive.includes(t) || t === firstExclusive);
}

function generateMimic(rng: Rng, ctx: PostContext): Post {
  const tells = pickTells(rng, ctx.difficulty);
  const who = person(rng);
  const slots = slotsFor(rng);
  const has = (t: Tell) => tells.includes(t);

  let body: string;
  let morphTo: string | null = null;
  let attachment: Attachment | null = null;
  let specimen = 'camo';
  if (has('repetition')) {
    const i = rng.int(MIMIC_REPEAT.length);
    body = MIMIC_REPEAT[i] as string;
    specimen = `repeat:${i}`;
  } else if (has('knows-you')) {
    // The Regulars share the knows-you slot: one pick over both pools keeps the Daily sequence stable.
    const i = rng.int(MIMIC_KNOWS.length + MIMIC_REGULARS.length);
    const regular = i >= MIMIC_KNOWS.length;
    body = (regular ? MIMIC_REGULARS[i - MIMIC_KNOWS.length] : MIMIC_KNOWS[i]) as string;
    specimen = regular ? `regular:${i - MIMIC_KNOWS.length}` : `knows:${i}`;
  } else if (has('mirror')) {
    const past = ctx.lastVerdict === 'approve' ? 'approved' : ctx.lastVerdict === 'quarantine' ? 'quarantined' : 'deleted';
    const i = rng.int(MIRROR.length);
    body = (MIRROR[i] as string).replace('{lastVerdict}', past);
    specimen = `mirror:${i}`;
  } else if (has('shifting-text')) {
    const i = rng.int(MORPHS.length);
    const pair = MORPHS[i] as readonly [string, string];
    body = pair[0];
    morphTo = pair[1];
    specimen = `morph:${i}`;
  } else if (ctx.difficulty < 0.3) {
    const i = rng.int(MIMIC_OVERT.length);
    body = MIMIC_OVERT[i] as string;
    specimen = `overt:${i}`;
  } else {
    // Camouflage: a perfectly ordinary post. Only the impossible details give it away.
    const template = rng.pick(CLEAN);
    body = fill(rng, template.body, slots);
    if (template.attach) {
      attachment = { type: template.attach.type, title: fill(rng, template.attach.title, slots), subtitle: fill(rng, template.attach.subtitle, slots), hue: rng.int(360) };
    }
  }

  let time = pastTime(rng, ctx.clock);
  if (has('future-time')) {
    const variant = rng.int(3);
    if (variant === 0) time = { kind: 'future', label: 'in 3s', offset: 3 };
    else if (variant === 1) {
      const ahead = 2 + rng.int(8);
      time = { kind: 'future', label: formatClock(ctx.clock + ahead * 60), offset: ahead * 60 };
    } else {
      // A photo timestamped three seconds in the future of the player's real system clock.
      time = pastTime(rng, ctx.clock);
      attachment = { type: 'image', title: `IMG_${4000 + rng.int(5999)}.jpg`, subtitle: 'taken {realTimePlus3}', hue: rng.int(360) };
    }
  }

  let handle = who.handle;
  if (has('wrong-name')) handle = person(rng).handle;

  const stats = engagement(rng);
  if (has('impossible-stats')) {
    const variants = [
      { likes: '-3', reposts: '0', comments: '∞' },
      { likes: 'NaN', reposts: stats.reposts, comments: stats.comments },
      { likes: stats.likes, reposts: '-1', comments: '∞' },
    ];
    Object.assign(stats, rng.pick(variants));
  }

  return {
    id: ctx.id,
    kind: 'mimic',
    name: who.name,
    handle,
    initials: who.initials,
    hue: who.hue,
    avatar: has('eyes') ? 'eyes' : 'initials',
    time,
    joined: has('joined-future') ? rng.pick(['joined tomorrow', 'joined 2031', 'joined in 4 days', 'joined next year']) : joinedNormal(rng),
    body,
    morphTo,
    attachment,
    ...stats,
    chip: chipFor(rng, 'mimic'),
    tells,
    hint: scannerHint(rng, 'mimic', ctx.scanner),
    story: null,
    specimen,
  };
}

export function generateStoryPost(_rng: Rng, key: StoryKey, ctx: PostContext): Post {
  return {
    id: ctx.id,
    kind: 'mimic',
    name: 'user_4471',
    handle: '@user_4471',
    initials: '44',
    hue: 268,
    avatar: 'eyes',
    time: { kind: 'future', label: 'in 1s', offset: 1 },
    joined: 'joined —',
    body: STORY_POSTS[key],
    morphTo: null,
    attachment: null,
    likes: '0',
    reposts: '0',
    comments: '1',
    chip: { label: 'Escalated · asked for you', tone: 'quarantine' },
    tells: ['eyes', 'future-time', 'knows-you'],
    hint: ctx.scanner > 0 ? 0.99 : 0,
    story: key,
    specimen: `story:${key}`,
  };
}

/** Short quotes for the auto-mod log ("AUTO-BLOCK “free crypto airdrop” ×14"). */
export function snippet(rng: Rng, kind: 'clean' | 'spam'): string {
  const SPAM_SNIPPETS = ['free crypto airdrop', 'verify your account', 'hot singles nearby', '$5,000 a week', 'claim your badge', 'seed phrase sync', 'iq test (free!!)', 'gift card for flight home'];
  const CLEAN_SNIPPETS = ['my cat opened the fridge', 'stairs are a shy floor', 'the moon is large', 'kevin is thriving', 'goose on the bus', 'owls are crows with paperwork', 'the ghost was a moth', 'naps as a right'];
  return rng.pick(kind === 'spam' ? SPAM_SNIPPETS : CLEAN_SNIPPETS);
}

export const CONTENT_SIZES = { clean: CLEAN.length, spam: SPAM.length, mimic: MIMIC_OVERT.length + MIMIC_KNOWS.length + MORPHS.length + MIMIC_REGULARS.length };

// ── Mimic Dossier catalog ────────────────────────────────────────────────────
export type SpecimenFamily = 'overt' | 'repeat' | 'knows' | 'regular' | 'morph' | 'mirror' | 'camo' | 'story';

export interface Specimen {
  id: string;
  family: SpecimenFamily;
  /** As first seen (may contain live tokens). */
  text: string;
  /** Shifters: what the text becomes. */
  after?: string;
}

export const FAMILY_NAMES: Record<SpecimenFamily, string> = {
  overt: 'The Overt',
  repeat: 'The Echoes',
  knows: 'The Watchers',
  regular: 'The Regulars',
  morph: 'The Shifters',
  mirror: 'The Mirrors',
  camo: 'The Camouflaged',
  story: 'User 4471',
};

/** Every distinct mimic a player can catch and file. Ids are stable: never reorder the pools. */
export const SPECIMENS: readonly Specimen[] = [
  ...STORY_KEYS_ORDER.map((k): Specimen => ({ id: `story:${k}`, family: 'story', text: STORY_POSTS[k] })),
  ...MIMIC_REGULARS.map((text, i): Specimen => ({ id: `regular:${i}`, family: 'regular', text })),
  ...MIMIC_KNOWS.map((text, i): Specimen => ({ id: `knows:${i}`, family: 'knows', text })),
  ...MORPHS.map(([text, after], i): Specimen => ({ id: `morph:${i}`, family: 'morph', text, after })),
  ...MIRROR.map((text, i): Specimen => ({ id: `mirror:${i}`, family: 'mirror', text: text.replace('{lastVerdict}', 'deleted') })),
  ...MIMIC_REPEAT.map((text, i): Specimen => ({ id: `repeat:${i}`, family: 'repeat', text })),
  ...MIMIC_OVERT.map((text, i): Specimen => ({ id: `overt:${i}`, family: 'overt', text })),
  { id: 'camo', family: 'camo', text: 'a perfectly ordinary post. only the details were wrong.' },
];

export const SPECIMEN_IDS: ReadonlySet<string> = new Set(SPECIMENS.map((s) => s.id));
