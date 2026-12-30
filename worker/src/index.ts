import { DurableObject } from 'cloudflare:workers';
import { withGitHubFile } from './github';
import { Planner, type DataFile } from './planner';

interface Env {
  PLANNER: DurableObjectNamespace<PlannerObject>;
  ALLOWED_ORIGINS: string;
  DATA_REPO: string;
  GITHUB_API: string;
  GITHUB_TOKEN?: string;
  MASTER_PASSWORD?: string;
}

/** A single instance handles everything, so saves never overlap and wrong tries are counted in one place. */
export class PlannerObject extends DurableObject<Env> {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly planner = new Planner({
    masterPassword: this.env.MASTER_PASSWORD ?? '',
    withFile: (change: (file: DataFile) => boolean) =>
      withGitHubFile({ api: this.env.GITHUB_API, repo: this.env.DATA_REPO, token: this.env.GITHUB_TOKEN ?? '' }, change),
    get: (key) => this.ctx.storage.get(key),
    put: (key, value) => this.ctx.storage.put(key, value),
    now: () => Date.now(),
  });

  override fetch(request: Request): Promise<Response> {
    const response = this.queue.then(() => this.planner.handle(request));
    this.queue = response.catch(() => undefined);
    return response;
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get('origin') ?? '';
    if (!env.ALLOWED_ORIGINS.split(',').includes(origin)) return new Response('Not allowed', { status: 403 });
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const response = await env.PLANNER.get(env.PLANNER.idFromName('main')).fetch(request);
    const out = new Response(response.body, response);
    for (const [name, value] of Object.entries(cors)) out.headers.set(name, value);
    return out;
  },
} satisfies ExportedHandler<Env>;
