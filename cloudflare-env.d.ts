declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    SERPAPI_KEY?: string;
    BUCKET?: R2Bucket;
  }
}
