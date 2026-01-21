import { staticPlugin } from "@elysiajs/static";
import { Elysia, t } from "elysia";
import fs from "fs";
import path, { join } from "path";
import YouTube_Music from "../api";
import { downloader } from "./services/downloader";
import { updater } from "./services/updater";

const app = new Elysia();
const publicDir = path.join(process.cwd(), "public");
const downloadsDir = join(process.cwd(), "downloads");

await updater.checkAndDownload();

const yt = new YouTube_Music();
await yt.init();

app.use(
    staticPlugin({
        assets: publicDir,
        prefix: "/",
    }),
);

app.post("/home", async () => {
    const home = yt.getHomeSections();
    return home;
});

app.post("/search", async ({ body }: { body: { query: string } }) => {
    const { query } = body;
    if (!query) return { status: 400, body: { error: "Query is required" } };

    const results = await yt.search(query);
    return results;
});

app.post("/search/songs", async ({ body }: { body: { query: string } }) => {
    const { query } = body;
    const results = await yt.searchSongs(query);
    return results;
});

app.get("/song/:id", async ({ params }: { params: { id: string } }) => {
    const song = await yt.getSong(params.id);
    return song;
});

app.get("/audio/:filename", async ({ params, set }) => {
    const { filename } = params;
    const filePath = join(downloadsDir, filename);

    try {
        const file = Bun.file(filePath);
        if (!(await file.exists())) {
            set.status = 404;
            return { error: "File not found." };
        }

        // Bun's native FileBlob response handles streaming, Content-Type,
        // and other required headers automatically. This is much simpler
        // and more efficient than the manual stream handling in your old code.
        return file;
    } catch (error) {
        console.error(`❌ [Server] Error serving file ${filename}:`, error);
        set.status = 500;
        return { error: "An internal error occurred while serving the file." };
    }
});

app.post(
    "/download",
    async ({ body, set }) => {
        const { videoId } = body;
        if (!videoId) {
            set.status = 400;
            return { error: "videoId is required" };
        }

        try {
            console.log(`🚀 [Server] Received download request for: ${videoId}`);
            const filePath = await downloader.download(videoId);
            console.log(`✅ [Server] Download complete. File saved at: ${filePath}`);

            return {
                success: true,
                message: "Download completed successfully.",
                audioUrl: `/audio/${videoId}.mp3`,
            };
        } catch (error) {
            console.error("❌ [Server] Download failed:", error);
            set.status = 500;
            return { error: "Failed to download the requested audio." };
        }
    },
    {
        body: t.Object({
            videoId: t.String({
                error: "Invalid 'videoId'. Please provide a string.",
            }),
        }),
    },
);

app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});
