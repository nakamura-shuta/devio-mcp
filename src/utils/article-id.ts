const CONTENTFUL_ID_RE = /^[A-Za-z0-9]{22}$/;
const LOCAL_DRAFT_ID_RE = /^_draft_\d{8}T\d{9}-[a-z0-9]{4}$/;

export function isContentfulId(id: string): boolean {
  return CONTENTFUL_ID_RE.test(id);
}

export function isLocalDraftId(id: string): boolean {
  return LOCAL_DRAFT_ID_RE.test(id);
}

export function generateLocalDraftId(): string {
  const now = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const date =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}${pad(now.getUTCMilliseconds(), 3)}`;
  const rand = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  return `_draft_${date}-${rand}`;
}
