import {
  normalizeEventCategory,
  pad2,
  type ChapterAttachment,
  type Moment,
  type MomentScope,
  type Stat,
  type Story,
} from '../types/journal';

export const STORAGE_KEY = 'my-2026-wrapped';
export const DB_NAME = 'my-2026-wrapped-photos';
const PHOTO_STORE = 'photos';

export const DEMO_STORY: Story = {
  name: 'Maya Lin',
  year: '2026',
  scope: 'yearly',
  tagline: 'A year of quiet mornings, coastal detours, long tables, and late-night breakthroughs.',
  stats: [
    { value: '18', label: 'sunrises caught early', icon: '✳' },
    { value: '4', label: 'coastal towns explored', icon: '⌁' },
    { value: '365', label: 'days in my own orbit', icon: '♡' },
    { value: '42', label: 'film frames developed', icon: '✧' },
  ],
  moments: [
    {
      id: 'demo-1',
      month: '01',
      date: '2026-01-14',
      title: 'Quiet mornings at Cornerstone',
      type: 'PERSONAL',
      category: 'personal',
      scope: 'yearly',
      description:
        'January began with an empty linen notebook, stoneware coffee by a sunlit window, and a promise to move at a steadier pace.',
      image: '/moments/demo-1.jpg',
      color: 'coral',
    },
    {
      id: 'demo-2',
      month: '02',
      date: '2026-04-19',
      title: 'Dusk above the cliffs',
      type: 'TRAVEL',
      category: 'travel',
      scope: 'yearly',
      description:
        'A spontaneous spring train down the coast, salty wind on the stone terrace, and the horizon glowing amber before nightfall.',
      image: '/moments/demo-2.jpg',
      color: 'blue',
    },
    {
      id: 'demo-3',
      month: '03',
      date: '2026-07-26',
      title: 'Supper under string lights',
      type: 'PERSONAL',
      category: 'personal',
      scope: 'yearly',
      description:
        'Wildflowers in glass jars, warm bread passed across the wooden table, and six hours of unhurried laughter in the garden.',
      image: '/moments/demo-3.jpg',
      color: 'gold',
    },
    {
      id: 'demo-4',
      month: '04',
      date: '2026-10-08',
      title: 'After hours, in orbit',
      type: 'OTHER',
      category: 'other',
      scope: 'yearly',
      description:
        'Midnight ink sketches under the brass lamp, city lights blurred past the windowpane, and the night the big project finally clicked.',
      image: '/moments/demo-4.jpg',
      color: 'purple',
    },
  ],
};

export function createBlankStory(scope: MomentScope = 'yearly'): Story {
  return {
    name: 'Your name',
    year: '2026',
    scope,
    tagline: 'Your year, in your own words. Open the editor to add your first chapter and photos.',
    stats: [
      { value: '0', label: 'chapters captured', icon: '✳' },
      { value: '0', label: 'places visited', icon: '⌁' },
      { value: '365', label: 'days of showing up', icon: '♡' },
      { value: '0', label: 'moments kept', icon: '✧' },
    ],
    moments: [],
  };
}

export function createEmptyChapter(index: number, scope: MomentScope = 'yearly'): Moment {
  const colors = ['coral', 'blue', 'gold', 'purple'];
  const monthNum = String((index % 12) + 1).padStart(2, '0');
  return {
    id: crypto.randomUUID(),
    month: pad2(index + 1),
    date: `2026-${monthNum}-01`,
    title: 'New chapter',
    type: 'PERSONAL',
    category: 'personal',
    scope,
    locationName: '',
    description: '',
    image: '',
    color: colors[index % colors.length],
    isNew: true,
  };
}

export function sanitizeImageRef(image: string): string {
  if (image.startsWith('blob:') || image.startsWith('data:') || image.startsWith('http')) {
    return '';
  }
  return image;
}

export function normalizeMoments(moments: Moment[]): Moment[] {
  return moments.map((item, idx) => {
    const cleanAttachments = Array.isArray(item.attachments)
      ? item.attachments
          .map((att, attIdx) => ({
            ...att,
            storagePath: sanitizeImageRef(att.storagePath),
            sortOrder: attIdx,
          }))
          .filter((att) => Boolean(att.storagePath))
      : undefined;
    return {
      ...item,
      id: item.id || `chapter-${idx}-${item.title}`,
      month: pad2(idx + 1),
      category: item.category ?? normalizeEventCategory(item.type),
      scope: item.scope ?? 'yearly',
      image: sanitizeImageRef(item.image),
      attachments: cleanAttachments && cleanAttachments.length > 0 ? cleanAttachments : undefined,
    };
  });
}

export function isLocalUploadedPhotoId(imageRef: string): boolean {
  return (
    Boolean(imageRef) &&
    !imageRef.startsWith('/') &&
    !imageRef.startsWith('./') &&
    !imageRef.includes('/')
  );
}

export function isStaticDemoImage(imageRef: string): boolean {
  return imageRef.startsWith('/') || imageRef.startsWith('./');
}

export function resolveImageUrl(imageRef: string, photoUrls: Record<string, string>): string {
  if (!imageRef) return '';
  if (photoUrls[imageRef]) return photoUrls[imageRef];
  if (isStaticDemoImage(imageRef)) return imageRef;
  return '';
}

export function openPhotoDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this browser context.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(PHOTO_STORE)) {
        request.result.createObjectStore(PHOTO_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open photo database.'));
    request.onblocked = () => reject(new Error('Photo database is blocked by another tab.'));
  });
}

export async function readPhotoBlob(db: IDBDatabase, id: string): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, 'readonly');
    const get = tx.objectStore(PHOTO_STORE).get(id);
    let result: unknown = null;
    get.onsuccess = () => {
      result = get.result;
    };
    get.onerror = () => reject(get.error ?? new Error('Failed to read saved photograph.'));
    tx.oncomplete = () => resolve(result instanceof Blob ? result : null);
    tx.onerror = () => reject(tx.error ?? new Error('Failed to verify saved photograph.'));
    tx.onabort = () => reject(tx.error ?? new Error('Photo verification transaction was aborted.'));
  });
}

export async function getLocalPhotoBlobs(): Promise<Record<string, Blob>> {
  const db = await openPhotoDb();
  try {
    return await new Promise<Record<string, Blob>>((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readonly');
      const store = tx.objectStore(PHOTO_STORE);
      const blobs: Record<string, Blob> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && cursor.value instanceof Blob && cursor.value.size > 0) {
            blobs[cursor.key] = cursor.value;
          }
          cursor.continue();
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error ?? new Error('Failed to read local photographs.'));
      tx.oncomplete = () => resolve(blobs);
      tx.onerror = () => reject(tx.error ?? new Error('Photo retrieval transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('Photo retrieval transaction was aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function saveLocalPhoto(id: string, file: Blob): Promise<void> {
  const buffer = await file.arrayBuffer();
  const blob = new Blob([buffer], { type: file.type || 'application/octet-stream' });
  const db = await openPhotoDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite');
      tx.objectStore(PHOTO_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store photograph in IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Photograph storage was aborted (storage quota may be full).'));
    });

    const verified = await readPhotoBlob(db, id);
    if (!verified || verified.size === 0) {
      throw new Error('Photograph write could not be verified in browser storage.');
    }
  } finally {
    db.close();
  }
}

export async function verifyLocalPhotosInDb(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const db = await openPhotoDb();
  try {
    const missing: string[] = [];
    for (const id of ids) {
      const blob = await readPhotoBlob(db, id);
      if (!blob || blob.size === 0) {
        missing.push(id);
      }
    }
    return missing;
  } finally {
    db.close();
  }
}

export async function removeLocalPhoto(id: string): Promise<void> {
  if (!isLocalUploadedPhotoId(id)) return;
  const db = await openPhotoDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite');
      tx.objectStore(PHOTO_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete photograph from IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Photograph deletion was aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function loadLocalPhotos(): Promise<Record<string, string>> {
  const blobs = await getLocalPhotoBlobs();
  const urls: Record<string, string> = {};
  for (const [key, blob] of Object.entries(blobs)) {
    urls[key] = URL.createObjectURL(blob);
  }
  return urls;
}

export async function clearAllLocalStorageAndPhotos(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  try {
    const db = await openPhotoDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PHOTO_STORE, 'readwrite');
        tx.objectStore(PHOTO_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    /* ignore if IndexedDB missing */
  }
}

export function parseSavedStory(raw: string | null): Story | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as Record<string, unknown>;
    if (!Array.isArray(candidate.moments)) return null;

    const fallbackStats = createBlankStory().stats;
    const parsedStats: Stat[] =
      Array.isArray(candidate.stats) && candidate.stats.length > 0
        ? candidate.stats
            .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
            .map((item, idx) => ({
              value: typeof item.value === 'string' ? item.value : fallbackStats[idx % fallbackStats.length].value,
              label: typeof item.label === 'string' ? item.label : fallbackStats[idx % fallbackStats.length].label,
              icon: typeof item.icon === 'string' ? item.icon : fallbackStats[idx % fallbackStats.length].icon,
            }))
        : fallbackStats;

    const colors = ['coral', 'blue', 'gold', 'purple'];
    const parsedMoments: Moment[] = candidate.moments
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item, idx) => {
        const typeStr = typeof item.type === 'string' ? item.type : 'PERSONAL';
        const category =
          typeof item.category === 'string'
            ? normalizeEventCategory(item.category)
            : normalizeEventCategory(typeStr);
        const scope: MomentScope = item.scope === 'short_term' ? 'short_term' : 'yearly';
        const parsedAttachments: ChapterAttachment[] | undefined = Array.isArray(item.attachments)
          ? item.attachments
              .filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null)
              .map((a, aIdx) => ({
                id: typeof a.id === 'string' ? a.id : undefined,
                storagePath: typeof a.storagePath === 'string' ? a.storagePath : '',
                mimeType: typeof a.mimeType === 'string' ? a.mimeType : '',
                sizeBytes: typeof a.sizeBytes === 'number' ? a.sizeBytes : undefined,
                name: typeof a.name === 'string' ? a.name : undefined,
                sortOrder: typeof a.sortOrder === 'number' ? a.sortOrder : aIdx,
              }))
              .filter((a) => Boolean(a.storagePath))
          : undefined;
        return {
          id: typeof item.id === 'string' && item.id ? item.id : undefined,
          month: typeof item.month === 'string' ? item.month : pad2(idx + 1),
          date: typeof item.date === 'string' ? item.date : undefined,
          title: typeof item.title === 'string' ? item.title : 'Untitled chapter',
          type: typeStr,
          category,
          scope,
          locationName: typeof item.locationName === 'string' ? item.locationName : undefined,
          description: typeof item.description === 'string' ? item.description : '',
          image: typeof item.image === 'string' ? item.image : '',
          photoMimeType: typeof item.photoMimeType === 'string' ? item.photoMimeType : undefined,
          photoSizeBytes: typeof item.photoSizeBytes === 'number' ? item.photoSizeBytes : undefined,
          attachments: parsedAttachments && parsedAttachments.length > 0 ? parsedAttachments : undefined,
          color: typeof item.color === 'string' && item.color ? item.color : colors[idx % colors.length],
        };
      });

    return {
      name: typeof candidate.name === 'string' ? candidate.name : 'Your name',
      year: typeof candidate.year === 'string' ? candidate.year : '2026',
      scope: candidate.scope === 'short_term' ? 'short_term' : 'yearly',
      tagline: typeof candidate.tagline === 'string' ? candidate.tagline : createBlankStory().tagline,
      stats: parsedStats.length > 0 ? parsedStats : fallbackStats,
      moments: normalizeMoments(parsedMoments),
    };
  } catch {
    return null;
  }
}

export function readSavedStoryFromStorage(): Story | null {
  try {
    return parseSavedStory(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveStoryToStorage(storyToSave: Story): Story {
  const normalized: Story = {
    ...storyToSave,
    moments: normalizeMoments(storyToSave.moments),
  };
  const serialized = JSON.stringify(normalized);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    throw new Error('Browser localStorage is unavailable or full. Your story could not be saved.');
  }

  let readBackRaw: string | null = null;
  try {
    readBackRaw = localStorage.getItem(STORAGE_KEY);
  } catch {
    throw new Error('Could not verify saved story in browser localStorage.');
  }

  const verified = parseSavedStory(readBackRaw);
  if (
    !verified ||
    verified.name !== normalized.name ||
    verified.year !== normalized.year ||
    verified.tagline !== normalized.tagline ||
    verified.moments.length !== normalized.moments.length ||
    !verified.moments.every(
      (m, idx) =>
        m.title === normalized.moments[idx].title &&
        m.description === normalized.moments[idx].description &&
        m.date === normalized.moments[idx].date &&
        m.image === normalized.moments[idx].image
    )
  ) {
    throw new Error('Saved story verification failed in localStorage. Please check browser storage permissions.');
  }

  return normalized;
}
