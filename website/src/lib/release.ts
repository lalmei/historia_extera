import saved from '../data/release.json';

export interface Download { name: string; url: string; bytes: number; sha256: string }
export interface Release { version: string; date: string; page: string; dmg?: Download; macZip?: Download; windows?: Download }

interface Asset { name: string; browser_download_url: string; size: number; digest?: string | null }
interface Answer { tag_name: string; published_at: string; html_url: string; assets: Asset[] }

function read({ tag_name, published_at, html_url, assets }: Answer): Release {
  const ending = (end: string): Download | undefined => {
    const found = assets.find(({ name }) => name.endsWith(end));
    return found && {
      name: found.name, url: found.browser_download_url, bytes: found.size, sha256: (found.digest ?? '').replace(/^sha256:/, ''),
    };
  };
  return {
    version: tag_name.replace(/^v/, ''), date: published_at, page: html_url,
    dmg: ending('-macos-arm64.dmg'), macZip: ending('-macos-arm64.zip'), windows: ending('-windows-x64.zip'),
  };
}

let asked: Promise<Release> | undefined;

/** The newest published release, asked of GitHub once per build. Without an answer, the one saved in the repository. */
export function latestRelease(): Promise<Release> {
  return asked ??= (async () => {
    try {
      const token = process.env.GITHUB_TOKEN;
      const answer = await fetch('https://api.github.com/repos/lalmei/historia_extera/releases/latest', {
        headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(8000),
      });
      if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
      return read(await answer.json() as Answer);
    } catch (cause) {
      // A published site must not go back to older links.
      if (process.env.REQUIRE_RELEASE) throw cause;
      console.warn(`Using the saved release ${saved.tag_name}: ${cause}`);
      return read(saved);
    }
  })();
}

export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
