import { FastifyInstance } from "fastify";
import { db } from "../db/index.js";
import { sourceVideos, userLikes, userWatchHistory } from "../db/schema.js";
import { eq, sql, and, ilike, or } from "drizzle-orm";

export async function videosRoutes(app: FastifyInstance) {
  // Get videos by category with pagination
  app.get<{
    Querystring: { category?: string; page?: string; limit?: string };
  }>("/", async (req) => {
    const page = Number(req.query.page) || 1;
    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const offset = (page - 1) * limit;
    const cat = req.query.category;

    if (cat) {
      const videos = await db
        .select()
        .from(sourceVideos)
        .where(sql`${sourceVideos.categories} ILIKE ${"%" + cat + "%"}`)
        .limit(limit)
        .offset(offset);

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)` })
        .from(sourceVideos)
        .where(sql`${sourceVideos.categories} ILIKE ${"%" + cat + "%"}`);

      return { videos, total: Number(count) };
    }

    const videos = await db.select().from(sourceVideos).limit(limit).offset(offset);
    const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(sourceVideos);
    return { videos, total: Number(count) };
  });

  // Search videos — full-text search with relevance ranking
  app.get<{
    Querystring: { q?: string; page?: string };
  }>("/search", async (req) => {
    const q = req.query.q?.trim();
    if (!q) return { videos: [], categories: [], total: 0 };

    const page = Number(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    // websearch_to_tsquery handles user input naturally:
    //   "big red" dog  →  'big' <-> 'red' & 'dog'
    //   big OR red     →  'big' | 'red'
    const tsquery = sql`websearch_to_tsquery('simple', ${q})`;

    const videos = await db
      .select()
      .from(sourceVideos)
      .where(sql`full_tsv @@ ${tsquery}`)
      .orderBy(
        sql`ts_rank(full_tsv, ${tsquery}) DESC`,
        sql`${sourceVideos.views} DESC NULLS LAST`
      )
      .limit(limit)
      .offset(offset);

    const [{ count }] = await db.execute<{ count: number }>(sql`
      SELECT count(*) AS count
      FROM source_videos
      WHERE full_tsv @@ ${tsquery}
    `);

    // Matching categories from pre-computed materialized view
    const pattern = `%${q}%`;
    const catRows = await db.execute<{ name: string; count: number }>(sql`
      SELECT name, count
      FROM mv_category_counts
      WHERE name ILIKE ${pattern}
      ORDER BY count DESC
      LIMIT 20
    `);

    return { videos, categories: catRows, total: Number(count) };
  });

  // Filter videos by multiple terms (AND logic)
  app.get<{
    Querystring: { terms?: string; page?: string; limit?: string };
  }>("/filter", async (req) => {
    const page = Number(req.query.page) || 1;
    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const offset = (page - 1) * limit;
    const raw = req.query.terms?.trim();

    if (!raw) {
      const videos = await db
        .select()
        .from(sourceVideos)
        .orderBy(sql`${sourceVideos.views} DESC NULLS LAST`)
        .limit(limit)
        .offset(offset);

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)` })
        .from(sourceVideos);

      return { videos, total: Number(count) };
    }

    const terms = raw.split(",").map((t) => t.trim()).filter(Boolean);

    // Build a combined tsquery: each term becomes a plainto_tsquery, AND-ed together
    const tsqueries = terms.map((term) => sql`plainto_tsquery('simple', ${term})`);
    const combined = sql.join(tsqueries, sql` && `);
    const where = sql`search_tsv @@ (${combined})`;

    const videos = await db
      .select()
      .from(sourceVideos)
      .where(where)
      .orderBy(sql`${sourceVideos.views} DESC NULLS LAST`)
      .limit(limit)
      .offset(offset);

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(sourceVideos)
      .where(where);

    return { videos, total: Number(count) };
  });

  // Get single video
  app.get<{ Params: { id: string } }>("/:id", async (req) => {
    const video = await db.query.sourceVideos.findFirst({
      where: eq(sourceVideos.id, req.params.id),
    });
    return video ?? null;
  });

  // Like a video
  app.post<{ Params: { id: string }; Body: { userId: string } }>(
    "/:id/like",
    async (req, reply) => {
      await db
        .insert(userLikes)
        .values({ userId: req.body.userId, videoId: req.params.id })
        .onConflictDoNothing();
      return reply.code(201).send({ ok: true });
    }
  );

  // Unlike a video
  app.delete<{ Params: { id: string }; Body: { userId: string } }>(
    "/:id/like",
    async (req) => {
      await db
        .delete(userLikes)
        .where(
          and(
            eq(userLikes.userId, req.body.userId),
            eq(userLikes.videoId, req.params.id)
          )
        );
      return { ok: true };
    }
  );

  // Track watch
  app.post<{ Params: { id: string }; Body: { userId: string } }>(
    "/:id/watch",
    async (req, reply) => {
      await db
        .insert(userWatchHistory)
        .values({ userId: req.body.userId, videoId: req.params.id });
      return reply.code(201).send({ ok: true });
    }
  );
}
