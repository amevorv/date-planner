import type { DataFile } from './planner';

interface Settings {
  api: string;
  repo: string;
  token: string;
}

const PATH = 'dates.json';

function decode(base64: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (char) => char.charCodeAt(0)));
}

function encode(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Reads dates.json from the private repo, applies a change, and commits it if anything changed. */
export async function withGitHubFile(settings: Settings, change: (file: DataFile) => boolean): Promise<DataFile> {
  const url = `${settings.api}/repos/${settings.repo}/contents/${PATH}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${settings.token}`,
    'User-Agent': 'date-planner',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers, cache: 'no-store' });
    let file: DataFile = { codes: [], dates: [] };
    let sha: string | undefined;
    if (res.ok) {
      const found = (await res.json()) as { sha: string; content: string };
      sha = found.sha;
      file = JSON.parse(decode(found.content)) as DataFile;
    } else {
      await res.body?.cancel();
      // The file doesn't exist until the first save.
      if (res.status !== 404) throw new Error(`GitHub read returned ${res.status}`);
    }
    if (!change(file)) return file;
    const saved = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ message: 'Update dates', content: encode(`${JSON.stringify(file, null, 2)}\n`), sha }),
    });
    await saved.body?.cancel();
    if (saved.ok) return file;
    // 409 means the file was edited somewhere else in between, so read it again.
    if (saved.status !== 409) throw new Error(`GitHub save returned ${saved.status}`);
  }
  throw new Error('GitHub file kept changing');
}
