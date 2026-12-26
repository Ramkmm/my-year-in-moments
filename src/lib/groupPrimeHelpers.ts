import type { EventCategory, GroupOccasionToday } from '../types/journal';

export type MemeTemplate = {
  id: string;
  category: string;
  name: string;
  defaultTop: string;
  defaultBottom: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
};

export const MEME_TEMPLATES: MemeTemplate[] = [
  {
    id: 'birthday-orbit',
    category: 'Birthday',
    name: 'Birthday Glow',
    defaultTop: 'ANOTHER TRIP AROUND THE SUN',
    defaultBottom: 'CAKE CALORIES DO NOT COUNT TODAY!',
    bgStart: '#4c1d95',
    bgEnd: '#be185d',
    accent: '#fde68a',
  },
  {
    id: 'anniversary-toast',
    category: 'Anniversary',
    name: 'Anniversary Toast',
    defaultTop: 'STILL CHOOSING EACH OTHER',
    defaultBottom: 'CHEERS TO ANOTHER GOLDEN YEAR TOGETHER',
    bgStart: '#312e81',
    bgEnd: '#831843',
    accent: '#fbcfe8',
  },
  {
    id: 'reunion-crew',
    category: 'Reunion',
    name: 'Reunion Vibes',
    defaultTop: 'BACK LIKE WE NEVER LEFT',
    defaultBottom: 'SAME LAUGHS, EVEN BETTER STORIES',
    bgStart: '#1e293b',
    bgEnd: '#4338ca',
    accent: '#c4b5fd',
  },
  {
    id: 'travel-detour',
    category: 'Travel',
    name: 'Travel Mode',
    defaultTop: 'OUT OF OFFICE, INTO ORBIT',
    defaultBottom: 'BEST PLANS ARE THE SPONTANEOUS ONES',
    bgStart: '#0f766e',
    bgEnd: '#1d4ed8',
    accent: '#fde047',
  },
  {
    id: 'cheers-main',
    category: 'Funny / Cheers',
    name: 'Cheers Squad',
    defaultTop: 'CORE MEMORY UNLOCKED',
    defaultBottom: 'FRAME THIS ONE FOR MOMENTS365DAYS',
    bgStart: '#7c2d12',
    bgEnd: '#581c87',
    accent: '#fed7aa',
  },
];

export const MEME_REPLY_PREFIX = '[MEME:';

export type ParsedMemeReply = {
  templateId: string;
  topText: string;
  bottomText: string;
};

export function encodeMemeReply(templateId: string, topText: string, bottomText: string): string {
  const safeTop = topText.replace(/[\]|]/g, ' ').trim();
  const safeBottom = bottomText.replace(/[\]|]/g, ' ').trim();
  return `[MEME:${templateId}|${safeTop}|${safeBottom}]`;
}

export function parseMemeReply(body: string): ParsedMemeReply | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith(MEME_REPLY_PREFIX) || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(MEME_REPLY_PREFIX.length, -1);
  const parts = inner.split('|');
  if (parts.length < 3) return null;
  return {
    templateId: parts[0] || MEME_TEMPLATES[0].id,
    topText: parts[1] ?? '',
    bottomText: parts.slice(2).join(' ') ?? '',
  };
}

export function getMemeTemplateById(id: string): MemeTemplate {
  return MEME_TEMPLATES.find((t) => t.id === id) ?? MEME_TEMPLATES[0];
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, 3);
}

export async function renderMemeCardToPngFile(params: {
  templateId: string;
  topText: string;
  bottomText: string;
}): Promise<File> {
  const tpl = getMemeTemplateById(params.templateId);
  const width = 800;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize meme card canvas.');
  }

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, tpl.bgStart);
  grad.addColorStop(1, tpl.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative border & badge
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  ctx.fillStyle = tpl.accent;
  ctx.font = '700 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`✦  ${tpl.category.toUpperCase()} MOMENT  ✦`, width / 2, 66);

  const drawMemeText = (raw: string, startY: number, lineHeight: number) => {
    const text = raw.trim().toUpperCase();
    if (!text) return;
    ctx.font = '800 36px sans-serif';
    ctx.textAlign = 'center';
    const lines = wrapCanvasLines(ctx, text, width - 110);
    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(17, 12, 26, 0.88)';
      ctx.strokeText(line, width / 2, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, width / 2, y);
    });
  };

  drawMemeText(params.topText || tpl.defaultTop, 155, 44);
  drawMemeText(params.bottomText || tpl.defaultBottom, 365, 44);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '600 14px sans-serif';
  ctx.fillText('MOMENTS365DAYS · PRIME CARD', width / 2, height - 38);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Could not export meme card PNG.');
  }
  return new File([blob], `meme-${tpl.id}-${Date.now()}.png`, { type: 'image/png' });
}

export const GROUP_EMOJIS = [
  '🎉',
  '🎂',
  '🥳',
  '❤️',
  '🙏',
  '😂',
  '🔥',
  '👏',
  '🌟',
  '💐',
  '✈️',
  '🎓',
  '🏆',
  '🥂',
  '🎊',
] as const;

export type StickerBadge = {
  id: string;
  label: string;
  emoji: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
};

export const STICKER_BADGES: StickerBadge[] = [
  { id: 'happy-birthday', label: 'Happy Birthday!', emoji: '🎂', bgStart: '#be185d', bgEnd: '#7c2d12', accent: '#fde68a' },
  { id: 'congrats', label: 'Congrats!', emoji: '🎉', bgStart: '#5b21b6', bgEnd: '#1d4ed8', accent: '#fde047' },
  { id: 'miss-you', label: 'Miss You Guys', emoji: '❤️', bgStart: '#881337', bgEnd: '#4c1d95', accent: '#fbcfe8' },
  { id: 'legend', label: 'Legend!', emoji: '🏆', bgStart: '#92400e', bgEnd: '#451a03', accent: '#fef08a' },
  { id: 'family-love', label: 'Family Love', emoji: '💐', bgStart: '#9d174d', bgEnd: '#581c87', accent: '#fed7aa' },
  { id: 'trip-goals', label: 'Trip Goals', emoji: '✈️', bgStart: '#0f766e', bgEnd: '#1e3a8a', accent: '#a7f3d0' },
  { id: 'blessed', label: 'Blessed', emoji: '🙏', bgStart: '#4338ca', bgEnd: '#6b21a8', accent: '#fde68a' },
  { id: 'cheers', label: 'Cheers!', emoji: '🥂', bgStart: '#065f46', bgEnd: '#0f172a', accent: '#fde047' },
];

export const STICKER_REPLY_PREFIX = '[STICKER:';

export function encodeStickerReply(stickerId: string): string {
  return `[STICKER:${stickerId}]`;
}

export function getStickerById(id: string): StickerBadge {
  return STICKER_BADGES.find((s) => s.id === id) ?? STICKER_BADGES[0];
}

export function parseStickerReply(body: string): StickerBadge | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith(STICKER_REPLY_PREFIX) || !trimmed.endsWith(']')) return null;
  const id = trimmed.slice(STICKER_REPLY_PREFIX.length, -1).trim();
  return STICKER_BADGES.find((s) => s.id === id) ?? null;
}

export async function renderStickerCardToPngFile(sticker: StickerBadge): Promise<File> {
  const width = 640;
  const height = 340;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize sticker canvas.');
  }

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, sticker.bgStart);
  grad.addColorStop(1, sticker.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, width - 36, height - 36);

  ctx.textAlign = 'center';
  ctx.font = '72px sans-serif';
  ctx.fillText(sticker.emoji, width / 2, 140);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px sans-serif';
  ctx.fillText(sticker.label.toUpperCase(), width / 2, 224);

  ctx.fillStyle = sticker.accent;
  ctx.font = '700 13px sans-serif';
  ctx.fillText('✦  MOMENTS365DAYS STICKER  ✦', width / 2, 286);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Could not export sticker PNG.');
  }
  return new File([blob], `sticker-${sticker.id}-${Date.now()}.png`, { type: 'image/png' });
}

export type AiSuggestionDraft = {
  label: string;
  title: string;
  body: string;
};

export function generateAiSuggestions(params: {
  context: 'moment' | 'reply';
  groupName: string;
  groupCategory: EventCategory;
  keywords: string;
  occasionsToday: GroupOccasionToday[];
  momentTitle?: string;
  momentStory?: string;
}): AiSuggestionDraft[] {
  const kw = params.keywords.trim();
  const groupName = params.groupName.trim() || 'our circle';
  const occ = params.occasionsToday[0];
  const occWho = occ?.display_name || '';
  const occLabel =
    occ?.occasion_type === 'birthday'
      ? occ.occasion_label || 'Birthday'
      : occ?.occasion_type === 'marriage_anniversary'
        ? occ.occasion_label || 'Marriage Anniversary'
        : occ?.occasion_label || '';

  const categoryFlavor: Record<EventCategory, { noun: string; vibe: string }> = {
    classmates: { noun: 'classmates reunion', vibe: 'old classroom jokes and timeless friendship' },
    alumni: { noun: 'alumni chapter', vibe: 'shared campus roots and how far everyone has come' },
    family: { noun: 'family circle', vibe: 'warm kitchen conversations and staying close' },
    relatives: { noun: 'family gathering', vibe: 'generations together, good food, and blessings' },
    travel: { noun: 'group getaway', vibe: 'scenic detours, inside jokes, and golden-hour views' },
    office_event: { noun: 'team milestone', vibe: 'late pushes, shared wins, and celebrating together' },
    festival: { noun: 'festive celebration', vibe: 'lights, sweets, music, and festive warmth' },
    birthday: { noun: 'birthday celebration', vibe: 'wishes, cake, and another bright year ahead' },
    marriage: { noun: 'wedding celebration', vibe: 'togetherness, joy, and lifelong memories' },
    personal: { noun: 'circle moment', vibe: 'little everyday wins worth keeping close' },
    business: { noun: 'storefront highlight', vibe: 'new arrivals, trusted craft, and community updates' },
    other: { noun: 'special moment', vibe: 'memories that deserve a permanent spot in the album' },
  };

  const flavor = categoryFlavor[params.groupCategory] ?? categoryFlavor.personal;
  const topic = kw || (occ ? `${occWho}'s ${occLabel}` : flavor.noun);

  if (params.context === 'reply') {
    const refTitle = params.momentTitle?.trim() || 'this moment';
    return [
      {
        label: 'Warm & Heartfelt',
        title: '',
        body: occ
          ? `Happy ${occLabel}, ${occWho}! Wishing you joy, health, and the best year ahead—so glad we get to celebrate in ${groupName}!`
          : `This ${refTitle} brought back the biggest smile—${kw ? `especially ${kw}! ` : ''}Thanks for sharing this with ${groupName}.`,
      },
      {
        label: 'Short & Cheerful',
        title: '',
        body: kw
          ? `Love this! ${kw.charAt(0).toUpperCase() + kw.slice(1)} — pure ${flavor.noun} energy right here.`
          : `Core memory unlocked for ${groupName}! Frame this one immediately.`,
      },
      {
        label: 'Nostalgic / Story',
        title: '',
        body: occ
          ? `Still remembering our favorite times with ${occWho}. Here is to ${occLabel} and many more ${flavor.vibe} ahead!`
          : `Everything about "${refTitle}" captures ${flavor.vibe}. Can we do this again soon?`,
      },
    ];
  }

  if (occ && !kw) {
    return [
      {
        label: 'Celebration Spotlight',
        title:
          occ.occasion_type === 'birthday'
            ? `Happy Birthday, ${occWho}!`
            : occ.occasion_type === 'marriage_anniversary'
              ? `Happy ${occLabel}, ${occWho}!`
              : `Celebrating ${occLabel} with ${occWho}!`,
        body: `Today is ${occWho}'s ${occLabel}! Drop your favorite memory, photo, or wish right here for ${groupName} to celebrate together.`,
      },
      {
        label: 'Warm Toast',
        title: `Cheers to ${occWho} on ${occLabel}`,
        body: `Grateful for all the laughter and ${flavor.vibe} we've shared with ${occWho}. Wishing you an unforgettable year ahead!`,
      },
      {
        label: 'Memory Prompt',
        title: `Throwback for ${occWho}'s ${occLabel}`,
        body: `A special shoutout in ${groupName} today—here's to ${occWho}, good company, and making more memories worth keeping.`,
      },
    ];
  }

  return [
    {
      label: 'Editorial Story',
      title: kw ? `${kw.charAt(0).toUpperCase() + kw.slice(1)} with ${groupName}` : `Moments from our ${flavor.noun}`,
      body: `Some days just stay with you—${topic} reminded all of us in ${groupName} about ${flavor.vibe}. Adding this one to our shared vault.`,
    },
    {
      label: 'Punchy & Bright',
      title: kw ? `${kw} — one for the books` : `One for the ${groupName} album`,
      body: `Highlights from ${topic}: good people, unhurried time, and stories we will still bring up years from now.`,
    },
    {
      label: 'Question / Prompt',
      title: kw ? `Who remembers ${kw}?` : `Favorite snapshot from ${groupName}`,
      body: `Sharing ${topic} with everyone here—reply below with your favorite photo or behind-the-scenes memory from this day!`,
    },
  ];
}
